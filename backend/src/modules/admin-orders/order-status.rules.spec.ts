import { OrderFulfillment, OrderStatus } from '@prisma/client';
import {
  allowedOrderStatuses,
  isAllowedOrderStatus,
  nextStatusTimestamps,
} from './order-status.rules';

const paid = new Date('2026-01-01T00:00:00.000Z');
const completed = new Date('2026-02-01T00:00:00.000Z');
const now = new Date('2026-03-01T00:00:00.000Z');

describe('allowedOrderStatuses', () => {
  it('lets a layout order finish as READY and not enter the print pipeline', () => {
    expect(allowedOrderStatuses(OrderFulfillment.LAYOUT)).toEqual([
      OrderStatus.DRAFT,
      OrderStatus.SUBMITTED,
      OrderStatus.PAYMENT_PENDING,
      OrderStatus.PAID,
      OrderStatus.READY,
      OrderStatus.CANCELLED,
    ]);
    expect(isAllowedOrderStatus(OrderFulfillment.LAYOUT, OrderStatus.PRINTING)).toBe(false);
    expect(isAllowedOrderStatus(OrderFulfillment.LAYOUT, OrderStatus.IN_DESIGN)).toBe(false);
  });

  it('lets a print order move through printing, shipping and delivery', () => {
    expect(allowedOrderStatuses(OrderFulfillment.PRINT)).toEqual([
      OrderStatus.DRAFT,
      OrderStatus.SUBMITTED,
      OrderStatus.PAYMENT_PENDING,
      OrderStatus.PAID,
      OrderStatus.PRINTING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
      OrderStatus.CANCELLED,
    ]);
    expect(isAllowedOrderStatus(OrderFulfillment.PRINT, OrderStatus.READY)).toBe(false);
    expect(isAllowedOrderStatus(OrderFulfillment.PRINT, OrderStatus.DESIGN_REVIEW)).toBe(false);
    expect(isAllowedOrderStatus(OrderFulfillment.PRINT, OrderStatus.APPROVED)).toBe(false);
  });

  it('keeps an order with no fulfillment on the shared statuses, including DRAFT', () => {
    expect(allowedOrderStatuses(null)).toEqual([
      OrderStatus.DRAFT,
      OrderStatus.SUBMITTED,
      OrderStatus.PAYMENT_PENDING,
      OrderStatus.PAID,
      OrderStatus.CANCELLED,
    ]);
  });
});

describe('nextStatusTimestamps', () => {
  it('stamps paidAt when the order becomes paid and leaves completedAt empty', () => {
    expect(
      nextStatusTimestamps(OrderStatus.PAID, { paidAt: null, completedAt: null }, now),
    ).toEqual({
      paidAt: now,
      completedAt: null,
    });
  });

  it('keeps an existing paidAt', () => {
    expect(
      nextStatusTimestamps(OrderStatus.PAID, { paidAt: paid, completedAt: null }, now).paidAt,
    ).toBe(paid);
  });

  it('stamps both dates when a layout order becomes ready', () => {
    expect(
      nextStatusTimestamps(OrderStatus.READY, { paidAt: null, completedAt: null }, now),
    ).toEqual({
      paidAt: now,
      completedAt: now,
    });
  });

  it('keeps completedAt while the order stays ready', () => {
    expect(
      nextStatusTimestamps(OrderStatus.READY, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({ paidAt: paid, completedAt: completed });
  });

  it('stamps paidAt for a print step and does not mark the order complete', () => {
    expect(
      nextStatusTimestamps(OrderStatus.PRINTING, { paidAt: null, completedAt: null }, now),
    ).toEqual({ paidAt: now, completedAt: null });
    expect(
      nextStatusTimestamps(OrderStatus.SHIPPED, { paidAt: null, completedAt: completed }, now),
    ).toEqual({ paidAt: now, completedAt: null });
  });

  it('stamps delivery as completion and keeps paidAt', () => {
    expect(
      nextStatusTimestamps(OrderStatus.DELIVERED, { paidAt: paid, completedAt: null }, now),
    ).toEqual({ paidAt: paid, completedAt: now });
  });

  it('clears completedAt when leaving READY or DELIVERED and keeps paidAt', () => {
    expect(
      nextStatusTimestamps(OrderStatus.PAID, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({
      paidAt: paid,
      completedAt: null,
    });
    expect(
      nextStatusTimestamps(OrderStatus.SHIPPED, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({ paidAt: paid, completedAt: null });
    expect(
      nextStatusTimestamps(OrderStatus.DRAFT, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({ paidAt: paid, completedAt: null });
    expect(
      nextStatusTimestamps(OrderStatus.SUBMITTED, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({ paidAt: paid, completedAt: null });
    expect(
      nextStatusTimestamps(
        OrderStatus.PAYMENT_PENDING,
        { paidAt: paid, completedAt: completed },
        now,
      ),
    ).toEqual({ paidAt: paid, completedAt: null });
  });

  it('does not invent paidAt for cancel, and drops a stale completion date', () => {
    expect(
      nextStatusTimestamps(OrderStatus.CANCELLED, { paidAt: null, completedAt: completed }, now),
    ).toEqual({ paidAt: null, completedAt: null });
    expect(
      nextStatusTimestamps(OrderStatus.CANCELLED, { paidAt: paid, completedAt: completed }, now),
    ).toEqual({ paidAt: paid, completedAt: null });
  });
});
