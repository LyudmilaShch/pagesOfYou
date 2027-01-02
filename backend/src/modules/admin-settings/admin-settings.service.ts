import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database';
import type { UpdatePlatformSettingsDto } from './dto/update-platform-settings.dto';

const SETTINGS_ID = 'default';

@Injectable()
export class AdminSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Always returns a row — creates the default one on first read. */
  async get() {
    return this.prisma.platformSettings.upsert({
      where: { id: SETTINGS_ID },
      update: {},
      create: { id: SETTINGS_ID },
    });
  }

  async getJournalPageLimit() {
    const settings = await this.prisma.platformSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: { maxJournalPages: true },
    });
    return { maxJournalPages: settings?.maxJournalPages ?? null };
  }

  async update(dto: UpdatePlatformSettingsDto) {
    const current = await this.get();
    const content = dto.homeContent;
    if (content?.oldPrice && content.oldPrice <= content.price) {
      throw new BadRequestException('Старая цена должна быть выше текущей');
    }
    const homeContent = content
      ? {
          ...content,
          steps: content.steps.map((step) => ({ ...step })),
          samples: content.samples.map((sample) => ({ ...sample })),
          reviews: content.reviews.map((review) => ({ ...review })),
        }
      : undefined;
    const homeFaq = dto.homeFaq?.map(({ question, answer }) => ({
      question: question.trim(),
      answer: answer.trim(),
    }));
    if (homeFaq && new Set(homeFaq.map((item) => item.question)).size !== homeFaq.length) {
      throw new BadRequestException('Вопросы не должны повторяться');
    }
    const productionDaysMin = dto.productionDaysMin ?? current.productionDaysMin;
    const productionDaysMax = dto.productionDaysMax ?? current.productionDaysMax;

    if (productionDaysMax < productionDaysMin) {
      throw new BadRequestException(
        'Максимальный срок изготовления не может быть меньше минимального',
      );
    }

    const publishing = !!(homeContent || homeFaq);
    if (publishing && !dto.expectedUpdatedAt) {
      throw new BadRequestException('Для публикации нужна версия загруженных настроек');
    }
    const expected = publishing ? new Date(dto.expectedUpdatedAt!) : undefined;
    try {
      // Compare and write atomically, including simultaneous requests.
      return await this.prisma.platformSettings.update({
        where: { id: SETTINGS_ID, updatedAt: expected },
        data: {
          updatedAt: expected ? new Date(Math.max(Date.now(), expected.getTime() + 1)) : undefined,
          homeContent,
          homeFaq,
          productionDaysMin: dto.productionDaysMin ?? undefined,
          productionDaysMax: dto.productionDaysMax ?? undefined,
          aiDailyLimitUser: dto.aiDailyLimitUser ?? undefined,
          aiDailyFillCapUser: dto.aiDailyFillCapUser ?? undefined,
          aiDailyFillCapGuest: dto.aiDailyFillCapGuest ?? undefined,
          aiGuestAutoUpdatesPerText: dto.aiGuestAutoUpdatesPerText ?? undefined,
          maxJournalDraftsGuest: dto.maxJournalDraftsGuest ?? undefined,
          maxJournalDraftsUser: dto.maxJournalDraftsUser ?? undefined,
          maxJournalPages: dto.maxJournalPages,
        },
      });
    } catch (err) {
      if (
        publishing &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        throw new ConflictException('Настройки изменились с момента открытия страницы');
      }
      throw err;
    }
  }
}
