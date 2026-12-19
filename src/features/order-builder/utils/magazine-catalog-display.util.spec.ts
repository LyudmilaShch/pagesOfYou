import { describe, expect, it } from 'vitest'

import { calculateJournalPrice } from './pricing.util'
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
    oldPrintPrice: 6100,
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
    ...patch,
  }
}

describe('magazineOffers', () => {
  it('shows both variants as information, with metadata and a delivery hint', () => {
    const offers = magazineOffers(typeOf())
    expect(offers.map((offer) => offer.key)).toEqual(['layout', 'print'])
    expect(offers[0]).not.toHaveProperty('selected')

    const print = offers[1]
    expect(print.title).toBe('С печатью')
    expect(print.price).toBe(5600)
    expect(print.oldPrice).toBe(6100)
    expect(print.extraSpreadPrice).toBe(300)
    expect(print.chip).toBeNull()
    expect(print.description).toBe('Полноцветная печать и доставка по всей России')
    expect(print.lines.map((line) => line.text)).toEqual([
      '3–4 дня',
      'Печатный',
      'Мелованная бумага',
      'Доставка от 350 ₽',
    ])

    const layout = offers[0]
    expect(layout.title).toBe('Только PDF')
    expect(layout.description).toBe('Электронный журнал в формате PDF')
    expect(layout.price).toBe(2400)
    expect(layout.oldPrice).toBe(2900)
    expect(layout.extraSpreadPrice).toBe(0)
    expect(layout.chip).toBe('Бесплатно')
    expect(layout.lines.map((line) => line.key)).toEqual(['leadTime'])
  })

  it.each([
    [50, 300, 350],
    [50, 0, 50],
    [0, 0, 0],
  ])('matches checkout for layout +%i and print +%i per spread', (layoutFee, printFee, totalFee) => {
    const type = typeOf({
      layoutPrice: null,
      basePrice: 2000,
      oldPrintPrice: 3900,
      includedSpreads: 8,
      layoutPricePerExtraSpread: layoutFee,
      printPricePerExtraSpread: printFee,
      pricePerExtraFourPages: 900,
    })
    const [layout, print] = magazineOffers(type)
    expect(print.oldPrice).toBeNull()
    expect(print.extraSpreadPrice).toBe(totalFee)
    expect(layout.extraSpreadPrice).toBe(layoutFee)
    for (const offer of [print, layout]) {
      const choice = offer.key === 'print' ? 'PRINT' : 'LAYOUT'
      expect(offer.price).toBe(calculateJournalPrice(type, 7, choice))
      expect(offer.price + offer.extraSpreadPrice).toBe(calculateJournalPrice(type, 8, choice))
    }
  })

  it('keeps the electronic page size when it adds detail to the PDF title', () => {
    const [layout] = magazineOffers(typeOf({ printPrice: null, layoutFormat: 'PDF, А4' }))
    expect(layout.lines.find((line) => line.key === 'format')?.text).toBe('PDF, А4')
  })

  it('hides a line that has no catalog value instead of a dash', () => {
    const [, print] = magazineOffers(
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
    expect(offers[0].lines.some((line) => line.key === 'delivery')).toBe(false)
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
  it('uses distinct styles for promotions and bestsellers', () => {
    expect(magazineBadge(typeOf({ badgeType: 'SALE', badgeText: null }))).toEqual({
      text: 'Акция',
      tone: 'promo',
      icon: 'mdi-fire',
    })
    expect(magazineBadge(typeOf({ badgeType: 'TOP', badgeText: 'Хит продаж' }))).toEqual({
      text: 'Хит продаж',
      tone: 'hit',
      icon: 'mdi-star',
    })
  })

  it('returns nothing when the type has no badge', () => {
    expect(magazineBadge(typeOf({ badgeType: null, badgeText: null }))).toBeNull()
  })
})
