import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import { normalizeCanvasData } from '@/modules/editor/models/canvas-data.model'
import { mapTree, walkTree } from '@/modules/editor/utils/element-tree.util'
import type { GalleryPhoto } from '../api/photo-gallery.api'
import { photoFacts } from './missing-photos.util'
import { collectAutoFillTargets, type CustomerPhotoFact } from './photo-slot-rules.util'
import { samePhotoUrl } from './strip-photo-url.util'
import type { JournalPage } from '../types/order.types'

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

/** The button and the matcher must agree about photos already used in the journal. */
export function unusedGalleryPhotos(facts: CustomerPhotoFact[], photos: GalleryPhoto[]): GalleryPhoto[] {
  const used = facts.flatMap(({ userUrl, adminImageUrl }) => [userUrl, adminImageUrl])
    .map((url) => url?.trim() ?? '')
    .filter(Boolean)
  return photos.filter((photo) => {
    if (!photo.url || used.some((url) => samePhotoUrl(url, photo.url))) return false
    used.push(photo.url)
    return true
  })
}

/** Fills empty photo-placeholders across every page — leaves anything already set by the user
 * (manually or by a previous auto-fill run) untouched. Pure function: doesn't touch stores or the
 * network, so the same logic runs identically for a guest's in-memory draft and a real order. */
export function applyAutoFillToJournalPages(
  journalPages: JournalPage[],
  photos: GalleryPhoto[],
  onlyPageIds?: ReadonlySet<string>,
): AutoFillJournalPagesResult {
  const facts = photoFacts(journalPages)
  const targets = collectAutoFillTargets(facts, onlyPageIds)
  const eligible = new Map<string, Set<string>>()
  for (const { journalPageId, elementId } of targets) {
    const ids = eligible.get(journalPageId) ?? new Set<string>()
    ids.add(elementId)
    eligible.set(journalPageId, ids)
  }

  const slots: AutoFillPlaceholder[] = []
  const pages = journalPages.map((page) => {
    const canvas = normalizeCanvasData(page.pageSnapshot)
    // The same template (and element id) may occur on several spreads.
    const keys = new Map<string, string>()
    walkTree(canvas.elements, (element) => {
      if (element.type !== 'photo-placeholder') return
      if (!eligible.get(page.id)?.has(element.id)) return

      const key = String(slots.length)
      keys.set(element.id, key)
      const width = Math.max(1, element.size.width)
      const height = Math.max(1, element.size.height)
      slots.push({ elementId: key, aspectRatio: width / height, area: width * height })
    })
    return { page, canvas, keys }
  })

  const available: AutoFillPhoto[] = []
  for (const photo of unusedGalleryPhotos(facts, photos)) {
    available.push({
      id: photo.id,
      url: photo.url,
      aspectRatio: photo.width && photo.height ? photo.width / photo.height : 1,
      area: photo.width && photo.height ? photo.width * photo.height : null,
    })
  }

  const matches = matchPhotosToPlaceholders(slots, available)
  const changedPages: AutoFillJournalPagesResult['changedPages'] = []
  for (const { page, canvas, keys } of pages) {
    const assignments = new Map<string, string>()
    for (const [elementId, key] of keys) {
      const url = matches.get(key)
      if (url) assignments.set(elementId, url)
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

    changedPages.push({
      journalPageId: page.id,
      canvasData: { ...canvas, elements: nextElements },
      assignments,
    })
  }

  return { changedPages, filledCount: matches.size, remainingEmptyCount: slots.length - matches.size }
}
