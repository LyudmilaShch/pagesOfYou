import { assertOrderEditable } from './assert-order-editable';
import { PdfExportService } from '../pdf-export/pdf-export.service';
import {
  BadRequestException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeliveryMethod,
  JournalSpreadLayout,
  OrderFulfillment,
  OrderStatus,
  PageType,
  PlaceholderSource,
  PlaceholderValueType,
  Prisma,
  QuestionType,
} from '@prisma/client';
import { PrismaService } from '../../database';
import { resolveAssetUrl } from '../../common/utils/asset-url.util';
import { MIN_JOURNAL_SPREADS } from '../../shared/constants/journal.constants';
import { normalizeCanvasData } from '../../shared/types/canvas-data.types';
import type { CanvasAiTextPlaceholder, CanvasLeafElement, CanvasTextPlaceholder } from '../../shared/types/canvas-data.types';
import { findAiTextGroupOf, flattenTree, groupAiTextLeaves } from '../../shared/utils/element-tree.util';
import { readPhotoPlaceholderUrl, samePhotoUrl, stripPhotoUrlFromElements } from '../../shared/utils/strip-photo-url.util';
import {
  compactListEntries,
  findListSettings,
  listAnswerSlots,
  listEntriesText,
  toListEntries,
} from '../../shared/utils/list-order.util';
import {
  buildJournalPromptContext,
  buildQuestionsPromptContext,
  collectJournalTexts,
} from '../../shared/utils/ai-prompt-context.util';
import { AiTextGenerationService } from '../ai-text-generation/ai-text-generation.service';
import { StorageCleanupService } from '../storage-cleanup/storage-cleanup.service';
import { availableUntil } from '../storage-cleanup/retention.rules';
import { AiUsageService, type AiUsageKind } from '../ai-text-generation/ai-usage.service';
import {
  DEFAULT_MAX_JOURNAL_DRAFTS_USER,
  JOURNAL_DRAFT_LIMIT_CODE,
} from './journal-draft-limit';
import { aiAnswersSignature } from '../../shared/utils/ai-answers-signature.util';
import { calculateJournalPrice } from '../../shared/utils/pricing.util';
import {
  buildInitialJournalSlots,
  buildJournalPageSnapshot,
  countSpreadSlots,
  groupTemplatesByPageType,
  pickDefaultSpreadTemplate,
  type JournalSlotDraft,
} from '../../shared/utils/journal-structure.util';
import {
  isFillableElement,
  isPlaceholderFilled,
  resolvePlaceholderValueType,
} from '../../shared/utils/placeholder.util';
import type { ApplyPromoCodeDto } from './dto/apply-promo-code.dto';
import type { CalculateDeliveryDto } from './dto/calculate-delivery.dto';
import type { CreateDraftOrderDto, CreateOrderJournalPageDto } from './dto/create-draft-order.dto';
import type { RemoveJournalSpreadsDto } from './dto/remove-journal-spreads.dto';
import type { ReorderJournalSpreadsDto } from './dto/reorder-journal-spreads.dto';
import type { StripJournalPhotoDto } from './dto/strip-journal-photo.dto';
import type { SetJournalPageTemplateDto } from './dto/set-journal-page-template.dto';
import type { UpsertPlaceholdersDto } from './dto/upsert-placeholders.dto';
import type {
  QuestionAnswerInputDto,
  UpsertQuestionnaireAnswersDto,
} from './dto/upsert-questionnaire-answers.dto';

const MAGAZINE_PAGE_SUMMARY = {
  id: true,
  name: true,
  description: true,
  pageType: true,
  previewImage: true,
  isRequired: true,
} as const;

const ORDER_INCLUDE = {
  magazineType: {
    select: {
      id: true,
      name: true,
      slug: true,
      coverImage: true,
      basePrice: true,
      oldPrice: true,
      includedSpreads: true,
      pricePerExtraFourPages: true,
      layoutPrice: true,
      printPrice: true,
      layoutPricePerExtraSpread: true,
      printPricePerExtraSpread: true,
    },
  },
  promoCode: {
    select: { code: true },
  },
  journalPages: {
    // Trashed spreads (SpreadManagerDialog.vue's recycle bin) stay in the table — excluding them
    // here is what keeps every consumer of ORDER_INCLUDE (findOne, addJournalSpread,
    // removeJournalSpreads, reorderJournalSpreads, restoreJournalSpread) seeing only the active
    // journal without each needing its own filter. Trash itself is read separately, via
    // listTrashedJournalSpreads's own direct (non-ORDER_INCLUDE) query.
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' as const },
    include: {
      magazinePage: {
        select: MAGAZINE_PAGE_SUMMARY,
      },
      rightMagazinePage: {
        select: MAGAZINE_PAGE_SUMMARY,
      },
      placeholderValues: true,
    },
  },
  questionAnswers: true,
} satisfies Prisma.OrderInclude;

type OrderWithDetails = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/** `generateWithinLimit`'s "no generation left today" result — distinct from `null` (the
 * generation itself produced nothing). */
const LIMIT_REACHED = Symbol('ai-limit-reached');

/** Sanity cap on a LIST answer — far above any real template's row count. */
const MAX_LIST_ANSWER_ITEMS = 50;

/** Length of a suggested list item when its texts set no tighter limit — list items are short. */
const DEFAULT_LIST_ITEM_MAX_LENGTH = 60;

/** Length of a suggested item's description when its texts set no tighter limit. */
const DEFAULT_LIST_DETAIL_MAX_LENGTH = 200;

/** A suggested item cut to its limit — characters, or whole words. */
function clampText(text: string, limit: { unit: 'characters' | 'words'; max: number | null }): string {
  if (!limit.max) {
    return text;
  }
  return limit.unit === 'words'
    ? text.split(/\s+/).filter(Boolean).slice(0, limit.max).join(' ')
    : text.slice(0, limit.max);
}

