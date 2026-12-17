import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { yandexStorageConfig } from '../config';
import { PrismaModule } from '../database';
import { YandexStorageProvider } from '../shared/storage/yandex-storage.provider';
import { StorageCleanupService } from '../modules/storage-cleanup/storage-cleanup.service';

// Never start the nightly scheduler inside the one-shot CLI, even during a long preview.
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, load: [yandexStorageConfig] }), PrismaModule],
  providers: [StorageCleanupService, YandexStorageProvider],
})
class CleanupCliModule {}

/**
 * Same pass as the nightly scheduler and `POST /api/internal/storage-cleanup`.
 * `npm run storage-cleanup` from `backend/`. Exits 0 even when individual S3 deletes were deferred;
 * those rows stay and the next run retries them. The JSON summary lists the errors.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--dry-run')) {
    throw new Error('Usage: npm run storage-cleanup -- --dry-run | npm run storage-cleanup');
  }
  const dryRun = args.includes('--dry-run') || process.env.npm_config_dry_run === 'true';
  const app = await NestFactory.createApplicationContext(CleanupCliModule, {
    logger: ['error', 'warn'],
  });
  try {
    const service = app.get(StorageCleanupService);
    const report = dryRun ? await service.preview() : await service.run();
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
