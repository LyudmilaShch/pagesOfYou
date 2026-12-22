import { describe, expect, it } from 'vitest'
import { defaultHome, resolveHomeContent } from '@/data/home.content'
import { formatPrintNotice, formatProductionDays } from './productionDays'

describe('production time notice', () => {
  it.each([
    [1, 1, '1 рабочий день'],
    [3, 3, '3 рабочих дня'],
    [5, 7, '5–7 рабочих дней'],
    [11, 12, '11–12 рабочих дней'],
  ] as const)('formats %i to %i days', (min, max, expected) => {
    expect(formatProductionDays(min, max)).toBe(expected)
  })

  it('uses the default notice for previously saved home pages', () => {
    const stored = structuredClone(defaultHome)
    Reflect.deleteProperty(stored, 'printNotice')
    const { printNotice } = resolveHomeContent(stored)
    expect(formatPrintNotice(printNotice, '5–7 рабочих дней')).toBe(
      'Печать журнала занимает 5–7 рабочих дней.',
    )
  })

  it('supports custom wording with or without a dynamic duration', () => {
    expect(formatPrintNotice('Печатаем за {срок}.', '3 рабочих дня')).toBe(
      'Печатаем за 3 рабочих дня.',
    )
    expect(formatPrintNotice('Срок уточнит менеджер.', '3 рабочих дня')).toBe(
      'Срок уточнит менеджер.',
    )
  })
})
