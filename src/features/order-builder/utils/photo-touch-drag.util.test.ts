import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { photoTargetInStack, readPhotoDropTarget, type PhotoDropHitSource } from './photo-touch-drag.util.ts'

function hit(map: Record<string, { dataset: Record<string, string> }>): PhotoDropHitSource {
  return {
    closest(selector: string) {
      return map[selector] ?? null
    },
  }
}

describe('readPhotoDropTarget', () => {
  it('returns the page and slot stamped on the book', () => {
    assert.deepEqual(
      readPhotoDropTarget(
        hit({
          '[data-photo-slot]': { dataset: { photoSlot: 'slot-1' } },
          '[data-page-id]': { dataset: { pageId: 'cover' } },
        }),
      ),
      { pageId: 'cover', elementId: 'slot-1' },
    )
  })

  it('skips an interactive cover caption and finds the underlying photo', () => {
    const page = { dataset: { pageId: 'cover' } }
    const caption = hit({ '[data-page-id]': page, '[data-element-id]': { dataset: {elementId:'text'} } })
    const photo = hit({ '[data-page-id]': page, '[data-photo-slot]': { dataset: {photoSlot:'photo'} } })
    assert.equal(photoTargetInStack([caption]), null)
    assert.deepEqual(photoTargetInStack([caption, photo]), { pageId:'cover', elementId:'photo' })
  })

  it('returns null when the finger is not over a photo slot', () => {
    assert.equal(readPhotoDropTarget(null), null)
    assert.equal(
      readPhotoDropTarget(
        hit({
          '[data-element-id]': { dataset: { elementId: 'text' } },
          '[data-page-id]': { dataset: { pageId: 'cover' } },
        }),
      ),
      null,
    )
  })
})
