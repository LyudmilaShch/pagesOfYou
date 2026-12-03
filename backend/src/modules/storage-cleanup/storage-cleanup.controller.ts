import { Controller, Headers, HttpCode, HttpStatus, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { cleanupSecretMatches } from './cleanup-secret.util';
import { StorageCleanupService } from './storage-cleanup.service';

@ApiTags('Internal')
@Controller('internal')
export class StorageCleanupController {
  constructor(
    private readonly cleanup: StorageCleanupService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('storage-cleanup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Run storage cleanup (guest photos, drafts, unused files, archival). For an external cron.',
  })
  @ApiHeader({ name: 'x-cleanup-secret', required: true })
  run(@Headers('x-cleanup-secret') secret?: string | string[]) {
    const provided = Array.isArray(secret) ? secret[0] : secret;
    const expected = this.config.get<string>('CLEANUP_CRON_SECRET');
    if (!cleanupSecretMatches(provided, expected)) {
      throw new UnauthorizedException('Cleanup secret is missing or does not match.');
    }
    return this.cleanup.run();
  }
}
