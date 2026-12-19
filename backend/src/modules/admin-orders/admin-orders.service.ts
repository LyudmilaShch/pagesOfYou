import { BadRequestException, ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderEventType, OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database';
import { resolveAssetUrl } from '../../common/utils/asset-url.util';
import { normalizeCanvasData } from '../../shared/types/canvas-data.types';
import { FilesService } from '../files/files.service';
import { availableUntil } from '../storage-cleanup/retention.rules';
import type { GetOrdersQueryDto } from './dto/get-orders-query.dto';
import type { UploadOrderPhotoDto } from './dto/upload-order-photo.dto';
import type { SaveJournalPageCanvasDto } from '../orders/dto/save-journal-page-canvas.dto';
import { isAllowedOrderStatus, nextStatusTimestamps } from './order-status.rules';

const MAGAZINE_PAGE_SUMMARY = {
  id: true,
  name: true,
  description: true,
  pageType: true,
  previewImage: true,
} as const;

const LIST_INCLUDE = {
  user: { select: { id: true, phone: true, name: true } },
  magazineType: { select: { id: true, name: true, coverImage: true } },
  payments: { select: { id: true }, take: 1 },
} satisfies Prisma.OrderInclude;

const DETAIL_INCLUDE = {
  user: { select: { id: true, phone: true, name: true, email: true, designerNetwork: true, designerProfile: true } },
  magazineType: { select: { id: true, name: true, coverImage: true } },
  magazineStyle: { select: { id: true, name: true } },
  journalPages: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      magazinePage: { select: MAGAZINE_PAGE_SUMMARY },
      rightMagazinePage: { select: MAGAZINE_PAGE_SUMMARY },
      placeholderValues: true,
    },
  },
  payments: { select: { id: true }, take: 1 },
} satisfies Prisma.OrderInclude;

const JOURNAL_PAGE_INCLUDE = {
  magazinePage: { select: MAGAZINE_PAGE_SUMMARY },
  rightMagazinePage: { select: MAGAZINE_PAGE_SUMMARY },
  placeholderValues: true,
} satisfies Prisma.JournalPageInclude;

