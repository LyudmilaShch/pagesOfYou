import { GUEST_GALLERY_TTL_MS } from '../files/guest-gallery-ttl.util';

export { GUEST_GALLERY_TTL_MS };

/** Authorized drafts (`Order.status = DRAFT`, no payment) with no updates for this long are deleted. */
export const DRAFT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Placed orders (and drafts that already have a payment) stay readable for this long, then archive. */
export const PLACED_ORDER_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

/** Trashed spreads on a draft that is still being edited. Placed orders drop the whole trash at once. */
export const TRASH_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

export const CLEANUP_ORDER_BATCH = 50;
export const CLEANUP_FILE_BATCH = 100;

/** Safety cap so one run cannot loop forever if a row refuses to leave the queue. */
export const MAX_CLEANUP_BATCHES = 40;
