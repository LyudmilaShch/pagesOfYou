import { resolveAssetUrl } from '@/shared/config/assets'
import { http } from '@/shared/api/http'
import type { BackendResponse } from '@/types/api.types'
import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import type {
  DeliveryMethod,
  OrderDetail,
  PaginatedOrders,
  PlaceholderInput,
  QuestionAnswerInput,
  TrashedJournalPage,
} from '../types/order.types'
import type { JournalSlotType, JournalSpreadLayout } from '../constants/journal.constants'

export interface SetJournalPageTemplatePayload {
  layoutMode?: JournalSpreadLayout
  magazinePageId: string
  rightMagazinePageId?: string
}

export interface CalculateDeliveryPayload {
  method: DeliveryMethod
  city: string
  address: string
  postalCode?: string
  recipientName: string
  recipientPhone: string
  /** Real values from the CDEK widget's onChoose callback — omit to use the backend's stub
   * formula (e.g. the widget isn't configured yet). */
  price?: number
  etaDays?: number
  pickupPointCode?: string
}

/** A page as already assembled client-side (a guest's local draft) — sent to `createDraft` so
 * the real order is created with exactly this content instead of fresh default pages. */
export interface CreateOrderJournalPagePayload {
  slotType: JournalSlotType
  layoutMode?: JournalSpreadLayout | null
  magazinePageId: string
  rightMagazinePageId?: string | null
  sortOrder: number
  pageSnapshot: CanvasData
}