export interface PaginatedAdminOrders {
  items: Array<
    Omit<Prisma.OrderGetPayload<{ include: typeof LIST_INCLUDE }>, 'payments'> & {
      availableUntil: string | null;
    }
  >;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly filesService: FilesService,
  ) {}

  async findAll(query: GetOrdersQueryDto): Promise<PaginatedAdminOrders> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const pendingReview = query.review === 'pending';
    const where: Prisma.OrderWhereInput = {
      ...(pendingReview ? { layoutIssue: { not: null }, layoutIssueResolved: false } : {}),
      deletedAt: null,
      // Default view is placed orders, plus anything already archived (a draft that had a payment
      // can be archived too, and should not disappear from this list).
      ...(query.status
        ? { status: query.status }
        : pendingReview ? {} : { OR: [{ status: { not: OrderStatus.DRAFT } }, { archivedAt: { not: null } }] }),
      ...(query.status === OrderStatus.DRAFT ? { submittedAt: { not: null } } : {}),
      ...(query.search
        ? {
            user: {
              OR: [
                { phone: { contains: query.search, mode: 'insensitive' } },
                { name: { contains: query.search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };

    const orderBy = { [query.sortBy ?? 'createdAt']: query.sortOrder ?? 'desc' };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: LIST_INCLUDE, orderBy, skip, take: limit }),
      this.prisma.order.count({ where }),
    ]);

    return {
      items: items.map((item) => this.presentOrder(item)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Order counts for the admin dashboard's summary widget — one `groupBy` query instead of the
   * dashboard firing a separate paginated `findAll` request per status it wants a count for.
   * `total` mirrors `findAll`'s own default scope (every status except DRAFT — only orders
   * customers have actually placed), so the two numbers can never drift apart.
   */
  async getStats(): Promise<{ total: number; byStatus: Record<OrderStatus, number> }> {
    const grouped = await this.prisma.order.groupBy({
      by: ['status'],
      where: { deletedAt: null },
      _count: true,
    });

    const byStatus = Object.fromEntries(
      Object.values(OrderStatus).map((status) => [status, 0]),
    ) as Record<OrderStatus, number>;

    let total = 0;
    for (const row of grouped) {
      byStatus[row.status] = row._count;
      if (row.status !== OrderStatus.DRAFT) {
        total += row._count;
      }
    }

    return { total, byStatus };
  }

  pendingLayoutIssues() {
    return this.prisma.order.findMany({
      where: { deletedAt: null, layoutIssue: { not: null }, layoutIssueResolved: false },
      select: { id: true, magazineType: { select: { name: true } }, layoutIssueAt: true },
      orderBy: { layoutIssueAt: 'asc' },
    });
  }

  async setLayoutIssueStatus(id: string, resolved: unknown) {
    if (typeof resolved !== 'boolean') throw new BadRequestException('Некорректный статус обращения.');
    const result = await this.prisma.order.updateMany({
      where: { id, deletedAt: null, layoutIssue: { not: null } },
      data: { layoutIssueResolved: resolved },
    });
    if (!result.count) throw new NotFoundException('Обращение не найдено.');
    return this.findOne(id);
  }

  async findOne(id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, deletedAt: null },
      include: DETAIL_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException(`Order "${id}" not found.`);
    }

    return this.presentOrder(order);
  }

  /**
   * Free choice among the statuses allowed for this order's fulfillment (layout vs print).
   * `DRAFT` is allowed so the customer can edit again. A no-op when the status does not change.
   * `paidAt` is filled on the way into a paid-or-later status and then kept. `completedAt` is
   * set only for `READY` / `DELIVERED` and cleared on any other status.
   */
  async updateStatus(id: string, status: OrderStatus, actorId: string, expectedUpdatedAt: Date) {
    const order = await this.ensureOrderExists(id);
    this.assertNotArchived(order);
    const conflict = 'Заказ уже изменён. Обновите страницу и проверьте статус.';
    if (order.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new ConflictException(conflict);
    }

    if (order.status === status) {
      return this.findOne(id);
    }

    if (!isAllowedOrderStatus(order.fulfillment, status)) {
      throw new BadRequestException('Этот статус недоступен для данного типа заказа.');
    }

    const timestamps = nextStatusTimestamps(
      status,
      { paidAt: order.paidAt, completedAt: order.completedAt },
      new Date(),
    );

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: order.status, updatedAt: expectedUpdatedAt, deletedAt: null, archivedAt: null },
        data: {
          status,
          paidAt: timestamps.paidAt,
          completedAt: timestamps.completedAt,
        },
      });
      if (!count) throw new ConflictException(conflict);
      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: OrderEventType.STATUS_CHANGED,
          actorId,
          metadata: { from: order.status, to: status, actorId },
        },
      });
    });

    return this.findOne(id);
  }

  /** Full document (pageSnapshot + placeholderValues) for a single journal page — used to open a
   * placed order's spread in the same advanced per-element editor the customer used. */
  async getJournalPage(orderId: string, journalPageId: string) {
    this.assertNotArchived(await this.ensureOrderExists(orderId));

    const journalPage = await this.prisma.journalPage.findFirst({
      where: { id: journalPageId, orderId },
      include: JOURNAL_PAGE_INCLUDE,
    });

    if (!journalPage) {
      throw new NotFoundException(`Journal page "${journalPageId}" not found in this order.`);
    }

    return this.withResolvedJournalPage(journalPage);
  }

  /** Full-document save for the admin order editor. Customers have no equivalent: they cannot
   * submit a canvas. Not restricted to DRAFT orders (an admin may need to touch the design while
   * it's IN_DESIGN/DESIGN_REVIEW, after the customer has already submitted), only blocked once
   * the order is cancelled. */
  async saveJournalPageCanvas(orderId: string, journalPageId: string, dto: SaveJournalPageCanvasDto) {
    const order = await this.ensureOrderExists(orderId);
    this.assertNotArchived(order);

    if (order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Cannot edit a cancelled order.');
    }

    const journalPage = await this.prisma.journalPage.findFirst({
      where: { id: journalPageId, orderId },
    });

    if (!journalPage) {
      throw new NotFoundException(`Journal page "${journalPageId}" not found in this order.`);
    }

    const normalized = normalizeCanvasData(dto.canvasData);

    await this.prisma.$transaction([
      this.prisma.placeholderValue.deleteMany({ where: { journalPageId } }),
      this.prisma.journalPage.update({
        where: { id: journalPageId },
        data: { pageSnapshot: normalized as unknown as Prisma.InputJsonValue },
      }),
    ]);

    return this.getJournalPage(orderId, journalPageId);
  }

  /** Photo gallery for this order — same "single photo bank for the whole journal" the customer
   * builds from, so an admin reviewing/fixing a design can see and reuse exactly what they
   * uploaded. */
  async listPhotos(orderId: string) {
    this.assertNotArchived(await this.ensureOrderExists(orderId));
    return this.filesService.listForAdmin(orderId);
  }

  async uploadPhoto(orderId: string, file: Express.Multer.File | undefined, dto: UploadOrderPhotoDto) {
    this.assertNotArchived(await this.ensureOrderExists(orderId));
    return this.filesService.registerAdminUpload(orderId, file, dto);
  }

  async setPhotoFavorite(orderId: string, fileId: string, isFavorite: boolean) {
    this.assertNotArchived(await this.ensureOrderExists(orderId));
    return this.filesService.setFavoriteForAdmin(orderId, fileId, isFavorite);
  }

  async deletePhoto(orderId: string, fileId: string): Promise<void> {
    this.assertNotArchived(await this.ensureOrderExists(orderId));
    await this.filesService.deleteForAdmin(orderId, fileId);
  }

  private async ensureOrderExists(orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, deletedAt: null } });

    if (!order) {
      throw new NotFoundException(`Order "${orderId}" not found.`);
    }

    return order;
  }

  private assertNotArchived(order: { archivedAt: Date | null }): void {
    if (order.archivedAt) {
      throw new GoneException('Срок хранения истёк. Файлы журнала удалены, доступна только обложка.');
    }
  }

  private presentOrder<T extends {
    status: OrderStatus;
    deletedAt: Date | null;
    archivedAt: Date | null;
    submittedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    payments?: Array<{ id: string }>;
  }>(order: T) {
    const paymentCount = order.payments?.length ?? 0;
    const rest = { ...order };
    delete rest.payments;
    return {
      ...this.withResolvedAssets(rest),
      availableUntil:
        availableUntil({
          status: rest.status,
          deletedAt: rest.deletedAt,
          archivedAt: rest.archivedAt,
          submittedAt: rest.submittedAt,
          createdAt: rest.createdAt,
          updatedAt: rest.updatedAt,
          paymentCount,
        })?.toISOString() ?? null,
    };
  }

  private withResolvedJournalPage<T extends Record<string, unknown>>(journalPage: T): T {
    const url = this.backendUrl();

    const resolveTemplate = (template: unknown) => {
      const summary = template as { previewImage?: string | null } | null | undefined;
      return summary
        ? { ...summary, previewImage: resolveAssetUrl(summary.previewImage ?? null, url) }
        : summary;
    };

    const placeholderValues = this.resolvePlaceholderValues(
      journalPage.placeholderValues as Array<Record<string, unknown>> | undefined,
    );

    return {
      ...journalPage,
      magazinePage: resolveTemplate(journalPage.magazinePage),
      rightMagazinePage: resolveTemplate(journalPage.rightMagazinePage),
      ...(placeholderValues ? { placeholderValues } : {}),
    };
  }

  private resolvePlaceholderValues(
    values: Array<Record<string, unknown>> | undefined,
  ): Array<Record<string, unknown>> | undefined {
    const url = this.backendUrl();

    return values?.map((value) => {
      if (value.valueType !== 'PHOTO' || !value.jsonValue) {
        return value;
      }

      const json = value.jsonValue as { url?: string };
      return { ...value, jsonValue: { ...json, url: resolveAssetUrl(json.url, url) } };
    });
  }

  private backendUrl(): string {
    return (
      this.config.get<string>('app.backendUrl') ??
      `http://localhost:${process.env.PORT ?? 3000}`
    );
  }

  private withResolvedAssets<T extends Record<string, unknown>>(order: T): T {
    const url = this.backendUrl();

    const magazineType = order.magazineType as { coverImage?: string | null } | undefined;
    const resolvedMagazineType = magazineType
      ? { ...magazineType, coverImage: resolveAssetUrl(magazineType.coverImage ?? null, url) }
      : magazineType;

    const journalPages = order.journalPages as Array<Record<string, unknown>> | undefined;
    const resolvedJournalPages = journalPages?.map((page) => {
      const resolveTemplate = (template: unknown) => {
        const summary = template as { previewImage?: string | null } | null | undefined;
        return summary
          ? { ...summary, previewImage: resolveAssetUrl(summary.previewImage ?? null, url) }
          : summary;
      };

      const placeholderValues = this.resolvePlaceholderValues(
        page.placeholderValues as Array<Record<string, unknown>> | undefined,
      );

      return {
        ...page,
        magazinePage: resolveTemplate(page.magazinePage),
        rightMagazinePage: resolveTemplate(page.rightMagazinePage),
        ...(placeholderValues ? { placeholderValues } : {}),
      };
    });

    return {
      ...order,
      ...(magazineType ? { magazineType: resolvedMagazineType } : {}),
      ...(journalPages ? { journalPages: resolvedJournalPages } : {}),
    };
  }
}
