import { ConflictException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';

export function assertOrderEditable(status: OrderStatus): void {
  if (status === OrderStatus.PRINTING) {
    throw new ConflictException('Журнал уже в печати. Редактирование закрыто.');
  }
}
