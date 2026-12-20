import {
  isAiTextElement,
  type AiTextPlaceholder,
  type PageElement,
} from '../models'

export function isCoverPhrase(
  element: PageElement,
): element is AiTextPlaceholder {
  return (
    isAiTextElement(element) &&
    element.contentSource === 'journal' &&
    element.chainMode === 'phrases'
  )
}

// Copy only presentation fields. Each phrase keeps its own text, geometry and generation settings.
export function coverPhraseStyle(source: AiTextPlaceholder) {
  const {
    color,
    coverLight,
    coverDark,
    coverLightEffect,
    coverDarkEffect,
    effect,
  } = source
  return {
    color,
    coverLight: coverLight ?? '#FFFFFF',
    coverDark: coverDark ?? '#000000',
    coverLightEffect,
    coverDarkEffect,
    effect: effect ? { ...effect, params: { ...effect.params } } : null,
  }
}
