import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';

export function configureJsonParsers(app: NestExpressApplication): void {
  // The home gallery can exceed 100 KB even with URLs only.
  app.use('/api/admin/settings', json({ limit: '1mb' }));
  // Nest detects the scoped jsonParser by name and skips its global default.
  // Keep the default limit for all other routes, including admin login.
  app.useBodyParser('json');
}
