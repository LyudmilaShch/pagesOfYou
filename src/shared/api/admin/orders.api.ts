import { adminHttp } from '@/features/admin/api/admin-http'
import { resolveAssetUrl } from '@/shared/config/assets'
import type { BackendResponse } from '@/types/api.types'
import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import type { OrderStatus } from '@/features/order-builder/constants/order-status.constants'
import type { OrderFulfillment, PlaceholderValue } from '@/features/order-builder/types/order.types'

/** Real Prisma `OrderStatus`, including the retired design statuses and `READY`. */
export type AdminOrderStatus = OrderStatus

export interface AdminOrderCustomer {
  id: string
  phone: string | null
  name: string | null
  designerNetwork?: string | null
  designerProfile?: string | null
  email?: string | null
}

export interface AdminOrderMagazineType {
  id: string
  name: string
  coverImage: string | null
}

export interface AdminOrderListItem {
  id: string
  status: AdminOrderStatus
  /** «Только макет» / «С печатью». Empty until the customer chooses on the last step. */
  fulfillment: OrderFulfillment | null
  /** Prisma Decimal serialises as string over JSON */
  totalPrice: string | null
  currency: string
  createdAt: string
  layoutIssue?: string | null
  layoutIssueNetwork?: string | null
  layoutIssueProfile?: string | null
  layoutIssueResolved?: boolean
  layoutIssueAt?: string | null
  submittedAt: string | null
  archivedAt: string | null
  /** When the files of this order are removed. Null once it is archived. */
  availableUntil: string | null
  user: AdminOrderCustomer
  magazineType: AdminOrderMagazineType
}

export interface AdminOrderJournalPageTemplate {
  id: string
  name: string
  pageType: string
  previewImage: string | null
}

export interface AdminOrderJournalPage {
  id: string
  sortOrder: number
  slotType: string
  layoutMode: string | null
  /** Full document — lets the order detail page render a real thumbnail of what the customer
   * actually made (see `JournalSpreadThumbnail.vue`), not just the template's static preview. */
  pageSnapshot: CanvasData
  placeholderValues: PlaceholderValue[]
  magazinePage: AdminOrderJournalPageTemplate
  rightMagazinePage: AdminOrderJournalPageTemplate | null
}

export interface AdminOrderDetail extends AdminOrderListItem {
  magazineStyle: { id: string; name: string } | null
  notes: string | null
  paidAt: string | null
  completedAt: string | null
  updatedAt: string
  journalPages: AdminOrderJournalPage[]
}

