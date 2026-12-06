import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

/** One gallery photo to drop from the journal. The server finds matching slots itself. */
export class StripJournalPhotoDto {
  @ApiProperty({ description: 'Photo URL to remove from page snapshots and photo placeholders' })
  @IsString()
  @MinLength(1)
  url: string;
}
