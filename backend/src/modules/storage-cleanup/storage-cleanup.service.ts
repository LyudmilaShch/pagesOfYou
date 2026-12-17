import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, PageType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database';
import { YandexStorageProvider } from '../../shared/storage/yandex-storage.provider';
import { guestGalleryCutoff } from '../files/guest-gallery-ttl.util';
import { coverPhotoIds, stripPhotoFromJson, usedPhotoIds, type PhotoIdentity } from './photo-usage.util';
import {
  CLEANUP_FILE_BATCH,
  CLEANUP_ORDER_BATCH,
  DRAFT_RETENTION_MS,
  PLACED_ORDER_RETENTION_MS,
  TRASH_RETENTION_MS,
} from './retention.constants';
import {
  isDueForArchive,
  isExpiredLiveDraft,
  isPlacedForRetention,
  trashPagesToRemove,
  type RetentionOrder,
} from './retention.rules';

export interface CleanupReport {
  guestPhotosRemoved: number;
  softDeletedFilesRemoved: number;
  userDeletedOrdersRemoved: number;
  expiredDraftsRemoved: number;
  trashPagesRemoved: number;
  unusedPhotosRemoved: number;
  ordersArchived: number;
  errors: Array<{ scope: string; id: string; message: string }>;
}

const ORDER_CLEANUP_INCLUDE = {
  payments: { select: { id: true }, take: 1 },
  journalPages: {
    include: {
      placeholderValues: { select: { id: true, jsonValue: true, valueType: true } },
    },
  },
  questionAnswers: { select: { id: true, jsonValue: true } },
  photos: true,
} satisfies Prisma.OrderInclude;

type CleanupOrder = Prisma.OrderGetPayload<{ include: typeof ORDER_CLEANUP_INCLUDE }>;
type CleanupAction = 'expired' | 'deleted' | 'archive' | 'unused';
type StoredPhoto = CleanupOrder['photos'][number];

function deletedOrders(): Prisma.OrderWhereInput {
  return { deletedAt: { not: null }, status: OrderStatus.DRAFT, payments: { none: {} } };
}

function expiredOrders(now: Date): Prisma.OrderWhereInput {
  return {
    status: OrderStatus.DRAFT,
    deletedAt: null,
    archivedAt: null,
    updatedAt: { lt: new Date(now.getTime() - DRAFT_RETENTION_MS) },
    payments: { none: {} },
  };
}

function unusedOrders(now: Date): Prisma.OrderWhereInput {
  const trashCutoff = new Date(now.getTime() - TRASH_RETENTION_MS);
  return {
    deletedAt: null,
    archivedAt: null,
    OR: [
      { status: { not: OrderStatus.DRAFT } },
      { payments: { some: {} } },
      {
        status: OrderStatus.DRAFT,
        payments: { none: {} },
        journalPages: {
          some: { deletedAt: { not: null, lt: trashCutoff }, slotType: { not: PageType.COVER } },
        },
      },
    ],
  };
}

function archiveOrders(now: Date): Prisma.OrderWhereInput {
  const cutoff = new Date(now.getTime() - PLACED_ORDER_RETENTION_MS);
  const olderThan: Prisma.OrderWhereInput = {
    OR: [{ submittedAt: { lt: cutoff } }, { submittedAt: null, createdAt: { lt: cutoff } }],
  };
  return {
    deletedAt: null,
    archivedAt: null,
    AND: [
      olderThan,
      {
        OR: [{ status: { not: OrderStatus.DRAFT } }, { payments: { some: {} } }],
      },
    ],
  };
}

function expiredGuests(now: Date): Prisma.UploadedFileWhereInput {
  const cutoff = guestGalleryCutoff(now);
  return {
    guestId: { not: null },
    orderId: null,
    deletedAt: null,
    OR: [{ guestTouchedAt: { lt: cutoff } }, { guestTouchedAt: null, createdAt: { lt: cutoff } }],
  };
}

@Injectable()
export class StorageCleanupService {
  private readonly logger = new Logger(StorageCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: YandexStorageProvider,
  ) {}

