import { OrderFulfillment, OrderStatus } from '@prisma/client';

const SHARED_PREFIX: readonly OrderStatus[] = [
  OrderStatus.DRAFT,
  OrderStatus.SUBMITTED,
  OrderStatus.PAYMENT_PENDING,
  OrderStatus.PAID,
];

/** Statuses that mean the customer has paid, so `paidAt` should be filled. */
const PAID_OR_LATER: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.PAID,
  OrderStatus.READY,
  OrderStatus.PRINTING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
]);

/** Terminal success. `completedAt` is set only while the order stays in one of these. */
const COMPLETED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.READY,
  OrderStatus.DELIVERED,
]);

/**
 * Statuses an admin may assign.
 * `fulfillment = null` (the customer has not chosen layout vs print) only allows the shared set.
 * Retired design statuses (`IN_DESIGN`, `DESIGN_REVIEW`, `APPROVED`) are never targets.
 */
export function allowedOrderStatuses(fulfillment: OrderFulfillment | null): readonly OrderStatus[] {
  if (fulfillment === OrderFulfillment.LAYOUT) {
    return [...SHARED_PREFIX, OrderStatus.READY, OrderStatus.CANCELLED];
  }
  if (fulfillment === OrderFulfillment.PRINT) {
    return [
      ...SHARED_PREFIX,
      OrderStatus.PRINTING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
      OrderStatus.CANCELLED,
    ];
  }
  return [...SHARED_PREFIX, OrderStatus.CANCELLED];
}

export function isAllowedOrderStatus(
  fulfillment: OrderFulfillment | null,
  status: OrderStatus,
): boolean {
  return allowedOrderStatuses(fulfillment).includes(status);
}

export interface OrderStatusTimestamps {
  paidAt: Date | null;
  completedAt: Date | null;
}

/**
 * Timestamps that should be stored together with the new status.
 *
 * `paidAt` is written once, on the first transition into a paid-or-later status, and kept
 * after that — including a move back to `DRAFT`, `SUBMITTED`, `PAYMENT_PENDING` or `CANCELLED`.
 * `completedAt` exists only while the status is `READY` or `DELIVERED`. Any other status
 * clears it, so an order that is not finished does not keep a completion date.
 */
export function nextStatusTimestamps(
  nextStatus: OrderStatus,
  current: OrderStatusTimestamps,
  now: Date,
): OrderStatusTimestamps {
  const paidAt = current.paidAt == null && PAID_OR_LATER.has(nextStatus) ? now : current.paidAt;

  const completedAt = COMPLETED_STATUSES.has(nextStatus) ? (current.completedAt ?? now) : null;

  return { paidAt, completedAt };
}
