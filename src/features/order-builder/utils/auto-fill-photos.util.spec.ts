import { photoFacts } from './missing-photos.util'
import type { JournalPage } from '../types/order.types'
import type { GalleryPhoto } from '../api/photo-gallery.api'
import { describe, expect, it } from 'vitest'

import {
  applyAutoFillToJournalPages,
  matchPhotosToPlaceholders,
  unusedGalleryPhotos,
  type AutoFillPhoto,
  type AutoFillPlaceholder,
} from './auto-fill-photos.util'

function slot(elementId: string, aspectRatio: number, area: number): AutoFillPlaceholder {
  return { elementId, aspectRatio, area }
}

function photo(id: string, aspectRatio: number, area: number): AutoFillPhoto {
  return { id, url: `${id}.jpg`, aspectRatio, area }
}

describe('matchPhotosToPlaceholders', () => {
  it('gives a large photo to the large slot and a small photo to the small slot', () => {
    const assignments = matchPhotosToPlaceholders(
      [slot('small', 1.5, 20_000), slot('large', 1.5, 200_000)],
      [photo('big-file', 1.5, 12_000_000), photo('small-file', 1.5, 400_000)],
    )

    expect(assignments.get('large')).toBe('big-file.jpg')
    expect(assignments.get('small')).toBe('small-file.jpg')
  })

  it('still prefers a matching orientation over a closer size', () => {
    const assignments = matchPhotosToPlaceholders(
      [slot('wide', 1.8, 100_000)],
      [photo('portrait', 0.6, 100_000), photo('landscape', 1.7, 20_000)],
    )

    expect(assignments.get('wide')).toBe('landscape.jpg')
  })

  it('places a photo that was stored without dimensions', () => {
    const assignments = matchPhotosToPlaceholders(
      [slot('slot', 1, 10_000)],
      [{ id: 'unknown', url: 'unknown.jpg', aspectRatio: 1, area: null }],
    )

    expect(assignments.get('slot')).toBe('unknown.jpg')
  })
})

function page(id: string, width = 100, questionKey: string | null = null): JournalPage {
  return {
    id,
    slotType: 'SPREAD',
    placeholderValues: [],
    pageSnapshot: {
      elements: [{
        id: 'repeated-slot',
        type: 'photo-placeholder',
        position: { x: 0, y: 0 },
        size: { width, height: width },
        questionKey,
      }],
    },
  } as unknown as JournalPage
}

function file(id: string, width = 100): GalleryPhoto {
  return { id, url: '/uploads/' + id, width, height: width, isFavorite: false, originalName: null, createdAt: '' }
}

describe('applyAutoFillToJournalPages', () => {
  it('preserves manual crop and ignores the corresponding absolute gallery URL', () => {
    const manual = page('manual')
    manual.placeholderValues.push({
      id: 'saved', elementId: 'repeated-slot', valueType: 'PHOTO', source: 'OVERRIDDEN',
      textValue: null, jsonValue: { url: 'https://example.org/uploads/used', cropX: 12 },
    })
    const result = applyAutoFillToJournalPages([manual, page('empty')], [file('used'), file('new')])
    expect(result.changedPages.map((item) => item.journalPageId)).toEqual(['empty'])
    expect(result.changedPages[0].assignments.get('repeated-slot')).toBe('/uploads/new')
    expect(manual.placeholderValues[0].jsonValue?.cropX).toBe(12)
  })

  it('reserves the cover for manual selection', () => {
    const cover = page('cover')
    cover.slotType = 'COVER'
    expect(applyAutoFillToJournalPages([cover], [file('one')]).filledCount).toBe(0)
  })

  it('skips questionnaire slots', () => {
    expect(applyAutoFillToJournalPages([page('q', 100, 'question')], [file('one')]).filledCount).toBe(0)
  })

  it('matches sizes across spreads with repeated template ids', () => {
    const result = applyAutoFillToJournalPages([page('first'), page('second', 500)], [file('small'), file('big', 4000)])
    expect(result.changedPages.map((item) => item.assignments.get('repeated-slot')))
      .toEqual(['/uploads/small', '/uploads/big'])
  })

  it('excludes earlier snapshot placements when filling only new spreads', () => {
    const first = applyAutoFillToJournalPages([page('old')], [file('used')])
    const old = { ...page('old'), pageSnapshot: first.changedPages[0].canvasData }
    const result = applyAutoFillToJournalPages([old, page('other'), page('new')], [file('used')], new Set(['new']))
    expect(result.filledCount).toBe(0)
    expect(result.remainingEmptyCount).toBe(1)
  })
})

it('offers automatic placement again after adding a new photo', () => {
  const placed = applyAutoFillToJournalPages([page('first')], [file('used')])
  const facts = photoFacts([
    { ...page('first'), pageSnapshot: placed.changedPages[0].canvasData },
    page('empty'),
  ])
  expect(unusedGalleryPhotos(facts, [file('used')])).toEqual([])
  expect(unusedGalleryPhotos(facts, [file('used'), file('new')])).toEqual([file('new')])
})
