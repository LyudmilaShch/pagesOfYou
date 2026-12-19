import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { adminOrdersApi, type AdminOrderDetail } from '@/shared/api/admin/orders.api'
import { ADMIN_ORDER_STATUS_FILTERS, orderStatusHint } from '@/features/order-builder/constants/order-status.constants'
import { useAdminOrdersStore } from './orders.store'

vi.mock('@/shared/api/admin/orders.api', () => ({
  adminOrdersApi: { getOne: vi.fn(), updateStatus: vi.fn() },
}))

const a = { id: 'a', status: 'SUBMITTED', updatedAt: '2026-01-01T00:00:00.000Z' } as AdminOrderDetail
const b = { ...a, id: 'b' }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

it('hides the previous order during loading and ignores a late save', async () => {
  const store = useAdminOrdersStore()
  store.current = a
  let finish!: (value: AdminOrderDetail) => void
  vi.mocked(adminOrdersApi.updateStatus).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const saving = store.updateStatus('a', 'PAID')
  expect(adminOrdersApi.updateStatus).toHaveBeenCalledWith('a', 'PAID', a.updatedAt)
  vi.mocked(adminOrdersApi.getOne).mockResolvedValueOnce(b)
  const loading = store.loadOrder('b')
  expect(store.current).toBeNull()
  await expect(store.updateStatus('b', 'PAID')).rejects.toThrow()
  await loading
  finish({ ...a, status: 'PAID' })
  await saving
  expect(store.current).toEqual(b)
  expect(adminOrdersApi.updateStatus).toHaveBeenCalledTimes(1)
})

it('ignores an older response arriving after the next order', async () => {
  const store = useAdminOrdersStore()
  let finish!: (value: AdminOrderDetail) => void
  vi.mocked(adminOrdersApi.getOne)
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce(b)
  const first = store.loadOrder('a')
  await store.loadOrder('b')
  finish(a)
  await first
  expect(store.current).toEqual(b)
})

it('offers the draft filter and keeps the payment hint neutral', () => {
  expect(ADMIN_ORDER_STATUS_FILTERS).toContain('DRAFT')
  expect(orderStatusHint('PAYMENT_PENDING', 'PRINT')).toBe('Ждём подтверждения оплаты.')
})
