import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { StorageCleanupService } from './storage-cleanup.service';

@Injectable()
export class StorageCleanupScheduler {
  private readonly logger = new Logger(StorageCleanupScheduler.name);

  constructor(private readonly cleanup: StorageCleanupService) {}

  /** Nightly pass. A sleeping host will miss it — the HTTP endpoint and CLI cover that case. */
  @Cron('15 3 * * *', { name: 'storage-cleanup', timeZone: 'UTC' })
  async runNightly(): Promise<void> {
    this.logger.log('Storage cleanup started');
    try {
      const report = await this.cleanup.run();
      this.logger.log(`Storage cleanup finished: ${JSON.stringify(report)}`);
    } catch (error) {
      const stack = error instanceof Error ? error.stack : String(error);
      this.logger.error('Storage cleanup failed', stack);
    }
  }
}