export interface PaginatedAdminOrders {
  items: AdminOrderListItem[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface AdminOrdersQuery {
  review?: 'pending'
  page?: number
  limit?: number
  search?: string
  status?: AdminOrderStatus
  sortBy?: 'createdAt' | 'submittedAt' | 'totalPrice'
  sortOrder?: 'asc' | 'desc'
}

/** Full document for a single journal page — feeds the admin per-element editor. */
export interface AdminOrderJournalPageDetail {
  id: string
  sortOrder: number
  slotType: string
  layoutMode: string | null
  pageSnapshot: CanvasData
  magazinePage: AdminOrderJournalPageTemplate
  rightMagazinePage: AdminOrderJournalPageTemplate | null
  placeholderValues: PlaceholderValue[]
}

function withResolvedListItem(item: AdminOrderListItem): AdminOrderListItem {
  return {
    ...item,
    magazineType: { ...item.magazineType, coverImage: resolveAssetUrl(item.magazineType.coverImage) },
  }
}

function withResolvedTemplate(
  template: AdminOrderJournalPageTemplate | null,
): AdminOrderJournalPageTemplate | null {
  return template ? { ...template, previewImage: resolveAssetUrl(template.previewImage) } : template
}

function withResolvedPlaceholderValues(values: PlaceholderValue[]): PlaceholderValue[] {
  return values.map((value) =>
    value.valueType === 'PHOTO' && value.jsonValue?.url
      ? { ...value, jsonValue: { ...value.jsonValue, url: resolveAssetUrl(value.jsonValue.url) ?? value.jsonValue.url } }
      : value,
  )
}

function withResolvedJournalPage(page: AdminOrderJournalPageDetail): AdminOrderJournalPageDetail {
  return {
    ...page,
    magazinePage: withResolvedTemplate(page.magazinePage)!,
    rightMagazinePage: withResolvedTemplate(page.rightMagazinePage),
    placeholderValues: withResolvedPlaceholderValues(page.placeholderValues),
  }
}

function withResolvedDetail(item: AdminOrderDetail): AdminOrderDetail {
  return {
    ...item,
    magazineType: { ...item.magazineType, coverImage: resolveAssetUrl(item.magazineType.coverImage) },
    journalPages: item.journalPages.map((page) => ({
      ...page,
      magazinePage: withResolvedTemplate(page.magazinePage)!,
      rightMagazinePage: withResolvedTemplate(page.rightMagazinePage),
      placeholderValues: withResolvedPlaceholderValues(page.placeholderValues),
    })),
  }
}

/** Counts for every Prisma `OrderStatus`, including retired design statuses and `READY`. */
export interface AdminOrderStats {
  total: number
  byStatus: Record<AdminOrderStatus, number>
}

export const adminOrdersApi = {
  async pendingLayoutIssues() {
    const { data } = await adminHttp.get<BackendResponse<Array<{ id: string; magazineType: { name: string }; layoutIssueAt: string | null }>>>('/admin/orders/layout-issues/pending')
    return data.data
  },

  async setLayoutIssueStatus(id: string, resolved: boolean) {
    const { data } = await adminHttp.patch<BackendResponse<AdminOrderDetail>>('/admin/orders/' + id + '/layout-issue', { resolved })
    return withResolvedDetail(data.data)
  },

  async list(query: AdminOrdersQuery = {}): Promise<PaginatedAdminOrders> {
    const { data } = await adminHttp.get<BackendResponse<PaginatedAdminOrders>>('/admin/orders', {
      params: query,
    })
    return {
      ...data.data,
      items: data.data.items.map(withResolvedListItem),
    }
  },

  async getStats(): Promise<AdminOrderStats> {
    const { data } = await adminHttp.get<BackendResponse<AdminOrderStats>>('/admin/orders/stats')
    return data.data
  },

  async getOne(id: string): Promise<AdminOrderDetail> {
    const { data } = await adminHttp.get<BackendResponse<AdminOrderDetail>>(`/admin/orders/${id}`)
    return withResolvedDetail(data.data)
  },

  async updateStatus(id: string, status: AdminOrderStatus, expectedUpdatedAt: string): Promise<AdminOrderDetail> {
    const { data } = await adminHttp.patch<BackendResponse<AdminOrderDetail>>(
      `/admin/orders/${id}/status`,
      { status, expectedUpdatedAt },
    )
    return withResolvedDetail(data.data)
  },

  async getJournalPage(orderId: string, journalPageId: string): Promise<AdminOrderJournalPageDetail> {
    const { data } = await adminHttp.get<BackendResponse<AdminOrderJournalPageDetail>>(
      `/admin/orders/${orderId}/journal-pages/${journalPageId}`,
    )
    return withResolvedJournalPage(data.data)
  },

  async saveJournalPageCanvas(
    orderId: string,
    journalPageId: string,
    canvasData: CanvasData,
  ): Promise<AdminOrderJournalPageDetail> {
    const { data } = await adminHttp.patch<BackendResponse<AdminOrderJournalPageDetail>>(
      `/admin/orders/${orderId}/journal-pages/${journalPageId}/canvas`,
      { canvasData },
    )
    return withResolvedJournalPage(data.data)
  },

  // Raw PDF bytes, not the usual { success, data } envelope — the backend route bypasses it
  // deliberately (see AdminOrdersController.exportPdf's own comment). Can take a while (several
  // full-resolution page screenshots + a Ghostscript CMYK pass), hence the longer timeout.
  async exportPdf(orderId: string): Promise<Blob> {
    const { data } = await adminHttp.get<Blob>(`/admin/orders/${orderId}/export-pdf`, {
      responseType: 'blob',
      timeout: 180_000,
    })
    return data
  },
}
