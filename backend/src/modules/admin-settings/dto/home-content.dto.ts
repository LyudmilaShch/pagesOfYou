import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  IsObject,
  IsInt,
  Min,
  Max,
  Matches,
  MaxLength,
  IsString,
  IsIn,
  ValidateNested,
  ValidateIf,
} from 'class-validator';

function TextField(max = 120) {
  return applyDecorators(IsString(), Matches(/\S/), MaxLength(max));
}

const image = /^(?:\/(?:images|uploads)\/|https?:\/\/[^/\s]+\/)[^\s?#]+\.(?:jpe?g|jfif|png|webp)$/i;

function ImageList(min: number, max: number) {
  return applyDecorators(
    IsArray(),
    ArrayMinSize(min),
    ArrayMaxSize(max),
    IsString({ each: true }),
    Matches(image, { each: true }),
    MaxLength(2048, { each: true }),
  );
}
function Items(type: new () => object, min: number, max: number) {
  return applyDecorators(
    IsArray(),
    ArrayMinSize(min),
    ArrayMaxSize(max),
    IsObject({ each: true }),
    ValidateNested({ each: true }),
    Type(() => type),
  );
}
class StepDto {
  @ValidateIf((_item, value) => value !== undefined)
  @IsIn([0, 1, 2, 3, 4])
  illustration?: number;
  @TextField() title!: string;
  @TextField(1200) text!: string;
}
class ReviewDto {
  @TextField() name!: string;
  @TextField() role!: string;
  @TextField(2000) text!: string;
}
class SampleDto {
  @IsString() @MaxLength(120) occasion!: string;
  @TextField() title!: string;
  @ImageList(1, 20) images!: string[];
  @ValidateIf(
    (_item, pages) => pages !== undefined && !(Array.isArray(pages) && pages.length === 0),
  )
  @ImageList(2, 60)
  pages?: string[];
}
export class HomeContentDto {
  @TextField(120) kicker!: string;
  @TextField(120) title!: string;
  @TextField(120) accent!: string;
  @TextField(1200) intro!: string;
  @TextField(120) highlight!: string;
  @TextField(20) create!: string;
  @TextField(20) browse!: string;
  @TextField(120) heroAlt!: string;
  @TextField(120) stepsTitle!: string;
  @ValidateIf((_item, value) => value !== undefined)
  @TextField(120)
  printNotice?: string;
  @TextField(120) stepsAlt!: string;
  @Matches(image) @MaxLength(2048) stepsImage!: string;
  @TextField(120) galleryTitle!: string;
  @TextField(120) bookLabel!: string;
  @TextField(120) previewTitle!: string;
  @TextField(1200) previewText!: string;
  @TextField(24) previewButton!: string;
  @TextField(1200) galleryText!: string;
  @TextField(120) priceTitle!: string;
  @TextField(120) formatTitle!: string;
  @TextField(1200) priceText!: string;
  @TextField(120) reviewsTitle!: string;
  @TextField(120) faqTitle!: string;
  @TextField(120) cta!: string;
  @TextField(120) ctaAccent!: string;
  @ValidateIf((_item, value) => value !== undefined)
  @TextField(120)
  tagline?: string;
  @TextField(120) contacts!: string;
  @ValidateIf((_item, value) => value !== undefined)
  @TextField(120)
  socialHandle?: string;
  @TextField(30) @Matches(/^\+?[\d ()-]{5,30}$/) @Matches(/\d/) phone!: string;
  @TextField(120) hours!: string;
  @IsInt() @Min(1) @Max(999999) price!: number;
  @IsInt() @Min(0) @Max(999999) oldPrice!: number;
  @Matches(image) @MaxLength(2048) heroImage!: string;
  @Matches(image) @MaxLength(2048) previewImage!: string;
  @Items(StepDto, 1, 10) steps!: StepDto[];
  @Items(SampleDto, 1, 25) samples!: SampleDto[];
  @Items(ReviewDto, 0, 30) reviews!: ReviewDto[];
}
