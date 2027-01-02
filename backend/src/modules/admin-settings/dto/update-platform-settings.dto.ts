import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { HomeContentDto } from './home-content.dto';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsDivisibleBy,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';

class HomeFaqItemDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  question!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  answer!: string;
}

export class UpdatePlatformSettingsDto {
  @ValidateIf((dto) => dto.homeContent != null || dto.homeFaq != null)
  @IsDateString({ strict: true })
  expectedUpdatedAt?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HomeContentDto)
  homeContent?: HomeContentDto;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => HomeFaqItemDto)
  homeFaq?: HomeFaqItemDto[];

  @ApiPropertyOptional({ description: 'Минимальный срок изготовления журнала, рабочих дней' })
  @IsOptional()
  @IsInt()
  @Min(1)
  productionDaysMin?: number;

  @ApiPropertyOptional({ description: 'Максимальный срок изготовления журнала, рабочих дней' })
  @IsOptional()
  @IsInt()
  @Min(1)
  productionDaysMax?: number;

  @ApiPropertyOptional({
    description: 'Перегенераций текста в сутки для пользователя (0 — выключено)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  aiDailyLimitUser?: number;

  @ApiPropertyOptional({ description: 'Защитный потолок первых ИИ-текстов в сутки — пользователь' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  aiDailyFillCapUser?: number;

  @ApiPropertyOptional({
    description: 'Защитный потолок первых ИИ-текстов в сутки — гость (на IP — ×3)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  aiDailyFillCapGuest?: number;

  @ApiPropertyOptional({
    description: 'Сколько раз текст блока у гостя обновляется сам после изменения ответов',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  aiGuestAutoUpdatesPerText?: number;

  @ApiPropertyOptional({
    description:
      'Сколько незаконченных журналов гость может держать в браузере (0 — нельзя создать)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  maxJournalDraftsGuest?: number;

  @ApiPropertyOptional({
    description:
      'Сколько незаконченных журналов может держать вошедший пользователь (0 — нельзя создать)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  maxJournalDraftsUser?: number;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Максимум страниц с обложками' })
  @IsOptional()
  @IsInt()
  @Min(12)
  @Max(2147483647)
  @IsDivisibleBy(2)
  maxJournalPages?: number | null;
}
