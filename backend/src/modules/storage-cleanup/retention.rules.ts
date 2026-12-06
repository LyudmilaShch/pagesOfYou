import {
  DRAFT_RETENTION_MS,
  PLACED_ORDER_RETENTION_MS,
  TRASH_RETENTION_MS,
} from './retention.constants';

export interface RetentionOrder {
  status: string;
  deletedAt: Date | null;
  archivedAt: Date | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  paymentCount: number;
}

export interface TrashPage {
  id: string;
  slotType: string;
  deletedAt: Date | null;
}

/** The user already hid this order. The next cleanup run removes it and its files. */
export function isUserDeletedOrder(order: { deletedAt: Date | null }): boolean {
  return order.deletedAt != null;
}

/**
 * A draft the customer can still open. A payment means checkout already started, so the row is
 * kept for the placed-order year instead of the 30-day draft window.
 */
export function isExpiredLiveDraft(
  order: RetentionOrder,
  now: Date,
  ttlMs = DRAFT_RETENTION_MS,
): boolean {
  if (order.deletedAt || order.archivedAt) {
    return false;
  }
  if (order.status !== 'DRAFT' || order.paymentCount > 0) {
    return false;
  }
  return order.updatedAt.getTime() < now.getTime() - ttlMs;
}

/** Placed order, or a draft that already has a payment. Cancelled orders are included. */
export function isPlacedForRetention(order: Pick<RetentionOrder, 'status' | 'paymentCount' | 'deletedAt'>): boolean {
  if (order.deletedAt) {
    return false;
  }
  return order.status !== 'DRAFT' || order.paymentCount > 0;
}

/** Year starts when the order was placed. Drafts-with-payment that were never submitted use createdAt. */
export function orderRetentionAnchor(order: Pick<RetentionOrder, 'submittedAt' | 'createdAt'>): Date {
  return order.submittedAt ?? order.createdAt;
}

export function isDueForArchive(
  order: RetentionOrder,
  now: Date,
  ttlMs = PLACED_ORDER_RETENTION_MS,
): boolean {
  if (order.archivedAt || order.deletedAt) {
    return false;
  }
  if (!isPlacedForRetention(order)) {
    return false;
  }
  return orderRetentionAnchor(order).getTime() < now.getTime() - ttlMs;
}

export function isExpiredTrashPage(page: Pick<TrashPage, 'deletedAt'>, now: Date, ttlMs = TRASH_RETENTION_MS): boolean {
  if (!page.deletedAt) {
    return false;
  }
  return page.deletedAt.getTime() < now.getTime() - ttlMs;
}

/**
 * Placed orders lose the whole recycle bin. Drafts lose only spreads that have sat in it for
 * 14 days. The cover slot is never trash — deleting it would blank the cabinet card.
 */
export function trashPagesToRemove<T extends TrashPage>(pages: T[], placed: boolean, now: Date): T[] {
  return pages.filter((page) => {
    if (!page.deletedAt || page.slotType === 'COVER') {
      return false;
    }
    if (placed) {
      return true;
    }
    return isExpiredTrashPage(page, now);
  });
}

/** When the cabinet should say the files disappear. Null once the order is archived or deleted. */
export function availableUntil(order: RetentionOrder, draftTtlMs = DRAFT_RETENTION_MS, placedTtlMs = PLACED_ORDER_RETENTION_MS): Date | null {
  if (order.archivedAt || order.deletedAt) {
    return null;
  }
  if (isPlacedForRetention(order)) {
    return new Date(orderRetentionAnchor(order).getTime() + placedTtlMs);
  }
  if (order.status === 'DRAFT') {
    return new Date(order.updatedAt.getTime() + draftTtlMs);
  }
  return null;
}
