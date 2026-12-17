import { ApiProperty } from '@nestjs/swagger';
import { OrderStatus } from '@prisma/client';
import { IsDateString, IsEnum } from 'class-validator';

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PAID })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiProperty({ format: 'date-time', description: 'updatedAt from the loaded order' })
  @IsDateString({ strict: true })
  expectedUpdatedAt!: string;
}
