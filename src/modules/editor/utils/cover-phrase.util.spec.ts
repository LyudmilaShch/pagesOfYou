import { describe, expect, it } from 'vitest'
import type { AiTextPlaceholder, PageElement } from '../models'
import { coverPhraseStyle, isCoverPhrase } from './cover-phrase.util'

describe('bulk cover styling', () => {
  const phrase = {
    type: 'ai-text-placeholder',
    contentSource: 'journal',
    chainMode: 'phrases',
    color: '#111111',
    coverLightEffect: '#abcd12',
    coverDarkEffect: '#fedcba',
    effect: {
      type: 'glow',
      params: { color: '#123456', blur: 8, opacity: 70 },
    },
  } as AiTextPlaceholder

  it('excludes titles, captions, question answers and continuous journal text', () => {
    const elements = [
      { type: 'title-placeholder' },
      { type: 'text-placeholder' },
      { ...phrase, contentSource: 'questions' },
      { ...phrase, chainMode: 'continuous' },
      phrase,
    ] as PageElement[]
    expect(elements.filter(isCoverPhrase)).toEqual([phrase])
  })

  it('copies the full effect independently even when a phrase had none', () => {
    const target = { id: 'second', fontSize: 32, effect: null }
    Object.assign(target, coverPhraseStyle(phrase))
    expect(target).toMatchObject({
      id: 'second',
      fontSize: 32,
      effect: phrase.effect,
      coverLightEffect: '#abcd12',
      coverDarkEffect: '#fedcba',
    })
    expect(
      (target as { effect: AiTextPlaceholder['effect'] }).effect?.params,
    ).not.toBe(phrase.effect?.params)
    Object.assign(target, coverPhraseStyle({ ...phrase, effect: null }))
    expect(target.effect).toBeNull()
  })
})
