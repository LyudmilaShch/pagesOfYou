import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  bookViewToggleAvailable,
  resolveBookPageMode,
} from './book-view-mode.util.ts'

describe('resolveBookPageMode', () => {
  it('opens a phone and a tablet portrait on one page', () => {
    assert.equal(resolveBookPageMode(true, false, null), true)
    assert.equal(resolveBookPageMode(false, true, null), true)
  })

  it('opens a tablet landscape on the full spread', () => {
    assert.equal(resolveBookPageMode(false, false, null), false)
  })

  it('lets a landscape tablet switch into page view and back', () => {
    assert.equal(resolveBookPageMode(false, false, 'page'), true)
    assert.equal(resolveBookPageMode(false, false, 'spread'), false)
  })

  it('lets a portrait tablet switch to the full spread', () => {
    assert.equal(resolveBookPageMode(false, true, 'spread'), false)
    assert.equal(resolveBookPageMode(true, false, 'spread'), false)
  })
})

describe('bookViewToggleAvailable', () => {
  it('is available on a phone and on a tablet, including landscape', () => {
    assert.equal(bookViewToggleAvailable(true, false), true)
    assert.equal(bookViewToggleAvailable(false, true), true)
  })

  it('stays hidden on a desktop with a fine pointer width', () => {
    assert.equal(bookViewToggleAvailable(false, false), false)
  })
})
