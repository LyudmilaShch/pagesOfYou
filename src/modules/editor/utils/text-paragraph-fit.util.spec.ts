import { describe, expect, it } from 'vitest'

import { fitParagraphSpacing } from './text-paragraph-fit.util'

function lineCountHeight(value: string): number {
  return value.split('\n').length * 10
}

describe('fitParagraphSpacing', () => {
  it('keeps the blank line when the block still fits the frame', () => {
    const text = 'Абзац один.\n\nАбзац два.'
    expect(fitParagraphSpacing(text, lineCountHeight, 40)).toBe(text)
  })

  it('collapses the gap between paragraphs when that gap pushes the block past the frame', () => {
    const text = 'Абзац один.\n\nАбзац два.'
    expect(fitParagraphSpacing(text, lineCountHeight, 20)).toBe('Абзац один.\nАбзац два.')
  })

  it('collapses whitespace-only paragraphs with Windows line breaks', () => {
    const text = 'Один.\r\n  \r\n\t\r\nДва.'
    expect(fitParagraphSpacing(text, lineCountHeight, 20)).toBe('Один.\nДва.')
  })

  it('leaves a single break untouched', () => {
    const text = 'Строка один.\nСтрока два.'
    expect(fitParagraphSpacing(text, lineCountHeight, 10)).toBe(text)
  })
})