  emptyReport(): CleanupReport {
    return {
      guestPhotosRemoved: 0,
      softDeletedFilesRemoved: 0,
      userDeletedOrdersRemoved: 0,
      expiredDraftsRemoved: 0,
      trashPagesRemoved: 0,
      unusedPhotosRemoved: 0,
      ordersArchived: 0,
      errors: [],
    };
  }

  // Read-only path. A draft is destroyed before trash cleanup, while an old placed
  // order loses unused files before archiving. Count each uploaded file only once.
  async preview(now = new Date()) {
    const planned = {
      guestPhotos: await this.prisma.uploadedFile.count({ where: expiredGuests(now) }),
      softDeletedFiles: await this.prisma.uploadedFile.count({ where: { deletedAt: { not: null } } }),
      pendingStorageDeletes: await this.prisma.pendingStorageDelete.count(),
      userDeletedOrders: 0,
      expiredDrafts: 0,
      photosInDeletedOrders: 0,
      trashPages: 0,
      unusedPhotos: 0,
      ordersToArchive: 0,
      additionalArchivePhotos: 0,
      pdfFiles: 0,
    };
    const where = { OR: [deletedOrders(), expiredOrders(now), unusedOrders(now), archiveOrders(now)] };
    let after: string | undefined;
    for (;;) {
      const orders: CleanupOrder[] = await this.prisma.order.findMany({
        where: after ? { ...where, id: { gt: after } } : where,
        include: ORDER_CLEANUP_INCLUDE,
        orderBy: { id: 'asc' },
        take: CLEANUP_ORDER_BATCH,
      });
      for (const order of orders) {
        const retention = this.retentionOf(order);
        const active = order.photos.filter((photo) => !photo.deletedAt);
        if (order.deletedAt || isExpiredLiveDraft(retention, now)) {
          if (order.deletedAt) planned.userDeletedOrders++;
          else planned.expiredDrafts++;
          planned.photosInDeletedOrders += active.length;
        } else {
          const { victims, trashIds } = await this.planUnused(this.prisma, order, now);
          planned.trashPages += trashIds.length;
          planned.unusedPhotos += victims.length;
          if (!isDueForArchive(retention, now)) continue;
          planned.ordersToArchive++;
          const kept = coverPhotoIds(order.journalPages, active);
          for (const file of victims) kept.add(file.id);
          planned.additionalArchivePhotos += active.filter((file) => !kept.has(file.id)).length;
        }
        if (this.storage.objectKeyFromUrl(order.pdfUrl)) planned.pdfFiles++;
      }
      if (orders.length < CLEANUP_ORDER_BATCH) break;
      after = orders[orders.length - 1].id;
    }
    const totalFiles =
      planned.guestPhotos +
      planned.softDeletedFiles +
      planned.photosInDeletedOrders +
      planned.unusedPhotos +
      planned.additionalArchivePhotos;
    return { dryRun: true, asOf: now.toISOString(), totalUploadedFiles: totalFiles, planned };
  }

  async run(now = new Date()): Promise<CleanupReport> {
    const report = this.emptyReport();
    await this.drainQueue(report);
    await this.purgeSoftDeletedFiles(now, report);
    await this.purgeExpiredGuestPhotos(now, report);
    await this.purgeUserDeletedOrders(now, report);
    await this.purgeExpiredDrafts(now, report);
    await this.cleanupTrashAndUnused(now, report);
    await this.archiveDueOrders(now, report);
    return report;
  }

  /** Called right after submit so the recycle bin does not wait for the nightly pass. */
  async cleanupPlacedOrder(orderId: string, now = new Date()): Promise<void> {
    try {
      const report = this.emptyReport();
      await this.processOrder(orderId, { deletedAt: null, archivedAt: null }, 'unused', now, report);
      if (report.errors.length > 0) {
        this.logger.warn(`Cleanup of order ${orderId} left ${report.errors.length} error(s) for the next pass`);
      }
    } catch (error) {
      this.logger.warn(`Cleanup of order ${orderId} failed: ${errorMessage(error)}`);
    }
  }

