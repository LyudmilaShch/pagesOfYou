import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import { normalizeCanvasData } from '@/modules/editor/models/canvas-data.model'
import { mapTree, walkTree } from '@/modules/editor/utils/element-tree.util'
import type { GalleryPhoto } from '../api/photo-gallery.api'
import type { JournalPage } from '../types/order.types'
import { collectEmptyAutoFillSlots } from './missing-photos.util'

export interface AutoFillPlaceholder {
  elementId: string
  aspectRatio: number
  /** Slot area in page points. Missing when the caller only knows the aspect. */
  area?: number
}

export interface AutoFillPhoto {
  id: string
  url: string
  aspectRatio: number
  /** Pixel area. Null when the file was stored without dimensions. */
  area?: number | null
}

export interface EmptyPhotoSlot extends AutoFillPlaceholder {
  journalPageId: string
}

type OrientationBucket = 'landscape' | 'portrait' | 'square'

function getOrientationBucket(aspectRatio: number): OrientationBucket {
  if (aspectRatio > 1.15) {
    return 'landscape'
  }
  if (aspectRatio < 0.87) {
    return 'portrait'
  }
  return 'square'
}

/** Lower is better. Orientation mismatch dominates. Within one orientation, aspect closeness
 * and relative size both count: a large photo should land in a large slot, a small one in a
 * small slot. Shares are relative to the current pools so page-points and pixels can be compared. */
function matchScore(
  placeholder: AutoFillPlaceholder,
  photo: AutoFillPhoto,
  maxSlotArea: number,
  maxPhotoArea: number,
): number {
  const orientationPenalty =
    getOrientationBucket(placeholder.aspectRatio) === getOrientationBucket(photo.aspectRatio) ? 0 : 10
  const aspectDistance = Math.abs(Math.log(placeholder.aspectRatio) - Math.log(photo.aspectRatio))
  const slotArea = placeholder.area ?? 0
  const photoArea = photo.area ?? 0
  const sizePenalty =
    slotArea > 0 && photoArea > 0 && maxSlotArea > 0 && maxPhotoArea > 0
      ? Math.abs(slotArea / maxSlotArea - photoArea / maxPhotoArea) * 2
      : 0
  return orientationPenalty + aspectDistance + sizePenalty
}

/** Best-effort, never blocks: assigns as many placeholders as it reasonably can and leaves the
 * rest for the caller to report as unfilled. Pairing is global — the best slot/photo pair is
 * taken first — so a small slot listed earlier cannot claim the only photo that fits a large
 * slot. Each photo is used at most once. */
export function matchPhotosToPlaceholders(
  placeholders: AutoFillPlaceholder[],
  photos: AutoFillPhoto[],
): Map<string, string> {
  const assignments = new Map<string, string>()
  const remainingSlots = [...placeholders]
  const remainingPhotos = [...photos]

  while (remainingSlots.length > 0 && remainingPhotos.length > 0) {
    const maxSlotArea = Math.max(0, ...remainingSlots.map((slot) => slot.area ?? 0))
    const maxPhotoArea = Math.max(0, ...remainingPhotos.map((photo) => photo.area ?? 0))
    let bestSlot = 0
    let bestPhoto = 0
    let bestScore = Infinity

    for (let slotIndex = 0; slotIndex < remainingSlots.length; slotIndex += 1) {
      for (let photoIndex = 0; photoIndex < remainingPhotos.length; photoIndex += 1) {
        const score = matchScore(
          remainingSlots[slotIndex],
          remainingPhotos[photoIndex],
          maxSlotArea,
          maxPhotoArea,
        )
        if (score < bestScore) {
          bestScore = score
          bestSlot = slotIndex
          bestPhoto = photoIndex
        }
      }
    }

    assignments.set(remainingSlots[bestSlot].elementId, remainingPhotos[bestPhoto].url)
    remainingSlots.splice(bestSlot, 1)
    remainingPhotos.splice(bestPhoto, 1)
  }

  return assignments
}

/** One new photo against the empty slots. Same score as a full distribution, so upload-time
 * placement and the "distribute" button agree on size. */
export function pickBestPlaceholder<T extends AutoFillPlaceholder>(
  placeholders: T[],
  photo: AutoFillPhoto,
): T | null {
  if (placeholders.length === 0) {
    return null
  }

  const maxSlotArea = Math.max(0, ...placeholders.map((slot) => slot.area ?? 0))
  const maxPhotoArea = photo.area ?? 0
  let best = placeholders[0]
  let bestScore = Infinity

  for (const placeholder of placeholders) {
    const score = matchScore(placeholder, photo, maxSlotArea, maxPhotoArea)
    if (score < bestScore) {
      bestScore = score
      best = placeholder
    }
  }

  return best
}

