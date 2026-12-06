import { describe, expect, it } from 'vitest'

import type { MagazineType } from '../types/magazine-type'
import { magazineBadge, magazineOffers, pageCountLabel } from './magazine-catalog-display.util'

function typeOf(patch: Partial<MagazineType> = {}): MagazineType {
  return {
    id: 'type-1',
    name: 'Женский журнал',
    description: 'Стильный журнал',
    image: '',
    basePrice: 2400,
    oldPrice: 2900,
    includedSpreads: 10,
    pricePerExtraFourPages: null,
    layoutPrice: 2400,
    printPrice: 3200,
    layoutPricePerExtraSpread: null,
    printPricePerExtraSpread: 300,
    badgeType: 'SALE',
    badgeText: null,
    tags: ['Красота', 'Стиль'],
    oldPrintPrice: 3900,
    printLeadTime: '3–4 дня',
    layoutLeadTime: '1–2 дня',
    printFormat: 'Печатный',
    layoutFormat: 'PDF',
    printMaterial: 'Мелованная бумага',
    layoutMaterial: null,
    printVariantDescription: 'Полноцветная печать и доставка по всей России',
    layoutVariantDescription: 'Электронный журнал в формате PDF',
    deliveryPriceFrom: 350,
    layoutDeliveryNote: 'Бесплатно',
    priceExplanation: 'Базовая стоимость указана за 20 страниц.',
    priceExplanationDetails: null,
    ...patch,
  }
}

describe('magazineOffers', () => {
  it('shows both variants as information, with metadata and a delivery hint', () => {
    const offers = magazineOffers(typeOf())
    expect(offers.map((offer) => offer.key)).toEqual(['print', 'layout'])
    expect(offers[0]).not.toHaveProperty('selected')

    const print = offers[0]
    expect(print.title).toBe('С печатью')
    expect(print.price).toBe(3200)
    expect(print.oldPrice).toBe(3900)
    expect(print.priceFrom).toBe(true)
    expect(print.chip).toBeNull()
    expect(print.description).toBe('Полноцветная печать и доставка по всей России')
    expect(print.lines.map((line) => line.text)).toEqual([
      '3–4 дня',
      'Печатный',
      '20 страниц',
      'Мелованная бумага',
      'Доставка от 350 ₽',
    ])

    const layout = offers[1]
    expect(layout.title).toBe('Без печати')
    expect(layout.description).toBe('Электронный журнал в формате PDF')
    expect(layout.price).toBe(2400)
    expect(layout.oldPrice).toBe(2900)
    expect(layout.priceFrom).toBe(false)
    expect(layout.chip).toBe('Бесплатно')
    expect(layout.lines.map((line) => line.key)).toEqual(['leadTime', 'format', 'pages'])
  })

  it('hides a line that has no catalog value instead of a dash', () => {
    const [print] = magazineOffers(
      typeOf({
        printLeadTime: '  ',
        printFormat: null,
        printMaterial: '',
        deliveryPriceFrom: null,
        includedSpreads: 0,
        oldPrintPrice: 3200,
      }),
    )
    expect(print.lines).toEqual([])
    expect(print.oldPrice).toBeNull()
  })

  it('hides a variant that has no price', () => {
    const offers = magazineOffers(typeOf({ printPrice: null, layoutPrice: null, basePrice: 2400 }))
    expect(offers.map((offer) => offer.key)).toEqual(['layout'])
    expect(offers[0].price).toBe(2400)
  })
})

describe('pageCountLabel', () => {
  it('uses the spreads already included in the base price', () => {
    expect(pageCountLabel(8)).toBe('16 страниц')
    expect(pageCountLabel(1)).toBe('2 страницы')
    expect(pageCountLabel(null)).toBeNull()
  })
})

describe('magazineBadge', () => {
  it('paints the promo pill on the left and the bestseller pill on the right', () => {
    expect(magazineBadge(typeOf({ badgeType: 'SALE', badgeText: null }))).toEqual({
      text: 'Акция',
      tone: 'promo',
      icon: 'mdi-fire',
      placement: 'left',
    })
    expect(magazineBadge(typeOf({ badgeType: 'TOP', badgeText: 'Хит продаж' }))).toEqual({
      text: 'Хит продаж',
      tone: 'hit',
      icon: 'mdi-star',
      placement: 'right',
    })
  })

  it('returns nothing when the type has no badge', () => {
    expect(magazineBadge(typeOf({ badgeType: null, badgeText: null }))).toBeNull()
  })
})
