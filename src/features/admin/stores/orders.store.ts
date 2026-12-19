import { ref } from 'vue'
import { defineStore } from 'pinia'
import {
  adminOrdersApi,
  type AdminOrderDetail,
  type AdminOrderListItem,
  type AdminOrderStatus,
  type AdminOrdersQuery,
} from '@/shared/api/admin/orders.api'

export const useAdminOrdersStore = defineStore('adminOrders', () => {
  const items = ref<AdminOrderListItem[]>([])
  const total = ref(0)
  const totalPages = ref(0)
  const loading = ref(false)
  const error = ref<string | null>(null)

  const current = ref<AdminOrderDetail | null>(null)
  const loadingCurrent = ref(false)
  let loadVersion = 0

  let listVersion = 0

  async function loadOrders(query: AdminOrdersQuery = {}): Promise<void> {
    const version = ++listVersion
    loading.value = true
    error.value = null
    try {
      const result = await adminOrdersApi.list(query)
      if (version !== listVersion) return
      items.value = result.items
      total.value = result.total
      totalPages.value = result.totalPages
    } catch (err) {
      if (version !== listVersion) return
      error.value = extractMessage(err)
      throw err
    } finally {
      if (version === listVersion) loading.value = false
    }
  }

  async function updateStatus(
    id: string,
    status: AdminOrderStatus,
  ): Promise<void> {
    if (current.value?.id !== id || loadingCurrent.value) {
      throw new Error('Заказ ещё не загружен.')
    }
    const version = loadVersion
    const updated = await adminOrdersApi.updateStatus(id, status, current.value.updatedAt)
    if (version === loadVersion && current.value?.id === id) current.value = updated
    const index = items.value.findIndex((item) => item.id === id)
    if (index !== -1) {
      items.value[index] = {
        ...items.value[index],
        status: updated.status,
        fulfillment: updated.fulfillment,
      }
    }
  }

  async function loadOrder(id: string): Promise<void> {
    const version = ++loadVersion
    current.value = null
    loadingCurrent.value = true
    error.value = null
    try {
      const order = await adminOrdersApi.getOne(id)
      if (version === loadVersion) current.value = order
    } catch (err) {
      if (version !== loadVersion) return
      error.value = extractMessage(err)
      throw err
    } finally {
      if (version === loadVersion) loadingCurrent.value = false
    }
  }

  function extractMessage(err: unknown): string {
    if (err && typeof err === 'object') {
      const e = err as { response?: { data?: { message?: string } }; message?: string }
      return e.response?.data?.message ?? e.message ?? 'Произошла ошибка'
    }
    return 'Произошла ошибка'
  }

  return {
    items,
    total,
    totalPages,
    loading,
    error,
    current,
    loadingCurrent,
    loadOrders,
    loadOrder,
    updateStatus,
  }
})
