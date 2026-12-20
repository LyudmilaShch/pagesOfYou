import type { CanvasData } from '@/modules/editor/models/canvas-data.model'
import type {
  JournalSpreadLayout,
  JournalSlotType,
} from '../constants/journal.constants'
import type { OrderStatus } from '../constants/order-status.constants'

export type PlaceholderValueType = 'TEXT' | 'PHOTO' | 'DATE'

export type CoverVariant = 'primary' | 'light' | 'dark' | 'custom'
export type CoverChoice = { color: string; variant: CoverVariant }
export type CoverChoices = Record<string, CoverChoice>

export interface PlaceholderJsonValue {
  coverChoices?: CoverChoices
  url?: string
  coverTextColor?: string
  coverPhraseColors?: Record<string, string>
  coverAutoColors?: Record<string, string>
  cropX?: number
  cropY?: number
  imageScale?: number
  fitMode?: 'cover' | 'fill'
  borderRadius?: number
  position?: { x?: number; y?: number }
  size?: { width?: number; height?: number }
  fontFamily?: string
  fontSize?: number
  fontWeight?: number
  fontItalic?: boolean
  textTransform?: 'none' | 'uppercase'
  textAlign?: 'left' | 'center' | 'right' | 'justify'
  letterSpacing?: number
  lineHeight?: number
  verticalAlign?: 'top' | 'middle' | 'bottom'
  color?: string
  rotation?: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  strokeStyle?: 'solid' | 'dashed'
  strokePosition?: 'center' | 'inside' | 'outside'
  /** @deprecated Legacy multi-stroke format */
  strokes?: Array<{
    color?: string
    width?: number
    style?: 'solid' | 'dashed'
    position?: 'center' | 'inside' | 'outside'
  }>
}

export type PlaceholderSource = 'AUTO' | 'AI' | 'OVERRIDDEN'

export interface PlaceholderValue {
  id: string
  elementId: string
  valueType: PlaceholderValueType
  textValue: string | null
  jsonValue: PlaceholderJsonValue | null
  source: PlaceholderSource
  /** AI text only — fingerprint of the answers it was written from (see aiAnswersSignature). */
  aiSourceHash?: string | null
  /** AI text in a guest's local draft only — how many times it already updated itself after an
   * answer change (capped by `AiUsageStatus.guestAutoUpdatesPerText`). */
  aiAutoUpdates?: number
}

export interface MagazinePageSummary {
  id: string
  name: string
  description?: string | null
  pageType: string
  previewImage: string | null
  isRequired: boolean
}

export interface JournalPage {
  id: string
  sortOrder: number
  slotType: JournalSlotType
  layoutMode: JournalSpreadLayout | null
  pageSnapshot: CanvasData
  magazinePage: MagazinePageSummary
  rightMagazinePage?: MagazinePageSummary | null
  placeholderValues: PlaceholderValue[]
}

/** A spread sitting in SpreadManagerDialog.vue's recycle bin — same shape as `JournalPage`, plus
 * when it was removed (shown as the trash list's sort key, most recent first). */
export interface TrashedJournalPage extends JournalPage {
  deletedAt: string
}

export type DeliveryMethod = 'PICKUP_POINT' | 'COURIER'

export type OrderFulfillment = 'LAYOUT' | 'PRINT'

export interface OrderDetail {
  id: string
  status: string
  magazineTypeId: string
  totalPrice: string | null
  magazineType: {
    id: string
    name: string
    slug: string
    coverImage: string | null
    basePrice: string | null
    oldPrice: string | null
    includedSpreads: number
    pricePerExtraFourPages: string | null
    layoutPrice: string | null
    printPrice: string | null
    layoutPricePerExtraSpread: string | null
    printPricePerExtraSpread: string | null
  }
  /** Пусто, пока на последнем шаге не выбран макет или печать. */
  layoutExports?: number
  layoutIssueResolved?: boolean
  layoutIssue?: string | null
  paidAt?: string | null
  fulfillment: OrderFulfillment | null
  journalPages: JournalPage[]
  questionAnswers: QuestionAnswer[]
  deliveryMethod: DeliveryMethod | null
  deliveryCity: string | null
  deliveryAddress: string | null
  deliveryPostalCode: string | null
  recipientName: string | null
  recipientPhone: string | null
  deliveryPrice: string | null
  deliveryEtaDays: number | null
  promoCode: { code: string } | null
  discountAmount: string | null
}

export interface PlaceholderInput {
  elementId: string
  valueType: PlaceholderValueType
  textValue?: string
  jsonValue?: PlaceholderJsonValue
}

/** { url } for IMAGE questions, { urls } for GALLERY questions, { items } for LIST questions (whose
 * `textValue` also holds the items, newline-joined — see OrdersService.resolveQuestionAnswerInput). */
export interface QuestionAnswerJsonValue {
  url?: string
  urls?: string[]
  /** A string, or { title, text } when the item has a description (see list-answer.util.ts). */
  items?: Array<string | { title: string; text: string }>
}

/** One saved answer to a questionnaire `Question`, at the order level — unlike
 * `PlaceholderValue`, not tied to a specific page/element, since one answer can be synced into
 * several canvas elements (possibly on different pages) that share the same `questionKey`. */
export interface QuestionAnswer {
  questionKey: string
  textValue: string | null
  jsonValue: QuestionAnswerJsonValue | null
}

export interface QuestionAnswerInput {
  questionKey: string
  textValue?: string
  jsonValue?: QuestionAnswerJsonValue
}

/** One row of the account page's journal/order lists — a lighter shape than `OrderDetail`
 * (only the cover `journalPage`, not the full list), matching what `GET /orders`
 * (`OrdersService.findAllByUser`) actually returns. `status === 'DRAFT'` means this is still an
 * in-progress journal, not a placed order. */
export interface OrderSummary {
  id: string
  status: OrderStatus
  /** «Только макет» или «С печатью». Пусто, если заказ оформили до появления выбора. */
  layoutExports?: number
  layoutIssueResolved?: boolean
  layoutIssue?: string | null
  paidAt?: string | null
  fulfillment: OrderFulfillment | null
  totalPrice: string | null
  createdAt: string
  submittedAt: string | null
  updatedAt: string
  /** Set once the year is over and only the cover is left. */
  archivedAt: string | null
  /** When draft files or the placed order's files are removed. Null for an archived order. */
  availableUntil: string | null
  magazineType: {
    id: string
    name: string
    coverImage: string | null
  }
  /** The journal's own COVER page (at most one item — the backend query already filters to
   * `slotType: COVER, take: 1`) — rendered via `JournalSpreadThumbnail` for a real thumbnail (the
   * customer's actual cover design), instead of `magazineType.coverImage`'s generic catalog photo
   * for the magazine *type*. Empty only for a malformed order with no cover slot at all. */
  journalPages: Array<{
    id: string
    slotType: JournalSlotType
    pageSnapshot: CanvasData
    placeholderValues: PlaceholderValue[]
  }>
}

export interface PaginatedOrders {
  items: OrderSummary[]
  total: number
  page: number
  limit: number
}