/** A list's suggestion prompt when the admin left it blank — mirrors the frontend's list.model.ts. */
const DEFAULT_LIST_SUGGEST_PROMPT =
  'Пункты — короткие и тёплые, по делу, на языке ответов: 1–5 слов, без нумерации, без повторов, ' +
  'каждый о своём. Опирайся на факты из ответов, ничего не выдумывай.';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly aiTextGeneration: AiTextGenerationService,
    private readonly aiUsage: AiUsageService,
    private readonly pdfExport: PdfExportService,
    private readonly storageCleanup: StorageCleanupService,
  ) {}

  async createDraft(userId: string, dto: CreateDraftOrderDto) {
    const magazineType = await this.prisma.magazineType.findFirst({
      where: {
        id: dto.magazineTypeId,
        isActive: true,
        deletedAt: null,
      },
    });

    if (!magazineType) {
      throw new NotFoundException('Magazine type not found or inactive.');
    }

    const templatePages = await this.prisma.magazinePage.findMany({
      where: { magazineTypeId: dto.magazineTypeId, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });

    if (templatePages.length === 0) {
      throw new BadRequestException(
        'This magazine type has no page templates configured yet.',
      );
    }

    const catalog = groupTemplatesByPageType(templatePages);
    if (catalog.cover.length === 0 || catalog.backCover.length === 0) {
      throw new BadRequestException(
        'Magazine type must have at least one cover and one back cover template.',
      );
    }

    const journalSlots: JournalSlotDraft[] =
      dto.journalPages && dto.journalPages.length > 0
        ? this.buildJournalSlotsFromDto(dto.journalPages, templatePages)
        : buildInitialJournalSlots(templatePages, {
            includedSpreads: magazineType.includedSpreads,
            configuredSpreads: await this.loadConfiguredSpreads(dto.magazineTypeId),
          });

    const styleLink = await this.prisma.magazineTypeStyle.findFirst({
      where: { magazineTypeId: dto.magazineTypeId },
      orderBy: { sortOrder: 'asc' },
      select: { magazineStyleId: true },
    });

    const totalPrice = calculateJournalPrice(magazineType, countSpreadSlots(journalSlots));

    const settings = await this.prisma.platformSettings.findUnique({
      where: { id: 'default' },
      select: { maxJournalDraftsUser: true },
    });
    const draftLimit = settings?.maxJournalDraftsUser ?? DEFAULT_MAX_JOURNAL_DRAFTS_USER;

    const order = await this.prisma.$transaction(async (tx) => {
      const openDrafts = await tx.order.count({
        where: { userId, status: OrderStatus.DRAFT, deletedAt: null },
      });
      if (openDrafts >= draftLimit) {
        throw new BadRequestException(JOURNAL_DRAFT_LIMIT_CODE);
      }

      const created = await tx.order.create({
        data: {
          userId,
          magazineTypeId: dto.magazineTypeId,
          magazineStyleId: styleLink?.magazineStyleId ?? null,
          status: OrderStatus.DRAFT,
          totalPrice,
          magazineTypeSnapshot: {
            id: magazineType.id,
            name: magazineType.name,
            slug: magazineType.slug,
            basePrice: magazineType.basePrice,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      await tx.journalPage.createMany({
        data: journalSlots.map((slot) => ({
          orderId: created.id,
          magazinePageId: slot.magazinePageId,
          rightMagazinePageId: slot.rightMagazinePageId,
          slotType: slot.slotType,
          layoutMode: slot.layoutMode,
          sortOrder: slot.sortOrder,
          pageSnapshot: slot.pageSnapshot as unknown as Prisma.InputJsonValue,
        })),
      });

      return created;
    });

    this.logger.log(`Draft order created: ${order.id} for user ${userId}`);
    return this.findOne(order.id, userId);
  }

  /** Turns an already-assembled set of journal pages (a guest's local draft, built entirely
   * client-side) into the slot shape `createDraft` persists — validated against this magazine
   * type's own templates rather than trusted blindly, since the caller is an ordinary
   * (non-admin) user. */
  private buildJournalSlotsFromDto(
    pages: CreateOrderJournalPageDto[],
    templatePages: Array<{ id: string }>,
  ): JournalSlotDraft[] {
    const validTemplateIds = new Set(templatePages.map((page) => page.id));

    for (const page of pages) {
      if (!validTemplateIds.has(page.magazinePageId)) {
        throw new BadRequestException(
          `Unknown template "${page.magazinePageId}" for this magazine type.`,
        );
      }
      if (page.rightMagazinePageId && !validTemplateIds.has(page.rightMagazinePageId)) {
        throw new BadRequestException(
          `Unknown template "${page.rightMagazinePageId}" for this magazine type.`,
        );
      }
    }

    const hasCover = pages.some((page) => page.slotType === PageType.COVER);
    const hasBackCover = pages.some((page) => page.slotType === PageType.BACK_COVER);
    if (!hasCover || !hasBackCover) {
      throw new BadRequestException('Journal must include a cover and a back cover.');
    }

    if (countSpreadSlots(pages) < MIN_JOURNAL_SPREADS) {
      throw new BadRequestException(
        `Journal must contain at least ${MIN_JOURNAL_SPREADS} spreads.`,
      );
    }

    return pages.map((page) => ({
      slotType: page.slotType,
      layoutMode: page.layoutMode ?? null,
      magazinePageId: page.magazinePageId,
      rightMagazinePageId: page.rightMagazinePageId ?? null,
      sortOrder: page.sortOrder,
      pageSnapshot: normalizeCanvasData(page.pageSnapshot),
    }));
  }

  async findAllByUser(userId: string, page: number, limit: number) {
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          magazineType: {
            select: { id: true, name: true, coverImage: true },
          },
          // The account page renders each journal's actual cover (via `JournalSpreadThumbnail`,
          // same as the "Структура" panel/admin order review) instead of the magazine *type*'s
          // static marketing image — a customer's own cover almost always looks different from
          // the type's generic catalog photo once they've personalized it. Also fetches the
          // journal's first interior spread as a fallback source — many cover templates carry no
          // photo slot at all (just title/text), so a customer who filled in every interior photo
          // would otherwise see a "photo-less" card even though their journal is full of them (see
          // `coverCanvas` in AccountPage.vue, which picks whichever of the two actually has one).
          // `sortOrder asc` + excluding TOC/BACK_COVER from the filter means this always lands on
          // exactly [cover, first spread] regardless of whether a TOC page sits between them.
          journalPages: {
            where: { slotType: { in: [PageType.COVER, PageType.SPREAD] } },
            orderBy: { sortOrder: 'asc' },
            take: 2,
            select: { id: true, slotType: true, pageSnapshot: true, placeholderValues: true },
          },
          payments: { select: { id: true }, take: 1 },
        },
      }),
      this.prisma.order.count({ where: { userId, deletedAt: null } }),
    ]);

    return {
      items: items.map((item) => {
        const { payments, ...rest } = item;
        return {
          ...this.withResolvedAssets(rest),
          availableUntil: availableUntil({
            status: rest.status,
            deletedAt: rest.deletedAt,
            archivedAt: rest.archivedAt,
            submittedAt: rest.submittedAt,
            createdAt: rest.createdAt,
            updatedAt: rest.updatedAt,
            paymentCount: payments.length,
          })?.toISOString() ?? null,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async findOne(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    return this.withResolvedAssets(order);
  }

  async upsertPlaceholders(
    orderId: string,
    journalPageId: string,
    userId: string,
    dto: UpsertPlaceholdersDto,
  ) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    const journalPage = await this.prisma.journalPage.findFirst({
      where: { id: journalPageId, orderId },
    });

    if (!journalPage) {
      throw new NotFoundException('Journal page not found in this order.');
    }

    const canvas = normalizeCanvasData(journalPage.pageSnapshot);
    const elementMap = new Map(flattenTree(canvas.elements).map((element) => [element.id, element]));

    for (const input of dto.values) {
      // A page-scoped style row has no text or photo value. In particular it must
      // never turn a questionnaire photo into an OVERRIDDEN placement.
      if (input.elementId === '__cover_colors__') {
        const choices = input.jsonValue?.coverChoices;
        if (
          journalPage.slotType !== PageType.COVER || input.valueType !== PlaceholderValueType.TEXT ||
          elementMap.has(input.elementId) || !choices || typeof choices !== 'object' || Array.isArray(choices)
        ) {
          throw new BadRequestException('Некорректные настройки обложки.');
        }
        const styles: Record<string, { color: string; variant: string }> = Object.create(null);
        for (const [id, choice] of Object.entries(choices)) {
          const target = elementMap.get(id);
          if (!target || !['title-placeholder', 'subtitle-placeholder', 'text-placeholder', 'ai-text-placeholder'].includes(target.type)
            || typeof choice?.color !== 'string' || choice.color.length > 64
            || !/^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([0-9., ]+\))$/i.test(choice.color)
            || !['primary', 'light', 'dark', 'custom'].includes(choice.variant)) {
            throw new BadRequestException('Некорректный цвет надписи.');
          }
          styles[id] = { color: choice.color, variant: choice.variant };
        }
        const data = {
          valueType: PlaceholderValueType.TEXT,
          source: PlaceholderSource.OVERRIDDEN,
          jsonValue: { coverChoices: styles },
        };
        await this.prisma.placeholderValue.upsert({
          where: { journalPageId_elementId: { journalPageId, elementId: input.elementId } },
          create: { journalPageId, elementId: input.elementId, ...data },
          update: data,
        });
        continue;
      }
      const element = elementMap.get(input.elementId);
      // A manual edit of an ai-text-placeholder's generated text (the "pencil" icon on the
      // questionnaire book preview) also goes through this endpoint — deliberately NOT folded
      // into `isFillableElement` itself, since that's also used for required-field/print-
      // completeness checks an ai-text-placeholder must stay excluded from (it's never directly
      // "required" — its content only ever comes from generation or this manual override).
      if (order.layoutExports > 0 && element && element.type !== 'photo-placeholder' && 'questionKey' in element && element.questionKey) {
        throw new BadRequestException('Ответы анкеты заблокированы после выгрузки PDF.');
      }
      const isAiTextManualEdit = element?.type === 'ai-text-placeholder';

      if (!element || (!isFillableElement(element) && !isAiTextManualEdit)) {
        throw new BadRequestException(
          `Element "${input.elementId}" is not a fillable placeholder.`,
        );
      }

      const expectedType = resolvePlaceholderValueType(element);
      if (input.valueType !== expectedType) {
        throw new BadRequestException(
          `Invalid value type for element "${input.elementId}".`,
        );
      }

      const isEmpty =
        expectedType === PlaceholderValueType.PHOTO
          ? !(input.jsonValue as { url?: string } | undefined)?.url?.trim()
          : !input.textValue?.trim();

      if (isEmpty) {
        // `deleteMany` rather than a by-id `delete` off a snapshot read earlier in this loop —
        // that snapshot goes stale the instant a concurrent request (e.g. two rapid autosaves, or
        // "Автозаполнение журнала" touching several elements at once) changes the same row, and a
        // by-id delete of an already-deleted row throws (P2025) instead of just no-op'ing.
        await this.prisma.placeholderValue.deleteMany({
          where: { journalPageId, elementId: input.elementId },
        });
        continue;
      }

      const data = {
        valueType: input.valueType,
        textValue: input.textValue?.trim() || null,
        jsonValue:
          input.jsonValue !== undefined
            ? (input.jsonValue as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        // A direct write through this endpoint is always a deliberate user edit (simple editor) —
        // distinct from a value derived by syncAnswersToPlaceholders from a questionnaire answer.
        // Marking it OVERRIDDEN stops that sync from silently clobbering it on the next answer save.
        source: PlaceholderSource.OVERRIDDEN,
      };

      // `upsert` (not a read-then-create-or-update off a snapshot fetched before this loop
      // started) — that snapshot can't see rows a concurrent request creates while this loop is
      // running, so two requests (or two entries for the same elementId in one payload) can both
      // decide "no existing row" and both `create()`, and the second hits the (journalPageId,
      // elementId) unique constraint and 500s. `upsert` makes the create-or-update decision
      // atomically in the database instead, so it can't race.
      await this.prisma.placeholderValue.upsert({
        where: { journalPageId_elementId: { journalPageId, elementId: input.elementId } },
        create: { journalPageId, elementId: input.elementId, ...data },
        update: data,
      });
    }

    return this.findOne(orderId, userId);
  }

  /**
   * Saves questionnaire answers at the order level (one row per `(orderId, questionKey)` — a
   * single answer can be bound to elements on several `JournalPage`s at once, unlike
   * `PlaceholderValue` which is keyed per page/element) and projects the changed answers into
   * every matching canvas element via `syncAnswersToPlaceholders`.
   */
  async upsertQuestionnaireAnswers(
    orderId: string,
    userId: string,
    dto: UpsertQuestionnaireAnswersDto,
  ) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    if (order.layoutExports > 0) {
      throw new BadRequestException('Анкета закрыта для изменений.');
    }

    const keys = dto.answers.map((input) => input.questionKey);

    const [questions, existingAnswers] = await Promise.all([
      this.prisma.question.findMany({
        where: { magazineTypeId: order.magazineTypeId, key: { in: keys }, deletedAt: null },
        include: { options: true },
      }),
      this.prisma.questionAnswer.findMany({
        where: { orderId, questionKey: { in: keys } },
      }),
    ]);
    const questionByKey = new Map(questions.map((question) => [question.key, question]));
    const existingByKey = new Map(existingAnswers.map((answer) => [answer.questionKey, answer]));

    const changedKeys = new Set<string>();

    for (const input of dto.answers) {
      const question = questionByKey.get(input.questionKey);

      if (!question) {
        throw new BadRequestException(`Question "${input.questionKey}" not found.`);
      }

      const { isEmpty, textValue, jsonValue } = this.resolveQuestionAnswerInput(question, input);
      const existing = existingByKey.get(input.questionKey);

      if (isEmpty) {
        if (existing) {
          await this.prisma.questionAnswer.delete({ where: { id: existing.id } });
          changedKeys.add(input.questionKey);
        }
        continue;
      }

      await this.prisma.questionAnswer.upsert({
        where: { orderId_questionKey: { orderId, questionKey: input.questionKey } },
        create: { orderId, questionKey: input.questionKey, textValue, jsonValue: jsonValue ?? Prisma.JsonNull },
        update: { textValue, jsonValue: jsonValue ?? Prisma.JsonNull },
      });
      changedKeys.add(input.questionKey);
    }

    // AI texts are NOT generated here — this runs on every autosave while the customer is still
    // typing; the questionnaire asks for them once a step is left (generateAiTextsForAnswers).
    if (changedKeys.size > 0) {
      await this.syncAnswersToPlaceholders(orderId, { questionKeys: [...changedKeys] });
    }

    return this.findOne(orderId, userId);
  }

  /**
   * Brings the order's question-driven AI texts up to date with its answers — called by the
   * questionnaire when a step is left. Every text whose questions are all answered is considered,
   * not only those fed by `changedKeys`: one that's already written from exactly these answers
   * (see aiAnswersSignature) is skipped for free, so a repeated call costs nothing.
   */
  async generateAiTextsForAnswers(orderId: string, userId: string, changedKeys: string[]) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    await this.generateAiTextForElements(orderId, { userId, changedKeys });
    return this.findOne(orderId, userId);
  }

  /** Validates one answer input against its `Question.type` and normalizes it into the shape
   * `QuestionAnswer` stores: TEXT/TEXTAREA/DATE/SELECT → `textValue`, IMAGE → `{ url }`,
   * GALLERY → `{ urls }`, LIST → `{ items }` plus the items joined into `textValue` (so AI prompts
   * and "is it answered" checks read a list like any text answer). SELECT is additionally checked
   * against the question's own options. */
  private resolveQuestionAnswerInput(
    question: Prisma.QuestionGetPayload<{ include: { options: true } }>,
    input: QuestionAnswerInputDto,
  ): { isEmpty: boolean; textValue: string | null; jsonValue: Prisma.InputJsonValue | null } {
    switch (question.type) {
      case QuestionType.TEXT:
      case QuestionType.TEXTAREA:
      case QuestionType.DATE: {
        const value = input.textValue?.trim() || null;
        return { isEmpty: !value, textValue: value, jsonValue: null };
      }

      case QuestionType.SELECT: {
        const value = input.textValue?.trim() || null;

        if (value && !question.options.some((option) => option.value === value)) {
          throw new BadRequestException(`Invalid option for question "${question.key}".`);
        }

        return { isEmpty: !value, textValue: value, jsonValue: null };
      }

      case QuestionType.IMAGE: {
        const url = typeof input.jsonValue?.url === 'string' ? input.jsonValue.url.trim() : '';
        return {
          isEmpty: !url,
          textValue: null,
          jsonValue: url ? ({ url } as Prisma.InputJsonValue) : null,
        };
      }

      case QuestionType.GALLERY: {
        const rawUrls = input.jsonValue?.urls;
        const urls = Array.isArray(rawUrls)
          ? rawUrls.filter(
              (url): url is string => typeof url === 'string' && url.trim().length > 0,
            )
          : [];
        return {
          isEmpty: urls.length === 0,
          textValue: null,
          jsonValue: urls.length > 0 ? ({ urls } as Prisma.InputJsonValue) : null,
        };
      }

      case QuestionType.LIST: {
        // Items are strings, or { title, text } when they have a description (list.model.ts).
        const items = compactListEntries(toListEntries(input.jsonValue?.items));

        if (items.length > MAX_LIST_ANSWER_ITEMS) {
          throw new BadRequestException(`Too many items for question "${question.key}".`);
        }

        return {
          isEmpty: items.length === 0,
          textValue: items.length > 0 ? listEntriesText(toListEntries(items)) : null,
          jsonValue: items.length > 0 ? ({ items } as unknown as Prisma.InputJsonValue) : null,
        };
      }
    }
  }

  /** `text-placeholder`/`title-placeholder`/`subtitle-placeholder`/`photo-placeholder` are the
   * only leaf types a QuestionAnswer ever writes into — `ai-text-placeholder` reads `questionKeys`
   * but is deliberately never written here (excluded from `isFillableElement` too): its content
   * comes from AI generation, a later phase, not a direct answer projection. */
  private matchesQuestionKey(leaf: CanvasLeafElement, key: string): boolean {
    if (
      leaf.type === 'text-placeholder' ||
      leaf.type === 'title-placeholder' ||
      leaf.type === 'subtitle-placeholder' ||
      leaf.type === 'photo-placeholder'
    ) {
      return leaf.questionKey === key;
    }

    return false;
  }

  /**
   * Projects `QuestionAnswer` rows into every matching canvas element's `PlaceholderValue`,
   * scoped by `questionKeys` (incremental — called after an answer changes) and/or
   * `journalPageIds` (called after a page's template is swapped and its snapshot regenerated).
   * With neither filter, re-applies every answer of the order across every page. Never touches a
   * `PlaceholderValue` whose `source` is already `OVERRIDDEN`.
   */
  private async syncAnswersToPlaceholders(
    orderId: string,
    options: { questionKeys?: string[]; journalPageIds?: string[] },
  ): Promise<void> {
    const [answers, journalPages] = await Promise.all([
      this.prisma.questionAnswer.findMany({
        where: {
          orderId,
          ...(options.questionKeys && { questionKey: { in: options.questionKeys } }),
        },
      }),
      this.prisma.journalPage.findMany({
        where: {
          orderId,
          ...(options.journalPageIds && { id: { in: options.journalPageIds } }),
        },
        orderBy: { sortOrder: 'asc' },
        include: { placeholderValues: true },
      }),
    ]);

    if (journalPages.length === 0) {
      return;
    }

    const answerByKey = new Map(answers.map((answer) => [answer.questionKey, answer]));
    // Keys to process: explicit list when given (may include a key whose answer was just
    // deleted, which must still clear its previously-synced elements), otherwise every answer.
    const keysToProcess = options.questionKeys ?? [...answerByKey.keys()];

    if (keysToProcess.length === 0) {
      return;
    }

    const pagesWithLeaves = journalPages.map((page) => {
      const elements = normalizeCanvasData(page.pageSnapshot).elements;
      return { page, elements, leaves: flattenTree(elements) };
    });

    const writes: Prisma.PrismaPromise<unknown>[] = [];

    for (const key of keysToProcess) {
      const answer = answerByKey.get(key) ?? null;

      const matches: Array<{ journalPageId: string; element: CanvasLeafElement }> = [];
      // A LIST answer fills its lists' rows one entry each, in reading order (`listOrder`, then the
      // next page) — the row's 'item' text the title, its 'detail' text the description.
      const listSlotByElementId = new Map<string, { entry: number; field: 'title' | 'text' }>();
      let listEntryOffset = 0;
      for (const { page, elements, leaves } of pagesWithLeaves) {
        for (const leaf of leaves) {
          if (this.matchesQuestionKey(leaf, key)) {
            matches.push({ journalPageId: page.id, element: leaf });
          }
        }
        const { slots, rowCount } = listAnswerSlots(elements, key);
        for (const [elementId, slot] of slots) {
          listSlotByElementId.set(elementId, { ...slot, entry: listEntryOffset + slot.entry });
        }
        listEntryOffset += rowCount;
      }

      if (matches.length === 0) {
        continue;
      }

      const galleryUrls = Array.isArray((answer?.jsonValue as { urls?: unknown } | null)?.urls)
        ? ((answer!.jsonValue as { urls: string[] }).urls)
        : null;
      const listEntries = Array.isArray((answer?.jsonValue as { items?: unknown } | null)?.items)
        ? toListEntries((answer!.jsonValue as { items: unknown }).items)
        : null;

      matches.forEach(({ journalPageId, element }, index) => {
        const journalPage = journalPages.find((page) => page.id === journalPageId)!;
        const existing = journalPage.placeholderValues.find(
          (value) => value.elementId === element.id,
        );

        if (existing?.source === PlaceholderSource.OVERRIDDEN) {
          return;
        }

        if (element.type === 'photo-placeholder') {
          const url = galleryUrls
            ? galleryUrls[index]
            : (answer?.jsonValue as { url?: string } | null)?.url;
          const trimmedUrl = typeof url === 'string' ? url.trim() : '';

          if (!trimmedUrl) {
            if (existing) {
              writes.push(this.prisma.placeholderValue.delete({ where: { id: existing.id } }));
            }
            return;
          }

          const mergedJson = {
            ...((existing?.jsonValue as Record<string, unknown> | null) ?? {}),
            url: trimmedUrl,
          } as Prisma.InputJsonValue;

          writes.push(
            existing
              ? this.prisma.placeholderValue.update({
                  where: { id: existing.id },
                  data: {
                    jsonValue: mergedJson,
                    valueType: PlaceholderValueType.PHOTO,
                    source: PlaceholderSource.AUTO,
                  },
                })
              : this.prisma.placeholderValue.create({
                  data: {
                    journalPageId,
                    elementId: element.id,
                    valueType: PlaceholderValueType.PHOTO,
                    jsonValue: mergedJson,
                    source: PlaceholderSource.AUTO,
                  },
                }),
          );
          return;
        }

        const listSlot = listEntries ? listSlotByElementId.get(element.id) : undefined;
        const textValue = listSlot
          ? listEntries![listSlot.entry]?.[listSlot.field]?.trim()
          : answer?.textValue?.trim();

        if (!textValue) {
          if (existing) {
            writes.push(this.prisma.placeholderValue.delete({ where: { id: existing.id } }));
          }
          return;
        }

        const valueType = resolvePlaceholderValueType(element);

        writes.push(
          existing
            ? this.prisma.placeholderValue.update({
                where: { id: existing.id },
                data: { textValue, valueType, source: PlaceholderSource.AUTO },
              })
            : this.prisma.placeholderValue.create({
                data: {
                  journalPageId,
                  elementId: element.id,
                  textValue,
                  valueType,
                  source: PlaceholderSource.AUTO,
                },
              }),
        );
      });
    }

    if (writes.length > 0) {
      await this.prisma.$transaction(writes);
    }
  }

  /**
   * Writes every question-driven `ai-text-placeholder` that's due via YandexGPT (see
   * `AiTextGenerationService`): all its questions answered, and either no text yet (a `fill` —
   * never limited visibly) or a text written from different answers (an update — a
   * `regenerate`, charged to the daily limit; at the limit the old text simply stays and the
   * customer sees it flagged as outdated). Texts written before answers were fingerprinted
   * (`aiSourceHash` null) only update when one of `changedKeys` feeds them. Writes `source: AI`
   * and is best-effort: any failure (missing config, upstream error) is logged and swallowed.
   */
  private async generateAiTextForElements(
    orderId: string,
    options: { userId: string; changedKeys?: string[]; journalPageIds?: string[] },
  ): Promise<void> {
    try {
      const journalPages = await this.prisma.journalPage.findMany({
        where: {
          orderId,
          ...(options.journalPageIds && { id: { in: options.journalPageIds } }),
        },
        orderBy: { sortOrder: 'asc' },
        include: { placeholderValues: true },
      });

      if (journalPages.length === 0) {
        return;
      }

      const pagesWithLeaves = journalPages.map((page) => ({
        page,
        leaves: flattenTree(normalizeCanvasData(page.pageSnapshot).elements),
      }));

      const allAnswers = await this.prisma.questionAnswer.findMany({ where: { orderId } });
      const answerByKey = new Map(allAnswers.map((answer) => [answer.questionKey, answer.textValue]));
      // Same "answered" criterion buildAiPromptContext uses (non-empty textValue) — gates
      // generation below on every one of an element's questionKeys meeting it, not just one.
      const answeredKeys = new Set(
        allAnswers.filter((answer) => answer.textValue?.trim()).map((answer) => answer.questionKey),
      );
      const changedKeys = new Set(options.changedKeys ?? []);

      // One generated TEXT at a time — a chain's parts (see groupAiTextLeaves) are generated
      // together in one request; its first part's prompt/questionKeys speak for the whole chain
      // (the editor mirrors them across parts).
      for (const { page: journalPage, leaves } of pagesWithLeaves) {
        for (const parts of groupAiTextLeaves(leaves)) {
          const lead = parts[0];
          // Journal-wide texts wait for the finished questionnaire (generateJournalAiTexts) —
          // their questionKeys are wishes, not triggers.
          if (lead.contentSource === 'journal' || lead.questionKeys.length === 0) {
            continue;
          }
          // Wait for every one of this text's feeding questions — generating from a partial
          // answer set (e.g. 1 of 2 questions) would need regenerating anyway once the rest come
          // in, and risks YandexGPT inventing content for the still-missing ones.
          if (!lead.questionKeys.every((key) => answeredKeys.has(key))) {
            continue;
          }

          const existingByElementId = new Map(
            journalPage.placeholderValues.map((value) => [value.elementId, value]),
          );
          // A part the customer edited by hand keeps its text; the rest of its chain still regenerates.
          const writableParts = parts.filter(
            (part) => existingByElementId.get(part.id)?.source !== PlaceholderSource.OVERRIDDEN,
          );
          const sourceHash = aiAnswersSignature(lead.questionKeys, answerByKey);
          const feedsChange = lead.questionKeys.some((key) => changedKeys.has(key));
          const isUpToDate = (part: CanvasAiTextPlaceholder) => {
            const existing = existingByElementId.get(part.id);
            if (!existing?.textValue?.trim()) {
              return false;
            }
            return existing.aiSourceHash ? existing.aiSourceHash === sourceHash : !feedsChange;
          };
          if (writableParts.every(isUpToDate)) {
            continue;
          }
          const isUpdate = writableParts.some((part) => existingByElementId.get(part.id)?.textValue?.trim());

          const promptContext = await this.buildAiPromptContext(orderId, lead);
          if (!promptContext) {
            continue;
          }

          const texts = await this.generateWithinLimit(options.userId, isUpdate ? 'regenerate' : 'fill', () =>
            this.aiTextGeneration.generateTextParts(
              promptContext,
              parts.map((part) => part.lengthConstraint),
              parts.map((part) => part.partHint),
              lead.chainMode,
            ),
          );

          // Out of today's generations of this kind → the text keeps what it has (its old version
          // is flagged as outdated on the client, an empty one keeps its placeholder); the other
          // kind may still have room, so carry on.
          if (texts === LIMIT_REACHED) {
            this.logger.log(
              `AI ${isUpdate ? 'regeneration limit' : 'fill cap'} reached for user ${options.userId} (order ${orderId}).`,
            );
            continue;
          }
          if (!texts) {
            continue;
          }

          await this.writeAiTexts(
            journalPage.id,
            writableParts.map((part) => ({ elementId: part.id, text: texts[parts.indexOf(part)] })),
            existingByElementId,
            sourceHash,
          );
        }
      }
    } catch (err) {
      this.logger.warn(`AI text generation failed for order ${orderId}: ${err}`);
    }
  }

  private async answersSignatureOf(orderId: string, questionKeys: string[]): Promise<string> {
    const answers = await this.prisma.questionAnswer.findMany({
      where: { orderId, questionKey: { in: questionKeys } },
    });
    return aiAnswersSignature(questionKeys, new Map(answers.map((answer) => [answer.questionKey, answer.textValue])));
  }

  /** Stores generated texts as `source: AI`, fingerprinted with the answers they came from. */
  private async writeAiTexts(
    journalPageId: string,
    texts: Array<{ elementId: string; text: string | undefined }>,
    existingByElementId: Map<string, { id: string }>,
    sourceHash: string | null,
  ): Promise<void> {
    for (const { elementId, text } of texts) {
      if (!text) {
        continue;
      }
      const existing = existingByElementId.get(elementId);
      const data = {
        textValue: text,
        valueType: PlaceholderValueType.TEXT,
        source: PlaceholderSource.AI,
        aiSourceHash: sourceHash,
      };
      if (existing) {
        await this.prisma.placeholderValue.update({ where: { id: existing.id }, data });
      } else {
        await this.prisma.placeholderValue.create({ data: { journalPageId, elementId, ...data } });
      }
    }
  }

  /** Builds the assembled instruction (admin `prompt` + question/answer pairs) sent to YandexGPT
   * for one `ai-text-placeholder` element — `null` when none of its `questionKeys` have a
   * non-empty answer yet (nothing to generate from). Shared by the best-effort batch sync above
   * and the user-facing single-element `regenerateAiText` below. */
  private async buildAiPromptContext(
    orderId: string,
    element: CanvasAiTextPlaceholder,
  ): Promise<string | null> {
    const [questions, answers] = await Promise.all([
      this.prisma.question.findMany({ where: { key: { in: element.questionKeys } } }),
      this.prisma.questionAnswer.findMany({
        where: { orderId, questionKey: { in: element.questionKeys } },
      }),
    ]);
    return buildQuestionsPromptContext(
      element,
      new Map(questions.map((question) => [question.key, question])),
      new Map(answers.map((answer) => [answer.questionKey, answer.textValue ?? ''])),
    );
  }

  /** Loads everything a `contentSource: 'journal'` text is written from — every question and
   * answer of the order, every other page's texts — for the pure `buildJournalPromptContext`. */
  private async buildJournalPromptContext(
    orderId: string,
    parts: CanvasAiTextPlaceholder[],
  ): Promise<string | null> {
    const lead = parts[0];
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { magazineTypeId: true },
    });
    const [questions, answers, journalPages] = await Promise.all([
      this.prisma.question.findMany({
        where: { magazineTypeId: order.magazineTypeId, deletedAt: null },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.questionAnswer.findMany({ where: { orderId } }),
      this.prisma.journalPage.findMany({
        where: { orderId },
        orderBy: { sortOrder: 'asc' },
        include: { placeholderValues: true },
      }),
    ]);

    const journalTexts = collectJournalTexts(
      journalPages.map((page) => ({
        leaves: flattenTree(normalizeCanvasData(page.pageSnapshot).elements),
        textByElementId: new Map(page.placeholderValues.map((value) => [value.elementId, value.textValue ?? ''])),
      })),
      new Set(parts.map((part) => part.id)),
    );

    return buildJournalPromptContext(
      lead,
      questions,
      new Map(answers.map((answer) => [answer.questionKey, answer.textValue ?? ''])),
      journalTexts,
    );
  }

  /**
   * Fills every `contentSource: 'journal'` text that has no text yet — called once the
   * questionnaire is finished (and again on the review step / after a guest draft becomes an
   * order, as a cheap no-op when everything is already filled). A text with no part filled is
   * generated as a whole set; when only SOME parts are missing (a template was swapped, a part
   * was added), each missing part is written alone with the existing ones as context, so it
   * doesn't repeat them. Hand-edited parts are never touched. Best-effort, like the per-answer
   * generation: failures are logged, the order is returned either way.
   */
  async generateJournalAiTexts(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    try {
      const journalPages = await this.prisma.journalPage.findMany({
        where: { orderId },
        orderBy: { sortOrder: 'asc' },
        include: { placeholderValues: true },
      });

      pages: for (const page of journalPages) {
        const groups = groupAiTextLeaves(flattenTree(normalizeCanvasData(page.pageSnapshot).elements))
          .filter((group) => group[0].contentSource === 'journal');

        for (const parts of groups) {
          const valueByElementId = new Map(page.placeholderValues.map((value) => [value.elementId, value]));
          const missing = parts.filter((part) => !valueByElementId.get(part.id)?.textValue?.trim());
          if (missing.length === 0) {
            continue;
          }

          const promptContext = await this.buildJournalPromptContext(orderId, parts);
          if (!promptContext) {
            continue;
          }

          const lead = parts[0];
          const texts = new Map<string, string>();

          let limitReached = false;
          if (missing.length === parts.length) {
            const generated = await this.generateWithinLimit(userId, 'fill', () =>
              this.aiTextGeneration.generateTextParts(
                promptContext,
                parts.map((part) => part.lengthConstraint),
                parts.map((part) => part.partHint),
                lead.chainMode,
              ),
            );
            limitReached = generated === LIMIT_REACHED;
            if (Array.isArray(generated)) {
              generated.forEach((text, index) => texts.set(parts[index].id, text));
            }
          } else {
            for (const part of missing) {
              const context = await this.buildAiPartRewriteContext(page.id, promptContext, parts, part);
              const generated = await this.generateWithinLimit(userId, 'fill', () =>
                this.aiTextGeneration.generateText(context, part.lengthConstraint, lead.chainMode),
              );
              if (generated === LIMIT_REACHED) {
                limitReached = true;
                break;
              }
              if (generated) {
                texts.set(
                  part.id,
                  lead.chainMode === 'phrases' ? this.aiTextGeneration.finalizePhrase(generated) : generated,
                );
              }
            }
          }

          // Written from the whole journal, not from particular answers — nothing to fingerprint.
          await this.writeAiTexts(
            page.id,
            missing.map((part) => ({ elementId: part.id, text: texts.get(part.id) })),
            valueByElementId,
            null,
          );

          if (limitReached) {
            this.logger.log(`AI fill cap reached for user ${userId} — journal-wide texts of order ${orderId} left unfinished.`);
            break pages;
          }
        }
      }
    } catch (err) {
      this.logger.warn(`Journal-wide AI text generation failed for order ${orderId}: ${err}`);
    }

    return this.findOne(orderId, userId);
  }

  /** Runs one generation against `userId`'s daily counter of `kind`: one unit taken up front,
   * given back if the generation produced nothing. `LIMIT_REACHED` when there was no unit left. */
  private async generateWithinLimit<T>(
    userId: string,
    kind: AiUsageKind,
    generate: () => Promise<T | null>,
  ): Promise<T | null | typeof LIMIT_REACHED> {
    const reservation = await this.aiUsage.reserve({ userId }, kind);
    if (!reservation) {
      return LIMIT_REACHED;
    }
    const result = await generate();
    if (result === null) {
      await this.aiUsage.release(reservation);
    }
    return result;
  }

  /**
   * AI-suggested items for a LIST question, written from the order's other answers — returned, not
   * saved: the questionnaire drops them into the empty inputs for the customer to keep or edit.
   * Never more than the journal's lists have rows left for, each within the list items' character
   * limit, and never a repeat of what the customer already wrote. A deliberate action, counted like
   * a regeneration (429 at the limit).
   */
  async suggestListItems(orderId: string, userId: string, questionKey: string, requested: number) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    const [questions, answers, journalPages] = await Promise.all([
      this.prisma.question.findMany({
        where: { magazineTypeId: order.magazineTypeId, deletedAt: null },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.questionAnswer.findMany({ where: { orderId } }),
      this.prisma.journalPage.findMany({ where: { orderId }, select: { pageSnapshot: true } }),
    ]);
    const question = questions.find((candidate) => candidate.key === questionKey);
    if (!question || question.type !== QuestionType.LIST) {
      throw new BadRequestException(`Question "${questionKey}" is not a list question.`);
    }

    const pageElements = journalPages.map((page) => normalizeCanvasData(page.pageSnapshot).elements);
    const settings = pageElements.map((elements) => findListSettings(elements, questionKey)).find(Boolean) ?? null;
    if (settings?.suggestEnabled === false) {
      throw new BadRequestException('Для этого списка подсказки отключены.');
    }

    const boundTexts = pageElements
      .flatMap((elements) => flattenTree(elements))
      .filter(
        (leaf): leaf is CanvasTextPlaceholder =>
          (leaf.type === 'text-placeholder' || leaf.type === 'title-placeholder' || leaf.type === 'subtitle-placeholder') &&
          leaf.questionKey === questionKey,
      );
    const titleTexts = boundTexts.filter((text) => text.listRole === 'item');
    const detailTexts = boundTexts.filter((text) => text.listRole === 'detail');
    const capacity = pageElements.reduce((sum, elements) => sum + listAnswerSlots(elements, questionKey).rowCount, 0);

    const answerByKey = new Map(answers.map((answer) => [answer.questionKey, answer]));
    const existing = toListEntries((answerByKey.get(questionKey)?.jsonValue as { items?: unknown } | null)?.items);
    const count = Math.min(requested, capacity - existing.length);
    if (count <= 0) {
      throw new BadRequestException('В списке не осталось свободных строк.');
    }
    /** The strictest limit among those texts, capped by `fallback` (also used when none is set). */
    const limitOf = (texts: CanvasTextPlaceholder[], fallback: number): number => {
      const limits = texts.map((text) => text.maxLength).filter((limit) => limit > 0);
      return Math.min(limits.length > 0 ? Math.min(...limits) : fallback, fallback);
    };
    const titleMax = limitOf(titleTexts, DEFAULT_LIST_ITEM_MAX_LENGTH);
    const detailMax = limitOf(detailTexts, DEFAULT_LIST_DETAIL_MAX_LENGTH);
    // With descriptions in the rows, each item is written as a pair of parts: title, description.
    const withDetails = detailTexts.length > 0;

    const answerLines = questions
      .filter((candidate) => candidate.key !== questionKey && answerByKey.get(candidate.key)?.textValue?.trim())
      .map((candidate) => `${candidate.label}: ${answerByKey.get(candidate.key)!.textValue!.trim()}`);
    // The admin's prompt sits between the list's name and the facts; the job, length and format
    // are appended by generateTextParts' 'list' mode.
    const context = [
      `Список для персонального журнала: «${question.label}».`,
      settings?.suggestPrompt?.trim() || DEFAULT_LIST_SUGGEST_PROMPT,
      answerLines.length > 0 ? `Ответы пользователя в анкете:\n${answerLines.join('\n')}` : null,
      existing.length > 0 ? `Эти пункты пользователь уже написал — не повторяй их:\n${listEntriesText(existing)}` : null,
    ]
      .filter(Boolean)
      .join('\n\n');

    // The list's own limits (characters or words) when the admin set them; else the texts' maxLength.
    const titleConstraint = settings?.titleLimit?.max
      ? { unit: settings.titleLimit.unit, min: null, max: settings.titleLimit.max }
      : { unit: 'characters' as const, min: null, max: titleMax };
    const detailConstraint = settings?.detailLimit?.max
      ? { unit: settings.detailLimit.unit, min: null, max: settings.detailLimit.max }
      : { unit: 'characters' as const, min: null, max: detailMax };
    const constraints = withDetails
      ? Array.from({ length: count }, () => [titleConstraint, detailConstraint]).flat()
      : Array.from({ length: count }, () => titleConstraint);
    const hints = withDetails
      ? Array.from({ length: count }, (_, index) => [`заголовок пункта ${index + 1}`, `описание пункта ${index + 1}`]).flat()
      : [];

    const reservation = await this.aiUsage.reserveOrThrow({ userId }, 'regenerate');
    const generated =
      (await this.aiTextGeneration.generateTextParts(context, constraints, hints, withDetails ? 'list-detailed' : 'list')) ?? [];
    const existingTitles = new Set(existing.map((entry) => entry.title.trim()));
    const items = Array.from({ length: count }, (_, index) =>
      withDetails
        ? { title: generated[index * 2] ?? '', text: generated[index * 2 + 1] ?? '' }
        : { title: generated[index] ?? '', text: '' },
    )
      .map((entry) => ({ title: clampText(entry.title.trim(), titleConstraint), text: clampText(entry.text.trim(), detailConstraint) }))
      .filter((entry) => (entry.title || entry.text) && !existingTitles.has(entry.title));
    if (items.length === 0) {
      await this.aiUsage.release(reservation);
      throw new ServiceUnavailableException('Не удалось предложить пункты. Попробуйте ещё раз позже.');
    }
    return { items };
  }

  /** Prompt for rewriting one part of a chained text: loads every part's current text (generated
   * or hand-edited) and hands the assembly to `AiTextGenerationService.buildPartRewriteContext`. */
  private async buildAiPartRewriteContext(
    journalPageId: string,
    promptContext: string,
    parts: CanvasAiTextPlaceholder[],
    target: CanvasAiTextPlaceholder,
  ): Promise<string> {
    const values = await this.prisma.placeholderValue.findMany({
      where: { journalPageId, elementId: { in: parts.map((part) => part.id) } },
    });
    const textByElementId = new Map(values.map((value) => [value.elementId, value.textValue?.trim() ?? '']));

    return this.aiTextGeneration.buildPartRewriteContext(
      promptContext,
      parts.map((part) => ({
        // A full-document save (the admin editor, and journals edited before the customer editor
        // was removed) keeps the text in the snapshot itself and clears PlaceholderValues.
        text: textByElementId.get(part.id) || part.previewPlaceholderText?.trim() || '',
        hint: part.partHint ?? '',
        isTarget: part.id === target.id,
      })),
      parts[0].chainMode,
    );
  }

  /**
   * User-initiated regeneration of a single `ai-text-placeholder` element (the "Перегенерировать"
   * button in the customer editor) — unlike `generateAiTextForElements`, this is NOT best-effort:
   * it's a deliberate action, so failures (no answers yet, YandexGPT not configured/unavailable)
   * are surfaced to the caller instead of being logged and swallowed.
   */
  async regenerateAiText(
    orderId: string,
    userId: string,
    journalPageId: string,
    elementId: string,
  ): Promise<{ text: string }> {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    const journalPage = await this.prisma.journalPage.findFirst({
      where: { id: journalPageId, orderId },
    });

    if (!journalPage) {
      throw new NotFoundException('Journal page not found in this order.');
    }

    const leaves = flattenTree(normalizeCanvasData(journalPage.pageSnapshot).elements);
    const parts = findAiTextGroupOf(leaves, elementId);
    const element = parts?.find((part) => part.id === elementId);

    if (!parts || !element) {
      throw new BadRequestException(`Element "${elementId}" is not an AI-text placeholder.`);
    }

    const lead = parts[0];
    const promptContext =
      lead.contentSource === 'journal'
        ? await this.buildJournalPromptContext(orderId, parts)
        : await this.buildAiPromptContext(orderId, lead);
    if (!promptContext) {
      throw new BadRequestException('Ни на один из связанных вопросов ещё нет ответа.');
    }

    // A chain part is rewritten ALONE — the customer's other parts (possibly hand-edited) must
    // stay exactly as they are — with those parts' current text as context, so the new version
    // still continues the previous part and leads into the next one (or, for phrases, doesn't
    // repeat them). A lone phrase still needs the cover-line instruction.
    const context =
      parts.length > 1 || lead.chainMode === 'phrases'
        ? await this.buildAiPartRewriteContext(journalPageId, promptContext, parts, element)
        : promptContext;

    // A deliberate action — at the limit, the customer must learn why nothing happened (429).
    const reservation = await this.aiUsage.reserveOrThrow({ userId }, 'regenerate');
    const generated = await this.aiTextGeneration.generateText(context, element.lengthConstraint, lead.chainMode);
    if (!generated) {
      await this.aiUsage.release(reservation);
      throw new ServiceUnavailableException(
        'Не удалось сгенерировать текст. Попробуйте ещё раз позже.',
      );
    }
    const text = lead.chainMode === 'phrases' ? this.aiTextGeneration.finalizePhrase(generated) : generated;

    const existing = await this.prisma.placeholderValue.findUnique({
      where: { journalPageId_elementId: { journalPageId, elementId } },
    });
    // Written from today's answers — which also clears an "outdated" flag left by an update the
    // limit had to skip.
    const sourceHash =
      lead.contentSource === 'journal' ? null : await this.answersSignatureOf(orderId, lead.questionKeys);
    await this.writeAiTexts(
      journalPageId,
      [{ elementId, text }],
      new Map(existing ? [[elementId, existing]] : []),
      sourceHash,
    );

    return { text };
  }

  /**
   * Drops one gallery photo from the journal. The client sends only the URL: matching
   * `defaultImageUrl` values are cleared inside each page snapshot (including soft-deleted
   * spreads, so restoring one cannot bring the photo back), and PHOTO placeholder rows that
   * point at the same file are deleted. No replacement document is accepted.
   */
  async stripJournalPhoto(orderId: string, userId: string, dto: StripJournalPhotoDto) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    const url = dto.url.trim();
    if (!url) {
      throw new BadRequestException('Photo url is required.');
    }

    const pages = await this.prisma.journalPage.findMany({
      where: { orderId },
      include: { placeholderValues: true },
    });

    const writes: Prisma.PrismaPromise<unknown>[] = [];

    for (const page of pages) {
      const canvas = normalizeCanvasData(page.pageSnapshot);
      const stripped = stripPhotoUrlFromElements(canvas.elements, url);
      if (stripped.changed) {
        writes.push(
          this.prisma.journalPage.update({
            where: { id: page.id },
            data: {
              pageSnapshot: { ...canvas, elements: stripped.elements } as unknown as Prisma.InputJsonValue,
            },
          }),
        );
      }

      const placeholderIds = page.placeholderValues
        .filter((value) => value.valueType === PlaceholderValueType.PHOTO)
        .filter((value) => {
          const photoUrl = readPhotoPlaceholderUrl(value.jsonValue);
          return Boolean(photoUrl && samePhotoUrl(photoUrl, url));
        })
        .map((value) => value.id);

      if (placeholderIds.length > 0) {
        writes.push(
          this.prisma.placeholderValue.deleteMany({
            where: { id: { in: placeholderIds } },
          }),
        );
      }
    }

    if (writes.length > 0) {
      await this.prisma.$transaction(writes);
    }

    return this.findOne(orderId, userId);
  }


  async downloadLayout(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    if (!order.paidAt) {
      throw new BadRequestException('Выгрузка PDF недоступна.');
    }
    const pdf = await this.pdfExport.buildPdf(this.withResolvedAssets(order));
    // Lock questionnaire answers only after a successful render.
    const result = await this.prisma.order.updateMany({
      where: {
        id: orderId, userId, archivedAt: null, deletedAt: null,
        paidAt: { not: null },
      },
      data: { layoutExports: { increment: 1 }, pdfGeneratedAt: new Date() },
    });
    if (!result.count) throw new BadRequestException('Выгрузка PDF недоступна.');
    return pdf;
  }

  async reportLayoutIssue(orderId: string, userId: string, message: unknown, network: unknown, profile: unknown) {
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      throw new BadRequestException('Опишите проблему в пределах 2000 символов.');
    }
    if (typeof network !== 'string' || !network.trim() || network.length > 80 ||
        typeof profile !== 'string' || !profile.trim() || profile.length > 250) {
      throw new BadRequestException('Укажите название соцсети и ссылку на профиль или ник.');
    }
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    if (!order.paidAt) throw new BadRequestException('Макет недоступен.');
    const contact = { designerNetwork: network.trim(), designerProfile: profile.trim() };
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: orderId, userId, paidAt: { not: null }, archivedAt: null, deletedAt: null,
          OR: [{ layoutIssue: null }, { layoutIssueResolved: true }],
          layoutIssueAt: order.layoutIssueAt,
        },
        data: {
          layoutIssue: message.trim(), layoutIssueNetwork: contact.designerNetwork,
          layoutIssueProfile: contact.designerProfile, layoutIssueAt: new Date(), layoutIssueResolved: false,
        },
      });
      if (!result.count) throw new BadRequestException('Обращение уже на рассмотрении.');
      if (order.layoutIssue && order.layoutIssueResolved) {
        await tx.orderEvent.create({
          data: {
            orderId, type: 'NOTE_ADDED', message: order.layoutIssue,
            metadata: { layoutIssueResolved: true, submittedAt: order.layoutIssueAt?.toISOString() ?? null,
              network: order.layoutIssueNetwork, profile: order.layoutIssueProfile },
          },
        });
      }
      await tx.user.update({ where: { id: userId }, data: contact });
    });
    return this.findOne(orderId, userId);
  }

  async submit(orderId: string, userId: string, mockPayment = false) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be submitted.');
    }

    const spreadCount = countSpreadSlots(order.journalPages);
    if (spreadCount < MIN_JOURNAL_SPREADS) {
      throw new BadRequestException(
        `Journal must contain at least ${MIN_JOURNAL_SPREADS} spreads.`,
      );
    }

    const missing = this.collectMissingRequiredPlaceholders(order);

    if (missing.length > 0) {
      throw new BadRequestException({
        message: 'Required placeholders are not filled.',
        missing,
      });
    }

    if (!order.fulfillment) {
      throw new BadRequestException('Выберите макет или печать.');
    }

    if (order.fulfillment === OrderFulfillment.PRINT && !order.deliveryMethod) {
      throw new BadRequestException('Укажите способ и адрес доставки.');
    }

    if (mockPayment !== (order.fulfillment === OrderFulfillment.LAYOUT)) {
      throw new BadRequestException('Подтвердите готовность макета и оплату.');
    }
    const status = mockPayment ? OrderStatus.READY : OrderStatus.SUBMITTED;
    const submitted = await this.prisma.order.update({
      where: { id: orderId, userId, status: OrderStatus.DRAFT, fulfillment: order.fulfillment, totalPrice: order.totalPrice, deletedAt: null, archivedAt: null },
      data: {
        status,
        ...(mockPayment ? { paidAt: new Date(), completedAt: new Date() } : {}),
        submittedAt: new Date(),
      },
      include: ORDER_INCLUDE,
    });

    await this.prisma.orderEvent.create({
      data: {
        orderId,
        type: 'SUBMITTED',
        actorId: userId,
        metadata: { from: OrderStatus.DRAFT, to: status, mockPayment },
      },
    });

    this.logger.log(`Order submitted: ${orderId}`);
    await this.storageCleanup.cleanupPlacedOrder(orderId);
    return this.withResolvedAssets(submitted);
  }

  /** Adds a single spread — printing still requires the final page count to be a multiple of 4,
   * but that's no longer enforced per-action here: SpreadManagerDialog.vue allows free one-at-a-
   * time add/remove and only checks the total (via `countSpreadSlots`, must stay odd) when the
   * user closes the manager, surfacing a banner/error if it doesn't add up yet. */
  async addJournalSpread(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Количество разворотов можно менять только до оформления заказа.');
    }


    const templatePages = await this.prisma.magazinePage.findMany({
      where: { magazineTypeId: order.magazineTypeId, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });

    const configuredSpreads = await this.loadConfiguredSpreads(order.magazineTypeId);
    const spreadDefault =
      configuredSpreads?.at(-1) ??
      pickDefaultSpreadTemplate(groupTemplatesByPageType(templatePages));
    if (!spreadDefault) {
      throw new BadRequestException('No spread templates available for this magazine type.');
    }

    const backCoverIndex = order.journalPages.findIndex(
      (page) => page.slotType === PageType.BACK_COVER,
    );
    const insertSortOrder =
      backCoverIndex === -1
        ? order.journalPages.length
        : order.journalPages[backCoverIndex].sortOrder;

    const SPREADS_PER_ADD = 1;
    const newSpreadCount = countSpreadSlots(order.journalPages) + SPREADS_PER_ADD;
    const totalPrice = calculateJournalPrice(order.magazineType, newSpreadCount, order.fulfillment);

    await this.prisma.$transaction(async (tx) => {
      await tx.journalPage.updateMany({
        where: {
          orderId,
          sortOrder: { gte: insertSortOrder },
        },
        data: {
          sortOrder: { increment: SPREADS_PER_ADD },
        },
      });

      const primaryTemplate = templatePages.find(
        (page) => page.id === spreadDefault.magazinePageId,
      );
      const rightTemplate = spreadDefault.rightMagazinePageId
        ? templatePages.find((page) => page.id === spreadDefault.rightMagazinePageId)
        : null;

      const pageSnapshot = buildJournalPageSnapshot(
        PageType.SPREAD,
        spreadDefault.layoutMode,
        primaryTemplate ?? null,
        rightTemplate ?? null,
      ) as unknown as Prisma.InputJsonValue;

      await tx.journalPage.createMany({
        data: Array.from({ length: SPREADS_PER_ADD }, (_, i) => ({
          orderId,
          slotType: PageType.SPREAD,
          layoutMode: spreadDefault.layoutMode,
          magazinePageId: spreadDefault.magazinePageId,
          rightMagazinePageId: spreadDefault.rightMagazinePageId,
          sortOrder: insertSortOrder + i,
          pageSnapshot,
        })),
      });

      await tx.order.update({
        where: { id: orderId },
        data: { totalPrice },
      });
    });

    return this.findOne(orderId, userId);
  }

  async reorderJournalSpreads(
    orderId: string,
    userId: string,
    dto: ReorderJournalSpreadsDto,
  ) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    assertOrderEditable(order.status);

    const cover = order.journalPages.find((page) => page.slotType === PageType.COVER);
    const backCover = order.journalPages.find((page) => page.slotType === PageType.BACK_COVER);
    // Same treatment as cover/back-cover: never accepted in dto.spreadIds, so it can't end up
    // anywhere but right after the cover — see the TOC PageType comment in schema.prisma.
    const toc = order.journalPages.find((page) => page.slotType === PageType.TOC);
    const spreads = order.journalPages.filter((page) => page.slotType === PageType.SPREAD);

    if (!cover || !backCover) {
      throw new BadRequestException('Journal structure is invalid.');
    }

    if (dto.spreadIds.length !== spreads.length) {
      throw new BadRequestException('Spread reorder list must include all spread slots.');
    }

    const spreadIdSet = new Set(spreads.map((page) => page.id));
    for (const id of dto.spreadIds) {
      if (!spreadIdSet.has(id)) {
        throw new BadRequestException(`Journal spread "${id}" not found in this order.`);
      }
    }

    const orderedSpreads = dto.spreadIds.map((id) => spreads.find((page) => page.id === id)!);
    const nextOrder = toc
      ? [cover, toc, ...orderedSpreads, backCover]
      : [cover, ...orderedSpreads, backCover];

    await this.prisma.$transaction(
      nextOrder.map((page, index) =>
        this.prisma.journalPage.update({
          where: { id: page.id },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.findOne(orderId, userId);
  }

  /** Soft-deletes spreads (moves them to SpreadManagerDialog.vue's recycle bin, restorable via
   * `restoreJournalSpread`) — any non-empty count is accepted now, not just pairs; printing's
   * multiple-of-4 requirement is no longer enforced per-action, only when the manager is closed
   * (see `addJournalSpread`'s own updated doc comment). `MIN_JOURNAL_SPREADS` stays an absolute
   * floor regardless. */
  async removeJournalSpreads(orderId: string, userId: string, dto: RemoveJournalSpreadsDto) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Количество разворотов можно менять только до оформления заказа.');
    }


    if (dto.spreadIds.length === 0) {
      throw new BadRequestException('No spreads to remove.');
    }

    const spreads = order.journalPages.filter((page) => page.slotType === PageType.SPREAD);
    const spreadIdSet = new Set(spreads.map((page) => page.id));
    const removeIdSet = new Set(dto.spreadIds);

    for (const id of removeIdSet) {
      if (!spreadIdSet.has(id)) {
        throw new BadRequestException(`Journal spread "${id}" not found in this order.`);
      }
    }

    const remainingSpreadCount = spreads.length - removeIdSet.size;
    if (remainingSpreadCount < MIN_JOURNAL_SPREADS) {
      throw new BadRequestException(
        `A journal must keep at least ${MIN_JOURNAL_SPREADS} spreads.`,
      );
    }

    const remainingPages = order.journalPages
      .filter((page) => !removeIdSet.has(page.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const totalPrice = calculateJournalPrice(
      order.magazineType,
      remainingSpreadCount,
      order.fulfillment,
    );

    await this.prisma.$transaction([
      this.prisma.journalPage.updateMany({
        where: { id: { in: [...removeIdSet] } },
        data: { deletedAt: new Date() },
      }),
      ...remainingPages.map((page, index) =>
        this.prisma.journalPage.update({
          where: { id: page.id },
          data: { sortOrder: index },
        }),
      ),
      this.prisma.order.update({ where: { id: orderId }, data: { totalPrice } }),
    ]);

    return this.findOne(orderId, userId);
  }

  /** Re-inserts a trashed spread at the end of the journal (right before the back cover) — same
   * insertion point `addJournalSpread` uses, not its original position, since other spreads may
   * have shifted since it was removed. `pageSnapshot`/`placeholderValues` were never touched by
   * the soft-delete, so photos/answers come back exactly as they were. */
  async restoreJournalSpread(orderId: string, userId: string, spreadId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Количество разворотов можно менять только до оформления заказа.');
    }


    const trashedPage = await this.prisma.journalPage.findFirst({
      where: { id: spreadId, orderId, deletedAt: { not: null } },
    });
    if (!trashedPage) {
      throw new BadRequestException(`Trashed journal spread "${spreadId}" not found.`);
    }

    const backCoverIndex = order.journalPages.findIndex(
      (page) => page.slotType === PageType.BACK_COVER,
    );
    const insertSortOrder =
      backCoverIndex === -1 ? order.journalPages.length : order.journalPages[backCoverIndex].sortOrder;
    const newSpreadCount = countSpreadSlots(order.journalPages) + 1;
    const totalPrice = calculateJournalPrice(order.magazineType, newSpreadCount, order.fulfillment);

    await this.prisma.$transaction([
      this.prisma.journalPage.updateMany({
        where: { orderId, deletedAt: null, sortOrder: { gte: insertSortOrder } },
        data: { sortOrder: { increment: 1 } },
      }),
      this.prisma.journalPage.update({
        where: { id: spreadId },
        data: { deletedAt: null, sortOrder: insertSortOrder },
      }),
      this.prisma.order.update({ where: { id: orderId }, data: { totalPrice } }),
    ]);

    return this.findOne(orderId, userId);
  }

  /** Spreads currently in the recycle bin for this order — read directly rather than through
   * `ORDER_INCLUDE` (which excludes them by design, see its own comment). Access is gated on
   * order ownership the same way every other order method is, but unlike edits, viewing the trash
   * isn't restricted to DRAFT orders — there's no harm in letting it be inspected regardless. */
  async listTrashedJournalSpreads(orderId: string, userId: string) {
    await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);

    return this.prisma.journalPage.findMany({
      where: { orderId, deletedAt: { not: null }, slotType: PageType.SPREAD },
      include: {
        magazinePage: { select: MAGAZINE_PAGE_SUMMARY },
        rightMagazinePage: { select: MAGAZINE_PAGE_SUMMARY },
        placeholderValues: true,
      },
      orderBy: { deletedAt: 'desc' },
    });
  }

  async setJournalPageTemplate(
    orderId: string,
    journalPageId: string,
    userId: string,
    dto: SetJournalPageTemplateDto,
  ) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);
    assertOrderEditable(order.status);

    const journalPage = await this.prisma.journalPage.findFirst({
      where: { id: journalPageId, orderId },
    });

    if (!journalPage) {
      throw new NotFoundException('Journal page not found in this order.');
    }

    const primaryTemplate = await this.prisma.magazinePage.findFirst({
      where: {
        id: dto.magazinePageId,
        magazineTypeId: order.magazineTypeId,
        deletedAt: null,
      },
    });

    if (!primaryTemplate) {
      throw new NotFoundException('Template page not found.');
    }

    let layoutMode = dto.layoutMode ?? journalPage.layoutMode;
    let rightTemplate = null as Awaited<ReturnType<typeof this.prisma.magazinePage.findFirst>>;

    if (journalPage.slotType === PageType.SPREAD) {
      layoutMode = dto.layoutMode ?? layoutMode ?? JournalSpreadLayout.SPREAD;

      if (layoutMode === JournalSpreadLayout.SPREAD) {
        if (primaryTemplate.pageType !== PageType.SPREAD) {
          throw new BadRequestException('Spread layout requires a SPREAD template.');
        }
      } else {
        if (primaryTemplate.pageType !== PageType.PAGE) {
          throw new BadRequestException('Split layout requires PAGE templates.');
        }

        if (!dto.rightMagazinePageId) {
          throw new BadRequestException('Right page template is required for split layout.');
        }

        rightTemplate = await this.prisma.magazinePage.findFirst({
          where: {
            id: dto.rightMagazinePageId,
            magazineTypeId: order.magazineTypeId,
            deletedAt: null,
            pageType: PageType.PAGE,
          },
        });

        if (!rightTemplate) {
          throw new NotFoundException('Right page template not found.');
        }
      }
    } else if (journalPage.slotType === PageType.COVER) {
      if (primaryTemplate.pageType !== PageType.COVER) {
        throw new BadRequestException('Cover slot requires a COVER template.');
      }
      layoutMode = null;
    } else if (journalPage.slotType === PageType.BACK_COVER) {
      if (primaryTemplate.pageType !== PageType.BACK_COVER) {
        throw new BadRequestException('Back cover slot requires a BACK_COVER template.');
      }
      layoutMode = null;
    } else if (journalPage.slotType === PageType.TOC) {
      if (primaryTemplate.pageType !== PageType.TOC) {
        throw new BadRequestException('Table of contents slot requires a TOC template.');
      }
      layoutMode = null;
    }

    const pageSnapshot = buildJournalPageSnapshot(
      journalPage.slotType,
      layoutMode,
      primaryTemplate,
      rightTemplate,
    );

    await this.prisma.$transaction([
      this.prisma.placeholderValue.deleteMany({ where: { journalPageId } }),
      this.prisma.journalPage.update({
        where: { id: journalPageId },
        data: {
          magazinePageId: dto.magazinePageId,
          rightMagazinePageId:
            layoutMode === JournalSpreadLayout.SPLIT_PAGES
              ? (rightTemplate?.id ?? null)
              : null,
          layoutMode,
          pageSnapshot: pageSnapshot as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);

    // The new template's elements are fresh (different elementIds, possibly different
    // questionKey bindings) — re-apply every existing questionnaire answer for the order into
    // this one regenerated page, so already-answered questions repopulate immediately instead of
    // staying blank until the next unrelated answer edit.
    await this.syncAnswersToPlaceholders(orderId, { journalPageIds: [journalPageId] });
    await this.generateAiTextForElements(orderId, { userId, journalPageIds: [journalPageId] });

    return this.findOne(orderId, userId);
  }

  async cancel(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);

    if (!([OrderStatus.DRAFT, OrderStatus.SUBMITTED] as OrderStatus[]).includes(order.status)) {
      throw new BadRequestException('This order cannot be cancelled.');
    }

    const cancelled = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.CANCELLED },
      include: ORDER_INCLUDE,
    });

    return this.withResolvedAssets(cancelled);
  }

  /** Last constructor step — «Только макет» or «С печатью». Stores the exact journal price
   * for that choice and reprices a percent promo against it. A PDF layout does not keep a
   * delivery charge. */
  async setFulfillment(orderId: string, userId: string, fulfillment: OrderFulfillment) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId, ORDER_INCLUDE);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Вариант можно выбрать только у черновика.');
    }

    const quoteTotal = calculateJournalPrice(
      order.magazineType,
      countSpreadSlots(order.journalPages),
      fulfillment,
    );

    const promo = order.promoCodeId
      ? await this.prisma.promoCode.findUnique({ where: { id: order.promoCodeId } })
      : null;
    const discountAmount = promo
      ? Math.min(quoteTotal, this.discountFor(quoteTotal, promo))
      : order.discountAmount;

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        fulfillment,
        totalPrice: quoteTotal,
        discountAmount,
        ...(fulfillment === OrderFulfillment.LAYOUT ? { deliveryPrice: null } : {}),
      },
      include: ORDER_INCLUDE,
    });

    return this.withResolvedAssets(updated);
  }

  private discountFor(
    itemPrice: number,
    promo: { discountPercent: number | null; discountAmount: Prisma.Decimal | null },
  ): number {
    if (promo.discountPercent != null) {
      return Math.round((itemPrice * promo.discountPercent) / 100);
    }
    return Number(promo.discountAmount ?? 0);
  }

  /** Checkout step — stubbed CDEK: a fixed price/eta per delivery method, no real carrier API
   * call. Saves the delivery details onto the order immediately (there's no separate "confirm
   * address" step) so `submit()` can require them to be present. */
  async calculateDelivery(orderId: string, userId: string, dto: CalculateDeliveryDto) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Delivery can only be set for draft orders.');
    }

    // Real values come from the CDEK widget's onCalculate/onChoose callback (CheckoutPage.vue) —
    // fall back to a flat stub only when they're absent (widget not configured yet, or a direct
    // API call bypassing it).
    const price = dto.price ?? (dto.method === DeliveryMethod.COURIER ? 350 : 250);
    const etaDays = dto.etaDays ?? (dto.method === DeliveryMethod.COURIER ? 5 : 4);

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        deliveryMethod: dto.method,
        deliveryCity: dto.city,
        deliveryAddress: dto.address,
        deliveryPostalCode: dto.postalCode,
        recipientName: dto.recipientName,
        recipientPhone: dto.recipientPhone,
        deliveryPrice: price,
        deliveryEtaDays: etaDays,
      },
      include: ORDER_INCLUDE,
    });

    return this.withResolvedAssets(updated);
  }

  async applyPromoCode(orderId: string, userId: string, dto: ApplyPromoCodeDto) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Promo codes can only be applied to draft orders.');
    }

    const promoCode = await this.prisma.promoCode.findFirst({
      where: { code: { equals: dto.code.trim(), mode: 'insensitive' } },
    });

    if (!promoCode || !promoCode.isActive) {
      throw new BadRequestException('Промокод не найден.');
    }

    if (promoCode.expiresAt && promoCode.expiresAt < new Date()) {
      throw new BadRequestException('Промокод больше не действует.');
    }

    if (promoCode.usageLimit != null && promoCode.usageCount >= promoCode.usageLimit) {
      throw new BadRequestException('Промокод больше не действует.');
    }

    const itemPrice = Number(order.totalPrice ?? 0);
    const discountAmount = promoCode.discountPercent != null
      ? Math.round((itemPrice * promoCode.discountPercent) / 100)
      : Number(promoCode.discountAmount ?? 0);

    const previousPromoCodeId = order.promoCodeId;

    const [updated] = await this.prisma.$transaction([
      this.prisma.order.update({
        where: { id: orderId },
        data: { promoCodeId: promoCode.id, discountAmount },
        include: ORDER_INCLUDE,
      }),
      this.prisma.promoCode.update({
        where: { id: promoCode.id },
        data: { usageCount: { increment: 1 } },
      }),
      // Switching from one code to another shouldn't leave the old code's usage count inflated.
      ...(previousPromoCodeId && previousPromoCodeId !== promoCode.id
        ? [
            this.prisma.promoCode.update({
              where: { id: previousPromoCodeId },
              data: { usageCount: { decrement: 1 } },
            }),
          ]
        : []),
    ]);

    return this.withResolvedAssets(updated);
  }

  async removePromoCode(orderId: string, userId: string) {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Promo codes can only be changed on draft orders.');
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.order.update({
        where: { id: orderId },
        data: { promoCodeId: null, discountAmount: null },
        include: ORDER_INCLUDE,
      }),
      ...(order.promoCodeId
        ? [
            this.prisma.promoCode.update({
              where: { id: order.promoCodeId },
              data: { usageCount: { decrement: 1 } },
            }),
          ]
        : []),
    ]);

    return this.withResolvedAssets(updated);
  }

  /** Deletes a draft journal the user no longer wants — deliberately restricted to `DRAFT`:
   * anything past that may already be paid/in production, and has `cancel()` for that instead. */
  async remove(orderId: string, userId: string): Promise<void> {
    const order = await this.getOwnedOrderOrThrow(orderId, userId);

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft journals can be deleted.');
    }

    await this.prisma.order.update({
      where: { id: orderId },
      data: { deletedAt: new Date() },
    });
  }

  async updateDraft(_orderId: string, _userId: string, _data: unknown) {
    throw new BadRequestException('Use placeholder endpoints to update draft orders.');
  }

  async updateStatus(_orderId: string, _status: string, _actorId: string, _metadata?: unknown) {
    throw new BadRequestException('Not implemented');
  }

  private collectMissingRequiredPlaceholders(
    order: OrderWithDetails,
  ): Array<{ journalPageId: string; pageName: string; elementId: string; label: string }> {
    const missing: Array<{
      journalPageId: string;
      pageName: string;
      elementId: string;
      label: string;
    }> = [];

    for (const journalPage of order.journalPages) {
      const canvas = normalizeCanvasData(journalPage.pageSnapshot);
      const valuesByElement = new Map(
        journalPage.placeholderValues.map((value) => [value.elementId, value]),
      );

      for (const element of flattenTree(canvas.elements)) {
        if (!isFillableElement(element)) {
          continue;
        }

        const isRequired =
          element.type === 'photo-placeholder' || 'required' in element
            ? Boolean((element as { required?: boolean }).required)
            : false;

        if (!isRequired) {
          continue;
        }

        const value = valuesByElement.get(element.id);
        if (!isPlaceholderFilled(element, value)) {
          missing.push({
            journalPageId: journalPage.id,
            pageName: journalPage.magazinePage.name,
            elementId: element.id,
            label:
              element.type === 'photo-placeholder'
                ? element.label
                : (element as { label: string }).label,
          });
        }
      }
    }

    return missing;
  }

  private async loadConfiguredSpreads(magazineTypeId: string) {
    const rows = await this.prisma.magazineDefaultSpread.findMany({
      where: { magazineTypeId },
      orderBy: { sortOrder: 'asc' },
    });

    if (rows.length === 0) {
      return undefined;
    }

    return rows.map((row) => ({
      layoutMode: row.layoutMode,
      magazinePageId: row.magazinePageId,
      rightMagazinePageId: row.rightMagazinePageId,
    }));
  }

  private async getOwnedOrderOrThrow(
    orderId: string,
    userId: string,
    include: typeof ORDER_INCLUDE,
  ): Promise<OrderWithDetails>;
  private async getOwnedOrderOrThrow(
    orderId: string,
    userId: string,
    include?: undefined,
  ): Promise<Prisma.OrderGetPayload<object>>;
  private async getOwnedOrderOrThrow(
    orderId: string,
    userId: string,
    include?: typeof ORDER_INCLUDE,
  ): Promise<OrderWithDetails | Prisma.OrderGetPayload<object>> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId, deletedAt: null },
      include,
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    if (order.archivedAt) {
      throw new GoneException(
        'Срок хранения истёк. Журнал недоступен — в истории осталась только обложка.',
      );
    }

    return order as OrderWithDetails;
  }

  private backendUrl(): string {
    return (
      this.config.get<string>('app.backendUrl') ??
      `http://localhost:${process.env.PORT ?? 3000}`
    );
  }

  private withResolvedAssets<T extends Record<string, unknown>>(order: T): T {
    const base = this.backendUrl();

    const magazineType = order.magazineType as
      | { coverImage?: string | null }
      | undefined;

    const journalPages = (order.journalPages as Array<Record<string, unknown>> | undefined)?.map(
      (journalPage) => {
        const magazinePage = journalPage.magazinePage as
          | { previewImage?: string | null }
          | undefined;

        const rightMagazinePage = journalPage.rightMagazinePage as
          | { previewImage?: string | null }
          | undefined
          | null;

        const placeholderValues = (
          journalPage.placeholderValues as Array<Record<string, unknown>>
        )?.map((value) => {
          if (value.valueType !== 'PHOTO' || !value.jsonValue) {
            return value;
          }

          const json = value.jsonValue as { url?: string };
          return {
            ...value,
            jsonValue: {
              ...json,
              url: resolveAssetUrl(json.url, base),
            },
          };
        });

        return {
          ...journalPage,
          magazinePage: magazinePage
            ? {
                ...magazinePage,
                previewImage: resolveAssetUrl(magazinePage.previewImage ?? null, base),
              }
            : magazinePage,
          rightMagazinePage: rightMagazinePage
            ? {
                ...rightMagazinePage,
                previewImage: resolveAssetUrl(rightMagazinePage.previewImage ?? null, base),
              }
            : rightMagazinePage,
          placeholderValues,
        };
      },
    );

    const questionAnswers = (
      order.questionAnswers as Array<Record<string, unknown>> | undefined
    )?.map((answer) => {
      if (!answer.jsonValue) {
        return answer;
      }

      const json = answer.jsonValue as { url?: string; urls?: string[] };

      if (typeof json.url === 'string') {
        return { ...answer, jsonValue: { ...json, url: resolveAssetUrl(json.url, base) } };
      }

      if (Array.isArray(json.urls)) {
        return {
          ...answer,
          jsonValue: { ...json, urls: json.urls.map((url) => resolveAssetUrl(url, base)) },
        };
      }

      return answer;
    });

    return {
      ...order,
      magazineType: magazineType
        ? {
            ...magazineType,
            coverImage: resolveAssetUrl(magazineType.coverImage ?? null, base),
          }
        : magazineType,
      journalPages,
      ...(questionAnswers && { questionAnswers }),
    } as T;
  }
}