  /**
   * User or admin removed the photo from the gallery. Clear every journal reference, then delete
   * the object. If storage fails, the row stays with `deletedAt` and the nightly pass retries it.
   */
  async forgetUploadedFile(file: StoredPhoto): Promise<'removed' | 'deferred'> {
    if (file.orderId) {
      await this.stripReferences(file);
    }
    await this.prisma.fieldValueFile.deleteMany({ where: { uploadedFileId: file.id } });
    if (!file.deletedAt) {
      await this.prisma.uploadedFile.update({
        where: { id: file.id },
        data: { deletedAt: new Date() },
      });
    }
    try {
      await this.deleteObjects(file);
      await this.deleteUploadedRow(file.id);
      return 'removed';
    } catch (error) {
      this.logger.warn(`Storage delete deferred for file ${file.id}: ${errorMessage(error)}`);
      return 'deferred';
    }
  }

  async purgeSoftDeletedFiles(_now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkFiles({ deletedAt: { not: null } }, report, async (file) => {
      const result = await this.forgetUploadedFile(file);
      if (result === 'removed') {
        report.softDeletedFilesRemoved += 1;
        return;
      }
      report.errors.push({ scope: 'soft-deleted-file', id: file.id, message: 'storage delete failed' });
    });
    return report;
  }

  async purgeExpiredGuestPhotos(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    const expired = expiredGuests(now);
    await this.walkFiles(expired, report, async (file) => {
      // Claim and touch also require deletedAt = null, so only one writer wins.
      const deletedAt = new Date();
      const claim = await this.prisma.uploadedFile.updateMany({
        where: { ...expired, id: file.id },
        data: { deletedAt },
      });
      if (!claim.count) return;
      const result = await this.forgetUploadedFile({ ...file, deletedAt });
      if (result === 'removed') {
        report.guestPhotosRemoved += 1;
        return;
      }
      report.errors.push({ scope: 'guest-photo', id: file.id, message: 'storage delete failed' });
    });
    return report;
  }

  async purgeUserDeletedOrders(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkOrders(deletedOrders(), 'deleted', now, report);
    return report;
  }

  async purgeExpiredDrafts(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkOrders(expiredOrders(now), 'expired', now, report);
    return report;
  }

  async cleanupTrashAndUnused(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkOrders(unusedOrders(now), 'unused', now, report);
    return report;
  }

  async archiveDueOrders(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkOrders(archiveOrders(now), 'archive', now, report);
    return report;
  }

  private async planUnused(tx: Prisma.TransactionClient, order: CleanupOrder, now: Date) {
    const retention = this.retentionOf(order);
    const placed = isPlacedForRetention(retention);
    const trash = trashPagesToRemove(order.journalPages, placed, now);
    const trashIds = new Set(trash.map((page) => page.id));
    const keptPages = order.journalPages.filter((page) => !trashIds.has(page.id));
    const activePhotos = order.photos.filter((photo) => !photo.deletedAt);
    const fieldFileIds = await this.fieldFileIds(
      tx,
      activePhotos.map((photo) => photo.id),
    );
    const used = usedPhotoIds({
      pages: keptPages,
      answers: order.questionAnswers,
      photos: activePhotos,
      fieldFileIds,
    });
    const trashUsed = usedPhotoIds({ pages: trash, answers: [], photos: activePhotos });
    const victims = activePhotos.filter((photo) => {
      if (placed) {
        return !used.has(photo.id);
      }
      return trashUsed.has(photo.id) && !used.has(photo.id);
    });

    return { victims, trashIds: [...trashIds] };
  }

