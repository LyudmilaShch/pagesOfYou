import { ConflictException, GoneException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { AdminOrdersService } from './admin-orders.service';

const updatedAt = new Date('2026-01-01T00:00:00Z');

function setup() {
  const order = {
    findFirst: jest.fn().mockResolvedValue({
      id: 'a', status: OrderStatus.SUBMITTED, updatedAt, fulfillment: 'PRINT',
      paidAt: null, completedAt: null,
    }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
  };
  const orderEvent = { create: jest.fn() };
  const prisma = {
    order,
    $transaction: jest.fn((work) =>
      Array.isArray(work) ? Promise.all(work) : work({ order, orderEvent }),
    ),
  };
  const service = new AdminOrdersService(prisma as never, {} as never, {} as never);
  return { service, order, orderEvent };
}

it('rejects a stale order before attempting to write', async () => {
  const { service, order } = setup();
  await expect(service.updateStatus('a', OrderStatus.PAID, 'admin', new Date(0)))
    .rejects.toThrow(ConflictException);
  expect(order.updateMany).not.toHaveBeenCalled();
});

it('does not log a transition if another write wins after the read', async () => {
  const { service, order, orderEvent } = setup();
  order.updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(service.updateStatus('a', OrderStatus.PAID, 'admin', updatedAt))
    .rejects.toThrow(ConflictException);
  expect(order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'a', status: OrderStatus.SUBMITTED, updatedAt, deletedAt: null, archivedAt: null },
  }));
  expect(orderEvent.create).not.toHaveBeenCalled();
});

it('keeps archived orders read-only even when the version matches', async () => {
  const { service, order } = setup();
  order.findFirst.mockResolvedValueOnce({ updatedAt, archivedAt: updatedAt });
  await expect(service.updateStatus('a', OrderStatus.DRAFT, 'admin', updatedAt))
    .rejects.toThrow(GoneException);
  expect(order.updateMany).not.toHaveBeenCalled();
});

it('restricts the draft filter to previously submitted orders', async () => {
  const { service, order } = setup();
  await service.findAll({ status: OrderStatus.DRAFT });
  expect(order.findMany.mock.calls[0][0].where).toEqual({
    status: OrderStatus.DRAFT, submittedAt: { not: null }, deletedAt: null,
  });
});