export const ordersApi = {
  /** The account page's journal/order lists — `magazineType.coverImage` comes back already
   * resolved to an absolute URL server-side (see `OrdersService.withResolvedAssets`), no extra
   * client-side resolve needed here. */
  async list(page = 1, limit = 50): Promise<PaginatedOrders> {
    const { data } = await http.get<BackendResponse<PaginatedOrders>>('/orders', {
      params: { page, limit },
    })
    return data.data
  },

  /** Soft-deletes a draft journal — the backend rejects this for anything past `DRAFT`. */
  async remove(orderId: string): Promise<void> {
    await http.delete(`/orders/${orderId}`)
  },

  async createDraft(
    magazineTypeId: string,
    journalPages?: CreateOrderJournalPagePayload[],
  ): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>('/orders', {
      magazineTypeId,
      journalPages,
    })
    return data.data
  },

  async getOne(orderId: string): Promise<OrderDetail> {
    const { data } = await http.get<BackendResponse<OrderDetail>>(`/orders/${orderId}`)
    return data.data
  },

  async savePlaceholders(
    orderId: string,
    journalPageId: string,
    values: PlaceholderInput[],
  ): Promise<OrderDetail> {
    const { data } = await http.patch<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-pages/${journalPageId}/placeholders`,
      { values },
    )
    return data.data
  },

  /** Not best-effort — unlike the automatic generation triggered by saving a questionnaire
   * answer, this is a deliberate user action, so a failure (no answers yet, YandexGPT
   * unavailable) rejects instead of silently doing nothing. */
  async regenerateAiText(
    orderId: string,
    journalPageId: string,
    elementId: string,
  ): Promise<string> {
    const { data } = await http.post<BackendResponse<{ text: string }>>(
      `/orders/${orderId}/journal-pages/${journalPageId}/elements/${elementId}/regenerate-ai-text`,
    )
    return data.data.text
  },

  /** AI-suggested items for a LIST question, from the order's other answers — not saved (the
   * questionnaire drops them into the empty inputs). Counted like a regeneration: 429 at the limit. */
  async suggestListItems(
    orderId: string,
    questionKey: string,
    count: number,
  ): Promise<Array<{ title: string; text: string }>> {
    const { data } = await http.post<BackendResponse<{ items: Array<{ title: string; text: string }> }>>(
      `/orders/${orderId}/list-items/suggest`,
      { questionKey, count },
    )
    return data.data.items
  },

  /** Brings the question-driven AI texts up to date with the saved answers — called when a
   * questionnaire step is left (saving an answer no longer generates). Best-effort server-side;
   * texts already written from these exact answers are skipped for free. See
   * `OrdersService.generateAiTextsForAnswers`. */
  async generateAiTexts(orderId: string, questionKeys: string[]): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(`/orders/${orderId}/ai-texts/generate`, {
      questionKeys,
    })
    return data.data
  },

  /** Fills the journal-wide AI texts (cover lines etc.) that are still empty — called once the
   * questionnaire is finished. Best-effort server-side: always resolves with the order, a failed
   * generation just leaves those texts empty. See `OrdersService.generateJournalAiTexts`. */
  async generateJournalAiTexts(orderId: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-ai-texts/generate`,
    )
    return data.data
  },

  /** Order-level (not page-level) — one answer can sync into elements on several journal pages
   * at once. See `OrdersService.upsertQuestionnaireAnswers`. */
  async saveQuestionnaireAnswers(
    orderId: string,
    answers: QuestionAnswerInput[],
  ): Promise<OrderDetail> {
    const { data } = await http.patch<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/questionnaire-answers`,
      { answers },
    )
    return data.data
  },

  async payLayout(orderId: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>('/orders/' + orderId + '/layout/payment', { confirmed: true })
    return data.data
  },

  async downloadLayout(orderId: string): Promise<Blob> {
    const { data } = await http.post<Blob>('/orders/' + orderId + '/layout/pdf', {}, {
      // High-resolution spreads are rendered sequentially and can take several minutes.
      responseType: 'blob', timeout: 600_000,
    })
    return data
  },

  async reportLayoutIssue(orderId: string, message: string, network: string, profile: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>('/orders/' + orderId + '/layout/issue', { message, network, profile })
    return data.data
  },

  async submit(orderId: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(`/orders/${orderId}/submit`)
    return data.data
  },

  /** Stubbed CDEK calculation — saves the delivery details on the order alongside the (fixed,
   * placeholder) price/eta the backend returns. See `CalculateDeliveryDto`. */
  async calculateDelivery(orderId: string, payload: CalculateDeliveryPayload): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/delivery/calculate`,
      payload,
    )
    return data.data
  },

  async setFulfillment(orderId: string, fulfillment: 'LAYOUT' | 'PRINT'): Promise<OrderDetail> {
    const { data } = await http.patch<BackendResponse<OrderDetail>>(`/orders/${orderId}/fulfillment`, {
      fulfillment,
    })
    return data.data
  },

  async applyPromoCode(orderId: string, code: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/promo-code`,
      { code },
    )
    return data.data
  },

  async removePromoCode(orderId: string): Promise<OrderDetail> {
    const { data } = await http.delete<BackendResponse<OrderDetail>>(`/orders/${orderId}/promo-code`)
    return data.data
  },

  async addJournalSpread(orderId: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-spreads`,
    )
    return data.data
  },

  async reorderJournalSpreads(orderId: string, spreadIds: string[]): Promise<OrderDetail> {
    const { data } = await http.patch<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-spreads/reorder`,
      { spreadIds },
    )
    return data.data
  },

  async removeJournalSpreads(orderId: string, spreadIds: string[]): Promise<OrderDetail> {
    const { data } = await http.delete<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-spreads`,
      { data: { spreadIds } },
    )
    return data.data
  },

  async restoreJournalSpread(orderId: string, spreadId: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-spreads/${spreadId}/restore`,
    )
    return data.data
  },

  async fetchTrashedJournalSpreads(orderId: string): Promise<TrashedJournalPage[]> {
    const { data } = await http.get<BackendResponse<TrashedJournalPage[]>>(
      `/orders/${orderId}/journal-spreads/trash`,
    )
    return data.data
  },

  async setJournalPageTemplate(
    orderId: string,
    journalPageId: string,
    payload: SetJournalPageTemplatePayload,
  ): Promise<OrderDetail> {
    const { data } = await http.patch<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-pages/${journalPageId}/template`,
      payload,
    )
    return data.data
  },

  /** Drops one gallery photo from every page snapshot and photo placeholder. The server matches
   * the URL itself — the client does not send a canvas document. */
  async stripJournalPhoto(orderId: string, url: string): Promise<OrderDetail> {
    const { data } = await http.post<BackendResponse<OrderDetail>>(
      `/orders/${orderId}/journal-photos/strip`,
      { url },
    )
    return data.data
  },
}

export const filesApi = {
  async uploadImage(file: File): Promise<{ id: string; url: string }> {
    const formData = new FormData()
    formData.append('file', file)

    const { data } = await http.post<BackendResponse<{ id: string; url: string }>>(
      '/files/image',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )

    const uploaded = data.data
    return {
      id: uploaded.id,
      url: resolveAssetUrl(uploaded.url) ?? uploaded.url,
    }
  },
}
