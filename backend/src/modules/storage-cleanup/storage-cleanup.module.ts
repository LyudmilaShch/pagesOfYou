import { Module } from '@nestjs/common';
import { YandexStorageProvider } from '../../shared/storage/yandex-storage.provider';
import { StorageCleanupController } from './storage-cleanup.controller';
import { StorageCleanupScheduler } from './storage-cleanup.scheduler';
import { StorageCleanupService } from './storage-cleanup.service';

@Module({
  controllers: [StorageCleanupController],
  providers: [StorageCleanupService, StorageCleanupScheduler, YandexStorageProvider],
  exports: [StorageCleanupService],
})
export class StorageCleanupModule {}
