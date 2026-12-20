import type { TextEffect } from '../models/text-effect.model'
import { formatCssColor, parseCssColor } from './color-format.util'

// The thumbnail scales the complete text box, so effect distances are in page pixels.
export function textEffectPreview(
  effect: TextEffect | null,
  fill: string,
): Record<string, string> {
  if (!effect) return {}
  const base = parseCssColor(effect.params.color ?? fill)
  function tint(percent: number) {
    return formatCssColor({ ...base, alpha: (base.alpha * percent) / 100 })
  }
  switch (effect.type) {
    case 'drop-shadow': {
      const { offsetX, offsetY, blur, opacity } = effect.params
      return {
        textShadow: `${offsetX}px ${offsetY}px ${blur}px ${tint(opacity)}`,
      }
    }
    case 'glow':
      return {
        textShadow: `0 0 ${effect.params.blur}px ${tint(effect.params.opacity)}`,
      }
    case 'neon':
      return {
        textShadow: `0 0 ${effect.params.blur + effect.params.glow}px ${tint(effect.params.intensity)}`,
      }
    case 'echo': {
      const { copies, offset, opacity } = effect.params
      return {
        textShadow: Array.from({ length: Math.min(32, copies) }, (_, i) => {
          const shift = offset * (i + 1)
          return `${shift}px ${shift}px ${tint((opacity * (copies - i)) / (copies + 1))}`
        }).join(', '),
      }
    }
    case 'background': {
      const { opacity, cornerRadius, padding } = effect.params
      return {
        backgroundColor: tint(opacity),
        borderRadius: `${cornerRadius}px`,
        boxShadow: `0 0 0 ${padding}px ${tint(opacity)}`,
      }
    }
    case 'stroke':
    case 'outlined':
      return {
        color: effect.type === 'stroke' ? 'transparent' : fill,
        WebkitTextStroke: `${effect.params.width}px ${tint(effect.params.opacity)}`,
        paintOrder: 'stroke fill',
      }
  }
}
