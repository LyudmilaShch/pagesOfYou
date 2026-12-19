import { PdfExportModule } from '../pdf-export/pdf-export.module';
import { Module } from '@nestjs/common';
import { AiTextGenerationModule } from '../ai-text-generation/ai-text-generation.module';
import { StorageCleanupModule } from '../storage-cleanup/storage-cleanup.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [PdfExportModule, AiTextGenerationModule, StorageCleanupModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
