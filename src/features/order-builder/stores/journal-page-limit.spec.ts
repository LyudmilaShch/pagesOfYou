import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { settingsApi } from '@/shared/api/settings.api'
import { useOrderBuilderStore } from './order-builder.store'
import type { OrderDetail } from '../types/order.types'

afterEach(() => vi.restoreAllMocks())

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
