import { describe, expect, it } from 'vitest'

import { A4_PAGE_HEIGHT, A4_SPREAD_PAGE_HEIGHT, A4_SPREAD_PAGE_WIDTH } from '../constants/page.constants'
import {
  elementLocalToPage,
  pageClipCornersInElementSpace,
} from './spread.util'

describe('page clip of a rotated element', () => {
  it('follows the page after rotation, instead of turning the clip with the element', () => {
    const element = {
      position: { x: 140, y: 90 },
      size: { width: 220, height: 36 },
      rotation: 28,
    }
    const corners = pageClipCornersInElementSpace(element, 800, 600)
    const pageCorners = corners.map((corner) => elementLocalToPage(corner, element))

    expect(pageCorners[0].x).toBeCloseTo(0)
    expect(pageCorners[0].y).toBeCloseTo(0)
    expect(pageCorners[1].x).toBeCloseTo(800)
    expect(pageCorners[1].y).toBeCloseTo(0)
    expect(pageCorners[2].x).toBeCloseTo(800)
    expect(pageCorners[2].y).toBeCloseTo(600)
    expect(pageCorners[3].x).toBeCloseTo(0)
    expect(pageCorners[3].y).toBeCloseTo(600)
  })

  it('clips a rotated element on a spread to its own page, not the whole canvas', () => {
    const element = {
      position: { x: A4_SPREAD_PAGE_WIDTH - 180, y: 40 },
      size: { width: 160, height: 28 },
      rotation: 90,
    }
    const corners = pageClipCornersInElementSpace(element, A4_SPREAD_PAGE_WIDTH, A4_SPREAD_PAGE_HEIGHT)
    const pageCorners = corners.map((corner) => elementLocalToPage(corner, element))
    const minX = Math.min(...pageCorners.map((corner) => corner.x))
    const maxX = Math.max(...pageCorners.map((corner) => corner.x))

    expect(minX).toBeCloseTo(A4_SPREAD_PAGE_WIDTH / 2)
    expect(maxX).toBeCloseTo(A4_SPREAD_PAGE_WIDTH)
    expect(pageCorners[2].y).toBeCloseTo(A4_PAGE_HEIGHT)
  })
})