/** Empty customer slots (not the cover, not an anketa binding, not an admin sample) with the
 * geometry auto-fill scores against. */
export function listEmptyPhotoSlots(journalPages: JournalPage[]): EmptyPhotoSlot[] {
  const targets = collectEmptyAutoFillSlots(journalPages)
  if (targets.length === 0) {
    return []
  }

  const sizeByKey = new Map<string, { width: number; height: number }>()
  for (const page of journalPages) {
    const canvas = normalizeCanvasData(page.pageSnapshot)
    walkTree(canvas.elements, (element) => {
      if (element.type === 'photo-placeholder') {
        sizeByKey.set(`${page.id}:${element.id}`, element.size)
      }
    })
  }

  return targets.map((target) => {
    const size = sizeByKey.get(`${target.journalPageId}:${target.elementId}`)
    const width = size && size.width > 0 ? size.width : 1
    const height = size && size.height > 0 ? size.height : 1
    return {
      journalPageId: target.journalPageId,
      elementId: target.elementId,
      aspectRatio: width / height,
      area: width * height,
    }
  })
}

/** Where one freshly uploaded photo should go, given its pixel size. */
export function bestEmptyAutoFillSlot(
  journalPages: JournalPage[],
  photo: { width: number | null; height: number | null },
): { journalPageId: string; elementId: string } | null {
  const slots = listEmptyPhotoSlots(journalPages)
  const chosen = pickBestPlaceholder(slots, {
    id: 'next',
    url: '',
    aspectRatio: photo.width && photo.height ? photo.width / photo.height : 1,
    area: photo.width && photo.height ? photo.width * photo.height : null,
  })
  return chosen ? { journalPageId: chosen.journalPageId, elementId: chosen.elementId } : null
}

export interface AutoFillJournalPagesResult {
  changedPages: Array<{
    journalPageId: string
    canvasData: CanvasData
    /** elementId → assigned photo url, for callers that also need to update a live-mounted
     * editor for this page in place rather than only persisting the merged canvasData. */
    assignments: Map<string, string>
  }>
  filledCount: number
  remainingEmptyCount: number
}

/** Fills empty photo-placeholders across every page — leaves anything already set by the user
 * (manually or by a previous auto-fill run) untouched. Pure function: doesn't touch stores or the
 * network, so the same logic runs identically for a guest's in-memory draft and a real order. */
export function applyAutoFillToJournalPages(
  journalPages: JournalPage[],
  photos: GalleryPhoto[],
): AutoFillJournalPagesResult {
  const availablePhotos: AutoFillPhoto[] = photos.map((photo) => ({
    id: photo.id,
    url: photo.url,
    aspectRatio: photo.width && photo.height ? photo.width / photo.height : 1,
    area: photo.width && photo.height ? photo.width * photo.height : null,
  }))

  const changedPages: AutoFillJournalPagesResult['changedPages'] = []
  let filledCount = 0
  let remainingEmptyCount = 0

  // Shrinks as pages are processed — a photo used on one page must not be offered again for a
  // later page. matchPhotosToPlaceholders only de-dupes *within* a single call, so cross-page
  // uniqueness has to be enforced here, across calls.
  let remainingPhotos = availablePhotos

  for (const page of journalPages) {
    const canvas = normalizeCanvasData(page.pageSnapshot)
    const emptyPlaceholders: AutoFillPlaceholder[] = []

    walkTree(canvas.elements, (element) => {
      if (element.type === 'photo-placeholder' && !element.defaultImageUrl) {
        const width = element.size.width > 0 ? element.size.width : 1
        const height = element.size.height > 0 ? element.size.height : 1
        emptyPlaceholders.push({
          elementId: element.id,
          aspectRatio: width / height,
          area: width * height,
        })
      }
    })

    if (emptyPlaceholders.length === 0) {
      continue
    }

    const assignments = matchPhotosToPlaceholders(emptyPlaceholders, remainingPhotos)
    remainingEmptyCount += emptyPlaceholders.length - assignments.size

    if (assignments.size > 0) {
      const usedUrls = new Set(assignments.values())
      remainingPhotos = remainingPhotos.filter((photo) => !usedUrls.has(photo.url))
    }

    if (assignments.size === 0) {
      continue
    }

    const nextElements = mapTree(canvas.elements, (leaf) => {
      if (leaf.type !== 'photo-placeholder') {
        return leaf
      }

      const url = assignments.get(leaf.id)
      if (!url) {
        return leaf
      }

      return { ...leaf, defaultImageUrl: url, cropX: 0, cropY: 0, imageScale: 1 }
    })

    filledCount += assignments.size
    changedPages.push({
      journalPageId: page.id,
      canvasData: { ...canvas, elements: nextElements },
      assignments,
    })
  }

  return { changedPages, filledCount, remainingEmptyCount }
}
