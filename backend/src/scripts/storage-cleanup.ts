import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { StorageCleanupService } from '../modules/storage-cleanup/storage-cleanup.service';

/**
 * Same pass as the nightly scheduler and `POST /api/internal/storage-cleanup`.
 * `npm run storage-cleanup` from `backend/`. Exits 0 even when individual S3 deletes were deferred;
 * those rows stay and the next run retries them. The JSON summary lists the errors.
 */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const report = await app.get(StorageCleanupService).run();
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
