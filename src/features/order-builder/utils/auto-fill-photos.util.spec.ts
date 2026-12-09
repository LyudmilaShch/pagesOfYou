import { describe, expect, it } from 'vitest'

import {
  matchPhotosToPlaceholders,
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
