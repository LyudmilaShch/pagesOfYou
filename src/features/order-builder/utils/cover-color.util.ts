import { shallowRef, type ShallowRef } from 'vue'
import {
  isAiTextElement,
  isPhotoElement,
  isTextElement,
  type PhotoPlaceholder,
  type TextPlaceholder,
  type AiTextPlaceholder,
} from '@/modules/editor/models'
import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import {
  A4_PAGE_HEIGHT,
  A4_PAGE_WIDTH,
} from '@/modules/editor/constants/page.constants'
import { flattenTree, mapTree } from '@/modules/editor/utils/element-tree.util'
import { parseCssColor } from '@/modules/editor/utils/color-format.util'
import { measureKonvaText } from '@/modules/editor/utils/text-measure.util'
import { fitParagraphSpacing } from '@/modules/editor/utils/text-paragraph-fit.util'
import { textFontRevision } from '@/modules/editor/utils/custom-fonts.util'
import { loadHtmlImage } from '@/modules/editor/utils/load-image.util'
import {
  computePhotoImageLayout,
  computePhotoPageVisibleArea,
  getPhotoCropState,
  resolvePhotoRenderFitMode,
} from '@/modules/editor/utils/photo-crop.util'
import { resolveAssetUrl } from '@/shared/config/assets'
import type {
  CoverChoice,
  CoverChoices,
  PlaceholderValue,
} from '../types/order.types'

export const COVER_SETTINGS_ID = '__cover_colors__'
type Caption = TextPlaceholder | AiTextPlaceholder

export function manualChoices(
  values: PlaceholderValue[],
  texts: Caption[],
): CoverChoices {
  const saved = values.find((row) => row.elementId === COVER_SETTINGS_ID)
    ?.jsonValue?.coverChoices
  if (saved) return saved
  // Compatibility with drafts created before styling had its own row.
  const photos = values.filter(
    (row) => row.valueType === 'PHOTO' && row.jsonValue?.url,
  )
  const result: CoverChoices = {}
  for (const text of texts) {
    const color = photos
      .map(
        (row) =>
          row.jsonValue?.coverPhraseColors?.[text.id] ||
          row.jsonValue?.coverTextColor,
      )
      .find(Boolean)
    if (typeof color === 'string') {
      const same = (v: string) => v.toLowerCase() === color.toLowerCase()
      const variant = same(text.color)
        ? 'primary'
        : same(text.coverLight ?? '#FFFFFF')
          ? 'light'
          : same(text.coverDark ?? '#000000')
            ? 'dark'
            : 'custom'
      result[text.id] = { color, variant }
    }
  }
  return result
}

export function palette(text: Caption): CoverChoice[] {
  return [
    { variant: 'primary', color: text.color },
    { variant: 'light', color: text.coverLight ?? '#FFFFFF' },
    { variant: 'dark', color: text.coverDark ?? '#000000' },
  ]
}

export function styledCaption<T extends Caption>(
  text: T,
  choice: CoverChoice,
): T {
  const { color, variant } = choice
  const effect = text.effect
  const tint =
    variant === 'light'
      ? text.coverLightEffect
      : variant === 'dark'
        ? text.coverDarkEffect
        : undefined
  const ink =
    tint ??
    (effect?.type === 'stroke' && variant !== 'primary' ? color : undefined)
  if (!effect || !ink) return { ...text, color }
  return {
    ...text,
    color,
    effect: { ...effect, params: { ...effect.params, color: ink } },
  }
}

function linear(channel: number) {
  const v = channel / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

function luminance(r: number, g: number, b: number) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

export function readableChoice(background: number, text: Caption) {
  function contrast(choice: CoverChoice) {
    const styled = styledCaption(text, choice)
    const stroke =
      styled.effect?.type === 'stroke' ? styled.effect.params : null
    const { r, g, b, alpha } = parseCssColor(stroke?.color ?? styled.color)
    const opacity = alpha * (stroke ? stroke.opacity / 100 : 1)
    const ink = luminance(r, g, b) * opacity + background * (1 - opacity)
    return (
      (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
    )
  }
  const [primary, light, dark] = palette(text)
  if (contrast(primary) >= 4.5) return primary
  return [light, dark].reduce(
    (best, next) => (contrast(next) > contrast(best) ? next : best),
    primary,
  )
}

export function captionHeight(text: Caption) {
  const raw = isAiTextElement(text)
    ? text.previewPlaceholderText
    : text.defaultText
  if (!raw) return text.size.height
  void textFontRevision.value
  const measure = (value: string) =>
    measureKonvaText({
      element: text as TextPlaceholder,
      maxWidth: Math.max(1, text.size.width),
      text: text.textTransform === 'uppercase' ? value.toUpperCase() : value,
    }).textHeight
  return Math.max(
    text.size.height,
    measure(fitParagraphSpacing(raw, measure, text.size.height)),
  )
}

type Sample = {
  pixels: Uint8ClampedArray
  width: number
  height: number
  scale: number
}

async function samplePhoto(
  photo: PhotoPlaceholder,
  width: number,
  height: number,
): Promise<Sample | null> {
  const url = photo.defaultImageUrl!
  let timer: ReturnType<typeof setTimeout> | undefined
  const image = await Promise.race([
    loadHtmlImage(resolveAssetUrl(url) ?? url),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 4000)
    }),
  ]).finally(() => clearTimeout(timer))
  if (!image) return null
  const layout = computePhotoImageLayout(
    photo.size.width,
    photo.size.height,
    image.naturalWidth,
    image.naturalHeight,
    resolvePhotoRenderFitMode(photo.fitMode),
    getPhotoCropState(photo),
    computePhotoPageVisibleArea(photo.position, photo.size, width, height),
  )
  const surface = document.createElement('canvas')
  const scale = 320 / Math.max(width, height)
  surface.width = Math.ceil(width * scale)
  surface.height = Math.ceil(height * scale)
  const ctx = surface.getContext('2d', { willReadFrequently: true })
  if (!layout || !ctx) return null
  ctx.scale(scale, scale)
  ctx.translate(
    photo.position.x + photo.size.width / 2,
    photo.position.y + photo.size.height / 2,
  )
  ctx.rotate((photo.rotation * Math.PI) / 180)
  ctx.translate(-photo.size.width / 2, -photo.size.height / 2)
  ctx.rect(0, 0, photo.size.width, photo.size.height)
  ctx.clip()
  ctx.translate(layout.x + layout.width / 2, layout.y + layout.height / 2)
  ctx.rotate(((photo.imageRotation ?? 0) * Math.PI) / 180)
  ctx.drawImage(
    image,
    -layout.width / 2,
    -layout.height / 2,
    layout.width,
    layout.height,
  )

  const pixels = ctx.getImageData(0, 0, surface.width, surface.height).data
  return { pixels, width: surface.width, height: surface.height, scale }
}

