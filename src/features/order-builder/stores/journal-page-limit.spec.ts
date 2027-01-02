import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { settingsApi } from '@/shared/api/settings.api'
import { ordersApi } from '../api/orders.api'
import { photoGalleryApi } from '../api/photo-gallery.api'
import { useOrderBuilderStore } from './order-builder.store'
import type { OrderDetail } from '../types/order.types'

afterEach(() => vi.restoreAllMocks())

it('allows adding from 18 to 20 pages and reports the limit on the next click', async () => {
  setActivePinia(createPinia())
  const store = useOrderBuilderStore()
  function orderWithSpreads(count: number): OrderDetail {
    const slots = ['COVER', ...Array(count).fill('SPREAD'), 'BACK_COVER']
    return { id: 'order', journalPages: slots.map((slotType, index) => ({ id: String(index), slotType })) } as OrderDetail
  }
  store.order = orderWithSpreads(8)
  vi.spyOn(settingsApi, 'getJournalPageLimit').mockResolvedValue(20)
  vi.spyOn(photoGalleryApi, 'list').mockResolvedValue([])
  const add = vi.spyOn(ordersApi, 'addJournalSpread').mockResolvedValue(orderWithSpreads(9))

  await store.addJournalSpread()
  expect(store.orderError).toBeNull()
  await expect(store.addJournalSpread()).rejects.toThrow('Достигнут лимит страниц. Максимум для журнала — 20.')
  expect(add).toHaveBeenCalledTimes(1)
})

it('enforces the current limit for guest adds and restores, including covers and contents', async () => {
  setActivePinia(createPinia())
  const store = useOrderBuilderStore()
  const journalPages = ['COVER', 'TOC', 'SPREAD', 'SPREAD', 'SPREAD', 'SPREAD', 'BACK_COVER']
    .map((slotType, index) => ({ id: String(index), slotType }))
  store.order = { journalPages } as OrderDetail
  store.isLocalDraft = true
  const limit = vi.spyOn(settingsApi, 'getJournalPageLimit').mockResolvedValue(12)
  await expect(store.addJournalSpread()).rejects.toThrow('12')
  await expect(store.restoreJournalSpread('trashed')).rejects.toThrow('12')
  expect(store.pageLimitReached).toBe(true)
  expect(store.order.journalPages).toHaveLength(7)

  limit.mockResolvedValue(14)
  await store.refreshJournalPageLimit()
  expect(store.pageLimitReached).toBe(false)
})
