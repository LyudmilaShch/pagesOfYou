import type { BadgeType, MagazineType } from '../types/magazine-type'
import { formatRub } from './price-copy.util'
import { pluralize } from '@/shared/utils/pluralize.util'

export type OfferKey = 'print' | 'layout'

export interface OfferLine {
  key: 'leadTime' | 'format' | 'pages' | 'material' | 'delivery'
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
  /** True when extras can raise the price above the figure on the card. */
  priceFrom: boolean
  oldPrice: number | null
  lines: OfferLine[]
  chip: string | null
}

export type BadgeTone = 'promo' | 'hit' | 'soft' | 'ink'

export interface MagazineBadge {
  text: string
  tone: BadgeTone
  icon: string
  placement: 'left' | 'right'
}

const BADGE_LABELS: Record<BadgeType, string> = {
  TOP: 'Хит продаж',
  NEW: 'Новинка',
  SALE: 'Акция',
  POPULAR: 'Популярный',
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
  const pages = pageCountLabel(type.includedSpreads)
  const pageLine = (pages: string | null): OfferLine | null =>
    pages ? { key: 'pages', icon: 'mdi-book-open-page-variant-outline', text: pages } : null
  const offers: MagazineOffer[] = []

  const printPrice = money(type.printPrice)
  if (printPrice != null) {
    const lines: OfferLine[] = []
    const lead = text(type.printLeadTime)
    if (lead) lines.push({ key: 'leadTime', icon: 'mdi-clock-outline', text: lead })
    const format = text(type.printFormat)
    if (format) lines.push({ key: 'format', icon: 'mdi-aspect-ratio', text: format })
    const pagesLine = pageLine(pages)
    if (pagesLine) lines.push(pagesLine)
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
      price: printPrice,
      priceFrom: (money(type.printPricePerExtraSpread) ?? 0) > 0 || (money(type.pricePerExtraFourPages) ?? 0) > 0,
      oldPrice: crossedOut(printPrice, type.oldPrintPrice),
      lines,
      chip: null,
    })
  }

  const layoutPrice = money(type.layoutPrice) ?? money(type.basePrice)
  if (layoutPrice != null) {
    const lines: OfferLine[] = []
    const lead = text(type.layoutLeadTime)
    if (lead) lines.push({ key: 'leadTime', icon: 'mdi-clock-outline', text: lead })
    const format = text(type.layoutFormat)
    if (format) lines.push({ key: 'format', icon: 'mdi-file-document-outline', text: format })
    const pagesLine = pageLine(pages)
    if (pagesLine) lines.push(pagesLine)
    const material = text(type.layoutMaterial)
    if (material) lines.push({ key: 'material', icon: 'mdi-layers-outline', text: material })
    offers.push({
      key: 'layout',
      title: 'Без печати',
      icon: 'mdi-file-outline',
      description: text(type.layoutVariantDescription),
      price: layoutPrice,
      priceFrom:
        (money(type.layoutPricePerExtraSpread) ?? 0) > 0 || (money(type.pricePerExtraFourPages) ?? 0) > 0,
      oldPrice: crossedOut(layoutPrice, type.oldPrice),
      lines,
      chip: text(type.layoutDeliveryNote),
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
      return { text: label, tone: 'promo', icon: 'mdi-fire', placement: 'left' }
    case 'TOP':
      return { text: label, tone: 'hit', icon: 'mdi-star', placement: 'right' }
    case 'POPULAR':
      return { text: label, tone: 'hit', icon: 'mdi-star', placement: 'right' }
    case 'LIMITED':
      return { text: label, tone: 'ink', icon: 'mdi-timer-sand', placement: 'left' }
    case 'NEW':
      return { text: label, tone: 'soft', icon: 'mdi-shimmer', placement: 'left' }
    default:
      return { text: label, tone: 'soft', icon: 'mdi-tag-outline', placement: 'left' }
  }
}
