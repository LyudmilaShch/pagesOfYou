/** Mirrors the backend's `OrderStatus` Prisma enum.
 * `IN_DESIGN`, `DESIGN_REVIEW` and `APPROVED` stay in the enum so old rows still read, but the
 * admin cannot assign them. `READY` is the finished state of a layout-only order.
 * Keep `allowedOrderStatuses` in sync with `backend/src/modules/admin-orders/order-status.rules.ts`. */
export type OrderStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'READY'
  | 'IN_DESIGN'
  | 'DESIGN_REVIEW'
  | 'APPROVED'
  | 'PRINTING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'

export type OrderFulfillmentKind = 'LAYOUT' | 'PRINT'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  DRAFT: 'Черновик',
  SUBMITTED: 'Оформлен',
  PAYMENT_PENDING: 'Ожидает оплаты',
  PAID: 'Оплачен',
  READY: 'Готов',
  IN_DESIGN: 'В дизайне',
  DESIGN_REVIEW: 'На проверке',
  APPROVED: 'Утверждён',
  PRINTING: 'В печати',
  SHIPPED: 'Отправлен',
  DELIVERED: 'Доставлен',
  CANCELLED: 'Отменён',
}

export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
  DRAFT: 'default',
  SUBMITTED: 'info',
  PAYMENT_PENDING: 'warning',
  PAID: 'success',
  READY: 'success',
  IN_DESIGN: 'info',
  DESIGN_REVIEW: 'warning',
  APPROVED: 'success',
  PRINTING: 'info',
  SHIPPED: 'info',
  DELIVERED: 'success',
  CANCELLED: 'error',
}

export const ORDER_FULFILLMENT_LABELS: Record<OrderFulfillmentKind, string> = {
  LAYOUT: 'Только макет',
  PRINT: 'С печатью',
}

const SHARED_PREFIX: readonly OrderStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'PAYMENT_PENDING',
  'PAID',
]

/** Statuses an admin may assign from the order card. */
export function allowedOrderStatuses(
  fulfillment: OrderFulfillmentKind | null,
): OrderStatus[] {
  if (fulfillment === 'LAYOUT') {
    return [...SHARED_PREFIX, 'READY', 'CANCELLED']
  }
  if (fulfillment === 'PRINT') {
    return [...SHARED_PREFIX, 'PRINTING', 'SHIPPED', 'DELIVERED', 'CANCELLED']
  }
  return [...SHARED_PREFIX, 'CANCELLED']
}

/** Placed-order statuses for the admin list filter. Drafts and retired design statuses are omitted. */
export const ADMIN_ORDER_STATUS_FILTERS: readonly OrderStatus[] = [
  'SUBMITTED',
  'PAYMENT_PENDING',
  'PAID',
  'READY',
  'PRINTING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]

/** One short line under the status badge. Copy depends on layout vs print where that changes the meaning. */
export function orderStatusHint(
  status: OrderStatus,
  fulfillment: OrderFulfillmentKind | null,
): string | null {
  switch (status) {
    case 'DRAFT':
      return null
    case 'SUBMITTED':
      return 'Заказ принят, ожидаем оплату.'
    case 'PAYMENT_PENDING':
      return 'Платёж создан, ждём подтверждение банка.'
    case 'PAID':
      if (fulfillment === 'LAYOUT') return 'Оплата прошла, готовим макет.'
      if (fulfillment === 'PRINT')
        return 'Оплата прошла, скоро отправим в печать.'
      return 'Оплата прошла.'
    case 'READY':
      return 'Макет готов.'
    case 'PRINTING':
      return 'Журнал печатается.'
    case 'SHIPPED':
      return 'Журнал передан в доставку.'
    case 'DELIVERED':
      return 'Журнал доставлен.'
    case 'CANCELLED':
      return 'Заказ отменён.'
    case 'IN_DESIGN':
    case 'DESIGN_REVIEW':
    case 'APPROVED':
      return 'Статус обновляется.'
    default:
      return null
  }
}
