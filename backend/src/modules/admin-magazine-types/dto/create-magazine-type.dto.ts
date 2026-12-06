import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BadgeType } from '@prisma/client';

/** Empty input clears the field. A numeric string becomes a number; null stays null. */
export function toOptionalMoney(value: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : value;
}

/** Blank text clears the field. */
export function toOptionalText(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function toTagList(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value;
  }
  return value
    .filter((tag): tag is string => typeof tag === 'string')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

export class CreateMagazineTypeDto {
  @ApiProperty({ example: 'Журнал подруге' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({
    example: 'friend',
    description: 'URL-safe slug: lowercase letters, digits and hyphens only',
  })
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase alphanumeric, words separated by hyphens',
  })
  @MaxLength(100)
  slug: string;

  @ApiPropertyOptional({ example: 'Журнал с воспоминаниями для близкой подруги.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/covers/friend.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImage?: string;

  @ApiPropertyOptional({ example: 4900, description: 'Base (current) price in RUB', minimum: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  basePrice?: number;

  @ApiPropertyOptional({
    example: 7900,
    description: 'Old layout price — shown crossed-out next to the digital price when higher',
    minimum: 0,
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalMoney(value))
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  oldPrice?: number | null;

  @ApiPropertyOptional({
    example: 8,
    description:
      'How many spreads (= includedSpreads * 2 pages) basePrice already covers. Must be even — ' +
      'printing requires page counts in multiples of 4.',
    minimum: 2,
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Type(() => Number)
  includedSpreads?: number;

  @ApiPropertyOptional({
    example: 300,
    description: 'Price per extra 4 pages (= 2 spreads) beyond includedSpreads — omit/0 for no extra charge',
    minimum: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  pricePerExtraFourPages?: number;

  @ApiPropertyOptional({
    example: 1490,
    description: 'PDF layout price for the base journal',
    minimum: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  layoutPrice?: number;

  @ApiPropertyOptional({
    example: 1800,
    description: 'Print price for the base journal',
    minimum: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  printPrice?: number;

  @ApiPropertyOptional({
    example: 0,
    description: 'Extra layout price per spread beyond includedSpreads',
    minimum: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  layoutPricePerExtraSpread?: number;

  @ApiPropertyOptional({
    example: 300,
    description: 'Extra print price per spread beyond includedSpreads',
    minimum: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  printPricePerExtraSpread?: number;

  @ApiPropertyOptional({ enum: BadgeType, example: BadgeType.TOP })
  @IsOptional()
  @IsEnum(BadgeType)
  badgeType?: BadgeType;

  @ApiPropertyOptional({ example: 'Хит сезона', maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  badgeText?: string;

  @ApiPropertyOptional({
    example: 3900,
    description: 'Old print price — shown crossed-out next to printPrice',
    minimum: 0,
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalMoney(value))
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  oldPrintPrice?: number | null;

  @ApiPropertyOptional({ example: '3–4 дня', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(80)
  printLeadTime?: string | null;

  @ApiPropertyOptional({ example: '1–2 дня', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(80)
  layoutLeadTime?: string | null;

  @ApiPropertyOptional({ example: 'Печатный', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(80)
  printFormat?: string | null;

  @ApiPropertyOptional({ example: 'PDF', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(80)
  layoutFormat?: string | null;

  @ApiPropertyOptional({ example: 'Мелованная бумага', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(120)
  printMaterial?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(120)
  layoutMaterial?: string | null;

  @ApiPropertyOptional({
    example: 'Полноцветная печать и доставка по всей России',
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(300)
  printVariantDescription?: string | null;

  @ApiPropertyOptional({
    example: 'Электронный журнал в формате PDF',
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(300)
  layoutVariantDescription?: string | null;

  @ApiPropertyOptional({
    example: 350,
    description: 'Display-only “delivery from” hint in RUB. Not a delivery quote.',
    minimum: 0,
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalMoney(value))
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  deliveryPriceFrom?: number | null;

  @ApiPropertyOptional({ example: 'Бесплатно', nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(40)
  layoutDeliveryNote?: string | null;

  @ApiPropertyOptional({
    example: 'Базовая стоимость указана за 20 страниц. Каждая дополнительная страница +150 ₽.',
    nullable: true,
  })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(2000)
  priceExplanation?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => toOptionalText(value))
  @IsString()
  @MaxLength(4000)
  priceExplanationDetails?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['Красота', 'Стиль', 'Вдохновение'],
    description: 'Short pills on the step-1 details modal',
  })
  @IsOptional()
  @Transform(({ value }) => toTagList(value))
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  sortOrder?: number;

  @ApiPropertyOptional({ example: 'Журнал подруге — персональный подарок' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @ApiPropertyOptional({ example: 'Создайте персональный журнал с воспоминаниями для подруги.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  seoDescription?: string;
}
