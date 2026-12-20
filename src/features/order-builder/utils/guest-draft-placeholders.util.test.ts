import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { PlaceholderValue } from '../types/order.types.ts'
import { toPlaceholderInputs } from './guest-draft-placeholders.util.ts'

function row(partial: Partial<PlaceholderValue> & Pick<PlaceholderValue, 'elementId' | 'valueType'>): PlaceholderValue {
  return {
    id: `id-${partial.elementId}`,
    textValue: null,
    jsonValue: null,
    source: 'OVERRIDDEN',
    ...partial,
  }
}

describe('toPlaceholderInputs', () => {
  it('transfers settings without overriding questionnaire photos', () => {
    const jsonValue = { coverChoices: { title: { color: '#101010', variant: 'custom' as const } } }
    const inputs = toPlaceholderInputs([
      row({ elementId: 'photo', valueType: 'PHOTO', source: 'AUTO', jsonValue: { url: '/a' } }),
      row({ elementId: '__cover_colors__', valueType: 'TEXT', jsonValue }),
    ])
    assert.deepEqual(inputs, [{elementId:'__cover_colors__', valueType:'TEXT', jsonValue}])
  })

  it('keeps a placed photo together with its crop', () => {
    const inputs = toPlaceholderInputs([
      row({
        elementId: 'slot-1',
        valueType: 'PHOTO',
        jsonValue: { url: '/uploads/a.jpg', cropX: 12, cropY: -4, imageScale: 1.4 },
      }),
      row({ elementId: 'empty', valueType: 'PHOTO', jsonValue: { url: '  ' } }),
    ])

    assert.deepEqual(inputs, [
      {
        elementId: 'slot-1',
        valueType: 'PHOTO',
        jsonValue: { url: '/uploads/a.jpg', cropX: 12, cropY: -4, imageScale: 1.4 },
      },
    ])
  })

  it('keeps text that was written into a block', () => {
    const inputs = toPlaceholderInputs([
      row({ elementId: 'copy', valueType: 'TEXT', textValue: '  Привет  ', source: 'AI' }),
      row({ elementId: 'blank', valueType: 'TEXT', textValue: '   ' }),
    ])

    assert.deepEqual(inputs, [{ elementId: 'copy', valueType: 'TEXT', textValue: 'Привет' }])
  })
})