  // The parent lock also blocks new payment/file foreign keys. Read eligibility again
  // after acquiring it, in a fresh READ COMMITTED statement. No S3 calls under lock.
  private async processOrder(
    id: string,
    where: Prisma.OrderWhereInput,
    action: CleanupAction,
    now: Date,
    report: CleanupReport,
  ): Promise<void> {
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
        const order = await tx.order.findFirst({ where: { ...where, id }, include: ORDER_CLEANUP_INCLUDE });
        if (!order) return null;

        let victims = order.photos;
        let trashCount = 0;
        if (action === 'unused') {
          const plan = await this.planUnused(tx, order, now);
          victims = plan.victims;
          trashCount = plan.trashIds.length;
          if (trashCount) {
            await tx.journalPage.deleteMany({ where: { id: { in: plan.trashIds } } });
          }
        } else if (action === 'archive') {
          const covers = coverPhotoIds(order.journalPages, order.photos);
          victims = order.photos.filter((file) => !covers.has(file.id));
        }

        const keys = new Set<string>();
        for (const file of victims) {
          keys.add(file.storageKey);
          if (file.previewKey) keys.add(file.previewKey);
        }
        if (action !== 'unused') {
          const pdf = this.storage.objectKeyFromUrl(order.pdfUrl);
          if (pdf) keys.add(pdf);
        }
        if (keys.size) {
          await tx.pendingStorageDelete.createMany({
            data: Array.from(keys, (key) => ({ key })),
            skipDuplicates: true,
          });
        }
        if (victims.length) {
          const ids = victims.map((file) => file.id);
          await tx.fieldValueFile.deleteMany({ where: { uploadedFileId: { in: ids } } });
          await tx.uploadedFile.deleteMany({ where: { orderId: id, id: { in: ids } } });
        }
        if (action !== 'unused') {
          const byOrder = { where: { orderId: id } };
          await tx.phoneUploadSession.deleteMany(byOrder);
          await tx.orderSpread.deleteMany(byOrder);
          if (action === 'archive') {
            await tx.journalPage.deleteMany({ where: { orderId: id, slotType: { not: PageType.COVER } } });
            await tx.questionAnswer.deleteMany(byOrder);
            await tx.order.update({
              where: { id },
              data: { archivedAt: now, pdfUrl: null, pdfGeneratedAt: null, pdfJobId: null },
            });
          } else {
            await tx.orderEvent.deleteMany(byOrder);
            await tx.order.delete({ where: { id } });
          }
        }
        return { keys, trashCount, photoCount: victims.length };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    if (!result) return;
    if (action === 'archive') report.ordersArchived++;
    if (action === 'deleted') report.userDeletedOrdersRemoved++;
    if (action === 'expired') report.expiredDraftsRemoved++;
    if (action === 'unused') {
      report.trashPagesRemoved += result.trashCount;
      report.unusedPhotosRemoved += result.photoCount;
    }
    for (const key of result.keys) await this.finishDelete(key, report);
  }

  private async finishDelete(key: string, report: CleanupReport): Promise<void> {
    try {
      await this.deleteKey(key);
      await this.prisma.pendingStorageDelete.deleteMany({ where: { key } });
    } catch (error) {
      report.errors.push({ scope: 'pending-storage-delete', id: key, message: errorMessage(error) });
    }
  }

  private async drainQueue(report: CleanupReport): Promise<void> {
    let after: string | undefined;
    for (;;) {
      const rows: { key: string }[] = await this.prisma.pendingStorageDelete.findMany({
        where: after ? { key: { gt: after } } : {},
        orderBy: { key: 'asc' },
        take: CLEANUP_FILE_BATCH,
      });
      for (const row of rows) await this.finishDelete(row.key, report);
      if (rows.length < CLEANUP_FILE_BATCH) return;
      after = rows[rows.length - 1].key;
    }
  }

