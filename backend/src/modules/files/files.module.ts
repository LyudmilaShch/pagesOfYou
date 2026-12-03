import { Module } from '@nestjs/common';
import { StorageCleanupModule } from '../storage-cleanup/storage-cleanup.module';
import { YandexStorageProvider } from '../../shared/storage/yandex-storage.provider';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

@Module({
  imports: [StorageCleanupModule],
  controllers: [FilesController],
  providers: [FilesService, YandexStorageProvider],
  exports: [FilesService, YandexStorageProvider],
})
export class FilesModule {}
