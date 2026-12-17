import {
  availableUntil,
  isDueForArchive,
  isExpiredLiveDraft,
  isExpiredTrashPage,
  isPlacedForRetention,
  isUserDeletedOrder,
  orderRetentionAnchor,
  trashPagesToRemove,
  type RetentionOrder,
} from './retention.rules';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function order(overrides: Partial<RetentionOrder> = {}): RetentionOrder {
  return {
    status: 'DRAFT',
    deletedAt: null,
    archivedAt: null,
    submittedAt: null,
    createdAt: new Date(NOW.getTime() - 400 * DAY),
    updatedAt: new Date(NOW.getTime() - 31 * DAY),
    paymentCount: 0,
    ...overrides,
  };
}

describe('retention selection', () => {
  it('expires a live draft that has not been updated for 30 days and has no payment', () => {
    expect(isExpiredLiveDraft(order(), NOW)).toBe(true);
  });

  it('keeps a draft that was touched inside the window', () => {
    expect(isExpiredLiveDraft(order({ updatedAt: new Date(NOW.getTime() - 2 * DAY) }), NOW)).toBe(false);
  });

  it('does not treat a draft with a payment as a 30-day draft', () => {
    const paidDraft = order({ paymentCount: 1, updatedAt: new Date(NOW.getTime() - 40 * DAY) });
    expect(isExpiredLiveDraft(paidDraft, NOW)).toBe(false);
    expect(isPlacedForRetention(paidDraft)).toBe(true);
  });

  it('purges an order the user already deleted, whatever its age', () => {
    expect(isUserDeletedOrder(order({ deletedAt: NOW, updatedAt: NOW }))).toBe(true);
    expect(isExpiredLiveDraft(order({ deletedAt: NOW }), NOW)).toBe(false);
  });

  it('archives placed and cancelled orders a year after submittedAt', () => {
    const submittedAt = new Date(NOW.getTime() - 366 * DAY);
    expect(isDueForArchive(order({ status: 'DELIVERED', submittedAt, updatedAt: NOW }), NOW)).toBe(true);
    expect(isDueForArchive(order({ status: 'CANCELLED', submittedAt }), NOW)).toBe(true);
  });

  it('uses createdAt when the order was never submitted', () => {
    const createdAt = new Date(NOW.getTime() - 366 * DAY);
    const paidDraft = order({ paymentCount: 1, submittedAt: null, createdAt, updatedAt: NOW });
    expect(orderRetentionAnchor(paidDraft)).toEqual(createdAt);
    expect(isDueForArchive(paidDraft, NOW)).toBe(true);
  });

  it('does not archive a placed order inside the year, or one already archived', () => {
    const submittedAt = new Date(NOW.getTime() - 200 * DAY);
    expect(isDueForArchive(order({ status: 'PAID', submittedAt }), NOW)).toBe(false);
    expect(
      isDueForArchive(
        order({ status: 'PAID', submittedAt: new Date(NOW.getTime() - 400 * DAY), archivedAt: NOW }),
        NOW,
      ),
    ).toBe(false);
  });

  it('clears every trashed spread of a placed order and only 14-day-old trash of a draft', () => {
    const fresh = { id: 'fresh', slotType: 'SPREAD', deletedAt: new Date(NOW.getTime() - 2 * DAY) };
    const stale = { id: 'stale', slotType: 'SPREAD', deletedAt: new Date(NOW.getTime() - 15 * DAY) };
    const cover = { id: 'cover', slotType: 'COVER', deletedAt: new Date(NOW.getTime() - 40 * DAY) };
    const active = { id: 'active', slotType: 'SPREAD', deletedAt: null };

    expect(trashPagesToRemove([fresh, stale, cover, active], true, NOW).map((page) => page.id)).toEqual([
      'fresh',
      'stale',
    ]);
    expect(trashPagesToRemove([fresh, stale, cover, active], false, NOW).map((page) => page.id)).toEqual(['stale']);
    expect(isExpiredTrashPage(fresh, NOW)).toBe(false);
  });

  it('reports the date files stay available and hides it after archival', () => {
    const submittedAt = new Date('2026-01-01T00:00:00.000Z');
    const placed = order({ status: 'PAID', submittedAt, updatedAt: NOW });
    expect(availableUntil(placed)?.toISOString()).toBe('2027-01-01T00:00:00.000Z');

    const draft = order({ updatedAt: new Date('2026-12-01T00:00:00.000Z') });
    expect(availableUntil(draft)?.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect(availableUntil({ ...placed, archivedAt: NOW })).toBeNull();
  });
});
