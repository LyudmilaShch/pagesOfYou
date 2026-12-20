import { afterEach, describe, expect, it, vi } from 'vitest'
import { watchEffect } from 'vue'
import type { TextPlaceholder } from '@/modules/editor/models'
import { loadHtmlImage } from '@/modules/editor/utils/load-image.util'
import {
  COVER_SETTINGS_ID,
  coverRender,
  readableChoice,
  styledCaption,
} from './cover-color.util'
import { syncAnswersOntoJournalPages } from './sync-answers-to-placeholders.util'
import { presentCustomerPageCanvas } from './missing-photos.util'
import type { JournalPage, PlaceholderValue } from '../types/order.types'

vi.mock('@/modules/editor/utils/load-image.util', () => ({
  loadHtmlImage: vi.fn(async () => ({ naturalWidth: 320, naturalHeight: 320 })),
}))
vi.mock('@/modules/editor/utils/text-measure.util', () => ({
  measureKonvaText: ({ text }: { text: string }) => ({
    textHeight: text === 'wrapped' ? 120 : 20,
  }),
}))

function title(color = '#111111') {
  return {
    id: 'title',
    type: 'title-placeholder',
    color,
    position: { x: 0, y: 0 },
    size: { width: 320, height: 40 },
    rotation: 0,
    defaultText: 'short',
    coverLight: '#FFFEDD',
    coverDark: '#221100',
  } as TextPlaceholder
}
function cover() {
  return {
    slotType: 'COVER',
    pageSnapshot: {
      pageWidth: 320,
      pageHeight: 320,
      elements: [
        {
          id: 'photo',
          type: 'photo-placeholder',
          position: { x: 0, y: 0 },
          size: { width: 320, height: 320 },
          rotation: 0,
          fitMode: 'cover',
        },
        title(),
        { ...title('#ffffff'), id: 'bottom', position: { x: 0, y: 250 } },
      ],
    },
    placeholderValues: [
      {
        elementId: 'photo',
        valueType: 'PHOTO',
        source: 'AUTO',
        jsonValue: { url: '/uploads/old.jpg' },
      },
    ],
  } as unknown as JournalPage
}
function canvasMock() {
  const data = new Uint8ClampedArray(320 * 320 * 4).fill(255)
  for (let i = 0; i < 320 * 40 * 4; i += 4) data.fill(0, i, i + 3)
  const ctx = {
    scale: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn(),
    getImageData: () => ({ data }),
  }
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ctx }),
  })
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('cover contrast', () => {
  it('keeps readable colors, switches on dark or light photos', () => {
    expect(readableChoice(1, title('#283480')).variant).toBe('primary')
    expect(readableChoice(0, title()).color).toBe('#FFFEDD')
    expect(readableChoice(1, title('#ffffff')).color).toBe('#221100')
  })
  it('compares visible strokes and preserves different effects on identical fills', () => {
    const text = title('#111111')
    text.coverDark = text.color
    text.coverDarkEffect = '#110011'
    text.effect = {
      type: 'stroke',
      params: { color: '#FFFFFF', opacity: 100, width: 2 },
    }
    const best = readableChoice(1, text)
    expect(best.variant).toBe('dark')
    expect(styledCaption(text, best).effect?.params.color).toBe('#110011')
    expect(
      styledCaption(text, { variant: 'primary', color: text.color }).effect
        ?.params.color,
    ).toBe('#FFFFFF')
    expect(
      styledCaption(text, { variant: 'custom', color: '#998877' }).effect
        ?.params.color,
    ).toBe('#998877')
  })
  it('updates a resumed preview without writing to its questionnaire photo', async () => {
    canvasMock()
    const page = cover()
    const before = structuredClone(page)
    let result: unknown
    const stop = watchEffect(() => {
      result = presentCustomerPageCanvas(page).elements
    })
    await vi.waitFor(() =>
      expect(result).toMatchObject([
        {},
        { color: '#FFFEDD' },
        { color: '#221100' },
      ]),
    )
    expect(page).toEqual(before)
    expect(loadHtmlImage).toHaveBeenCalledTimes(1)
    stop()
  })
  it('samples pending questionnaire URLs and includes wrapped lines below the template box', async () => {
    canvasMock()
    const page = cover()
    page.placeholderValues = []
    const drafts = new Map<
      string,
      { jsonValue?: { url: string }; textValue?: string }
    >([['photo', { jsonValue: { url: '/uploads/local.jpg' } }]])
    const render = () => presentCustomerPageCanvas(page, drafts)
    render()
    await vi.waitFor(() =>
      expect(render().elements[1]).toMatchObject({ color: '#FFFEDD' }),
    )
    drafts.set('title', { textValue: 'wrapped' })
    expect(render().elements[1]).toMatchObject({ color: '#111111' })
  })
  it('keeps manual choices across replacement and resets independently of legacy photo fields', async () => {
    canvasMock()
    const page = cover()
    const photo = page.placeholderValues[0].jsonValue!
    photo.coverPhraseColors = { title: '#008888' }
    const render = () => presentCustomerPageCanvas(page)
    expect(render().elements[1]).toMatchObject({ color: '#008888' })
    const settings: PlaceholderValue = {
      id: 'style',
      textValue: null,
      source: 'OVERRIDDEN',
      elementId: COVER_SETTINGS_ID,
      valueType: 'TEXT',
      jsonValue: {
        coverChoices: { title: { color: '#ab12cd', variant: 'custom' } },
      },
    }
    page.placeholderValues.push(settings)
    Object.assign(page.pageSnapshot.elements[0], { questionKey: 'portrait' })
    syncAnswersOntoJournalPages(
      [page],
      [{ questionKey: 'portrait', textValue: null, jsonValue: { url: '/uploads/other.jpg' } }],
      ['portrait'],
    )
    expect(page.placeholderValues.find(value => value.elementId === 'photo')?.jsonValue?.url)
      .toBe('/uploads/other.jpg')
    expect(render().elements[1]).toMatchObject({ color: '#ab12cd' })
    const saved = page.placeholderValues.find(value => value.elementId === COVER_SETTINGS_ID)!
    saved.jsonValue!.coverChoices = {}
    await vi.waitFor(() =>
      expect(render().elements[1]).toMatchObject({ color: '#FFFEDD' }),
    )
    expect(page.placeholderValues[0].source).toBe('AUTO')
  })
  it('bounds the print wait and renders immediately if loading stalls', async () => {
    canvasMock()
    vi.useFakeTimers()
    vi.mocked(loadHtmlImage).mockReturnValueOnce(new Promise(() => {}))
    const page = cover()
    const canvas = page.pageSnapshot
    Object.assign(canvas.elements[0], { defaultImageUrl: 'slow' })
    const job = coverRender(canvas, page.placeholderValues)
    expect(job.render().elements[1]).toMatchObject({ color: '#111111' })
    const printed = job.settled()
    await vi.advanceTimersByTimeAsync(4000)
    expect((await printed).elements[1]).toMatchObject({ color: '#111111' })
  })
})
