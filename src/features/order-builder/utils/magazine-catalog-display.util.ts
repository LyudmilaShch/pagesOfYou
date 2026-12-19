import type { BadgeType, MagazineType } from '../types/magazine-type'
import { quoteJournal } from './pricing.util'
import { formatRub } from './price-copy.util'
import { pluralize } from '@/shared/utils/pluralize.util'

export type OfferKey = 'print' | 'layout'

export interface OfferLine {
  key: 'leadTime' | 'format' | 'material' | 'delivery'
  icon: string
  text: string
}

/** One informational price. Neither variant is a choice — checkout still picks print vs digital. */
export interface MagazineOffer {
  key: OfferKey
  title: string
  icon: string
  description: string | null
  price: number
  extraSpreadPrice: number
  oldPrice: number | null
  lines: OfferLine[]
  chip: string | null
}

export type BadgeTone = 'promo' | 'hit' | 'soft' | 'ink'

export interface MagazineBadge {
  text: string
  tone: BadgeTone
  icon: string
}

const BADGE_LABELS: Record<BadgeType, string> = {
  TOP: 'Хит продаж',
  NEW: 'Новинка',
  SALE: 'Акция',
  POPULAR: 'Часто выбирают',
  LIMITED: 'Ограниченная серия',
}

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function money(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) {
    return null
  }
  return value
}

function crossedOut(price: number, oldPrice: number | null | undefined): number | null {
  const old = money(oldPrice)
  if (old == null || old <= price) {
    return null
  }
  return old
}

export function pageCountLabel(includedSpreads: number | null | undefined): string | null {
  if (includedSpreads == null || !Number.isFinite(includedSpreads) || includedSpreads <= 0) {
    return null
  }
  const pages = includedSpreads * 2
  return `${pages} ${pluralize(pages, 'страница', 'страницы', 'страниц')}`
}

export function magazineOffers(type: MagazineType): MagazineOffer[] {
  const offers: MagazineOffer[] = []

  // The cover counts as one included spread. Quote the last spread in the base price.
  const quote = quoteJournal(type, type.includedSpreads - 1)
  const layoutPrice = money(type.layoutPrice) ?? money(type.basePrice)
  if (layoutPrice != null) {
    const lines: OfferLine[] = []
    const lead = text(type.layoutLeadTime)
    if (lead) lines.push({ key: 'leadTime', icon: 'mdi-clock-outline', text: lead })
    const format = text(type.layoutFormat)
    if (format && format.toUpperCase() !== 'PDF') {
      lines.push({ key: 'format', icon: 'mdi-file-document-outline', text: format })
    }
    const material = text(type.layoutMaterial)
    if (material) lines.push({ key: 'material', icon: 'mdi-layers-outline', text: material })
    offers.push({
      key: 'layout',
      title: 'Только PDF',
      icon: 'mdi-file-outline',
      description: text(type.layoutVariantDescription),
      price: quote.layoutTotal,
      extraSpreadPrice: quote.nextSpreadLayoutDelta,
      oldPrice: crossedOut(quote.layoutTotal, type.oldPrice),
      lines,
      chip: text(type.layoutDeliveryNote),
    })
  }

  if (money(type.printPrice) != null) {
    const lines: OfferLine[] = []
    const lead = text(type.printLeadTime)
    if (lead) lines.push({ key: 'leadTime', icon: 'mdi-clock-outline', text: lead })
    const format = text(type.printFormat)
    if (format) lines.push({ key: 'format', icon: 'mdi-aspect-ratio', text: format })
    const material = text(type.printMaterial)
    if (material) lines.push({ key: 'material', icon: 'mdi-layers-outline', text: material })
    const delivery = money(type.deliveryPriceFrom)
    if (delivery != null && delivery > 0) {
      lines.push({
        key: 'delivery',
        icon: 'mdi-truck-outline',
        text: `Доставка от ${formatRub(delivery)}`,
      })
    }
    offers.push({
      key: 'print',
      title: 'С печатью',
      icon: 'mdi-printer-outline',
      description: text(type.printVariantDescription),
      price: quote.withPrintTotal,
      extraSpreadPrice: quote.nextSpreadLayoutDelta + quote.nextSpreadPrintDelta,
      oldPrice: crossedOut(quote.withPrintTotal, type.oldPrintPrice),
      lines,
      chip: null,
    })
  }

  return offers
}

export function magazineBadge(type: Pick<MagazineType, 'badgeType' | 'badgeText'>): MagazineBadge | null {
  if (!type.badgeType && !text(type.badgeText)) {
    return null
  }
  const label = text(type.badgeText) || (type.badgeType ? BADGE_LABELS[type.badgeType] : null)
  if (!label) {
    return null
  }
  switch (type.badgeType) {
    case 'SALE':
      return { text: label, tone: 'promo', icon: 'mdi-fire' }
    case 'TOP':
      return { text: label, tone: 'hit', icon: 'mdi-star' }
    case 'POPULAR':
      return { text: label, tone: 'hit', icon: 'mdi-star' }
    case 'LIMITED':
      return { text: label, tone: 'ink', icon: 'mdi-timer-sand' }
    case 'NEW':
      return { text: label, tone: 'soft', icon: 'mdi-shimmer' }
    default:
      return { text: label, tone: 'soft', icon: 'mdi-tag-outline' }
  }
}