  private async stripReferences(file: StoredPhoto): Promise<void> {
    const photo = asPhoto(file);
    const [pages, answers] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { orderId: file.orderId ?? undefined },
        include: { placeholderValues: true },
      }),
      this.prisma.questionAnswer.findMany({ where: { orderId: file.orderId ?? undefined } }),
    ]);

    for (const page of pages) {
      const snapshot = stripPhotoFromJson(page.pageSnapshot, photo);
      if (snapshot.changed) {
        await this.prisma.journalPage.update({
          where: { id: page.id },
          data: { pageSnapshot: snapshot.value as Prisma.InputJsonValue },
        });
      }
      for (const value of page.placeholderValues) {
        const next = stripPhotoFromJson(value.jsonValue, photo);
        if (next.changed) {
          await this.prisma.placeholderValue.update({
            where: { id: value.id },
            data: { jsonValue: (next.value ?? Prisma.JsonNull) as Prisma.InputJsonValue },
          });
        }
      }
    }

    for (const answer of answers) {
      const next = stripPhotoFromJson(answer.jsonValue, photo);
      if (next.changed) {
        await this.prisma.questionAnswer.update({
          where: { id: answer.id },
          data: { jsonValue: (next.value ?? Prisma.JsonNull) as Prisma.InputJsonValue },
        });
      }
    }
  }

  private async fieldFileIds(tx: Prisma.TransactionClient, photoIds: string[]): Promise<string[]> {
    if (photoIds.length === 0) {
      return [];
    }
    const links = await tx.fieldValueFile.findMany({
      where: { uploadedFileId: { in: photoIds } },
      select: { uploadedFileId: true },
    });
    return links.map((link) => link.uploadedFileId);
  }

  private async deleteObjects(file: { storageKey: string; previewKey: string | null }): Promise<void> {
    await this.deleteKey(file.storageKey);
    if (file.previewKey && file.previewKey !== file.storageKey) {
      await this.deleteKey(file.previewKey);
    }
  }

  private async deleteKey(key: string): Promise<void> {
    try {
      await this.storage.deleteFile(key);
    } catch (error) {
      if (isMissingObject(error)) {
        return;
      }
      throw error;
    }
  }

  private async deleteUploadedRow(id: string): Promise<void> {
    try {
      await this.prisma.uploadedFile.delete({ where: { id } });
    } catch (error) {
      if (!isPrismaNotFound(error)) {
        throw error;
      }
    }
  }

  private retentionOf(order: CleanupOrder): RetentionOrder {
    return {
      status: order.status,
      deletedAt: order.deletedAt,
      archivedAt: order.archivedAt,
      submittedAt: order.submittedAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      paymentCount: order.payments.length,
    };
  }

  private async walkFiles(
    where: Prisma.UploadedFileWhereInput,
    report: CleanupReport,
    handle: (file: StoredPhoto) => Promise<void>,
  ): Promise<void> {
    let cursor: string | undefined;
    for (;;) {
      const files = await this.prisma.uploadedFile.findMany({
        where: cursor ? { ...where, id: { gt: cursor } } : where,
        orderBy: { id: 'asc' },
        take: CLEANUP_FILE_BATCH,
      });
      if (files.length === 0) {
        return;
      }
      for (const file of files) {
        try {
          await handle(file);
        } catch (error) {
          report.errors.push({ scope: 'file', id: file.id, message: errorMessage(error) });
        }
      }
      cursor = files[files.length - 1]?.id;
      if (files.length < CLEANUP_FILE_BATCH) {
        return;
      }
    }
  }

  private async walkOrders(
    where: Prisma.OrderWhereInput,
    action: CleanupAction,
    now: Date,
    report: CleanupReport,
  ): Promise<void> {
    let after: string | undefined;
    for (;;) {
      const orders: { id: string }[] = await this.prisma.order.findMany({
        where: after ? { ...where, id: { gt: after } } : where,
        select: { id: true },
        orderBy: { id: 'asc' },
        take: CLEANUP_ORDER_BATCH,
      });
      for (const { id } of orders) {
        try {
          await this.processOrder(id, where, action, now, report);
        } catch (error) {
          report.errors.push({ scope: action, id, message: errorMessage(error) });
        }
      }
      if (orders.length < CLEANUP_ORDER_BATCH) return;
      after = orders[orders.length - 1].id;
    }
  }
}

function asPhoto(file: StoredPhoto): PhotoIdentity {
  return {
    id: file.id,
    storageKey: file.storageKey,
    previewKey: file.previewKey,
    url: file.url,
    previewUrl: file.previewUrl,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function isMissingObject(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('name' in error)) {
    return false;
  }
  const name = String((error as { name: unknown }).name);
  return name === 'NoSuchKey' || name === 'NotFound';
}

function isPrismaNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 'P2025'
  );
}