function brightness(sample: Sample, text: Caption) {
  const { pixels, width, height, scale } = sample
  const left = Math.max(0, Math.floor(text.position.x * scale))
  const top = Math.max(0, Math.floor(text.position.y * scale))
  const right = Math.min(
    width,
    Math.ceil((text.position.x + text.size.width) * scale),
  )
  const bottom = Math.min(
    height,
    Math.ceil((text.position.y + captionHeight(text)) * scale),
  )
  let sum = 0
  let count = 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = 4 * (width * y + x)
      if (!pixels[i + 3]) continue
      sum += luminance(pixels[i], pixels[i + 1], pixels[i + 2])
      count++
    }
  }
  return count && count >= ((right - left) * (bottom - top)) / 2
    ? sum / count
    : null
}

// Cache only a small raster per current slot, never the full image. A draft can be
// released with its values. A crop or an unsaved questionnaire URL replaces the entry.
type Layer = {
  key: string
  sample: ShallowRef<Sample | null>
  ready: Promise<void>
}
const cache = new WeakMap<PlaceholderValue[], Map<string, Layer>>()

function layerFor(
  values: PlaceholderValue[],
  photo: PhotoPlaceholder,
  canvas: CanvasData,
  local: boolean,
) {
  const slot = (local ? 'draft:' : 'saved:') + photo.id
  const width = canvas.pageWidth ?? A4_PAGE_WIDTH
  const height = canvas.pageHeight ?? A4_PAGE_HEIGHT
  const key = JSON.stringify([
    width,
    height,
    photo.defaultImageUrl,
    photo.position,
    photo.size,
    photo.rotation,
    photo.imageRotation,
    photo.fitMode,
    getPhotoCropState(photo),
  ])
  const layers = cache.get(values) ?? new Map<string, Layer>()
  const existing = layers.get(slot)
  if (existing?.key === key) return existing
  const sample = shallowRef<Sample | null>(null)
  const ready = samplePhoto(photo, width, height)
    .then((result) => {
      sample.value = result
    })
    .catch(() => {
      // CORS or a broken image must not prevent editing or printing.
    })
  const entry = { key, sample, ready }
  layers.set(slot, entry)
  cache.set(values, layers)
  return entry
}

export function coverRender(
  canvas: CanvasData,
  values: PlaceholderValue[],
  localPhotos = new Set<string>(),
) {
  const photos = new Set(
    values
      .filter((row) => row.valueType === 'PHOTO' && row.jsonValue?.url)
      .map((row) => row.elementId),
  )
  const leaves = flattenTree(canvas.elements).filter(
    (leaf) => leaf.visible !== false,
  )
  const texts = leaves.filter(
    (leaf): leaf is Caption => isTextElement(leaf) || isAiTextElement(leaf),
  )
  const manual = manualChoices(values, texts)
  const layers = new Map<string, Layer>()
  for (const leaf of leaves) {
    if (
      typeof document !== 'undefined' &&
      isPhotoElement(leaf) &&
      leaf.defaultImageUrl &&
      (photos.has(leaf.id) || localPhotos.has(leaf.id))
    ) {
      layers.set(
        leaf.id,
        layerFor(values, leaf, canvas, localPhotos.has(leaf.id)),
      )
    }
  }

  function render(): CanvasData {
    const choices = new Map<string, CoverChoice>()
    const below: Sample[] = []
    for (const leaf of leaves) {
      const sample = layers.get(leaf.id)?.sample.value
      if (sample) below.push(sample)
      if (!isTextElement(leaf) && !isAiTextElement(leaf)) continue
      if (Object.hasOwn(manual, leaf.id)) {
        choices.set(leaf.id, manual[leaf.id])
        continue
      }
      for (let i = below.length - 1; i >= 0; i--) {
        const bg = brightness(below[i], leaf)
        if (bg === null) continue
        choices.set(leaf.id, readableChoice(bg, leaf))
        break
      }
    }
    return {
      ...canvas,
      elements: mapTree(canvas.elements, (leaf) => {
        const choice = choices.get(leaf.id)
        return choice && (isTextElement(leaf) || isAiTextElement(leaf))
          ? styledCaption(leaf, choice)
          : leaf
      }),
    }
  }
  return {
    render,
    async settled() {
      await Promise.all(Array.from(layers.values(), (layer) => layer.ready))
      return render()
    },
  }
}
