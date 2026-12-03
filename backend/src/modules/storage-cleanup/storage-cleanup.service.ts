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
  MAX_CLEANUP_BATCHES,
  PLACED_ORDER_RETENTION_MS,
  TRASH_RETENTION_MS,
} from './retention.constants';
import { isPlacedForRetention, trashPagesToRemove, type RetentionOrder } from './retention.rules';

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
type StoredPhoto = CleanupOrder['photos'][number];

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

  /**
   * One idempotent pass. A single S3 failure is recorded and the row is left for the next pass;
   * the rest of the batch still runs.
   */
  async run(now = new Date()): Promise<CleanupReport> {
    const report = this.emptyReport();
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
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, deletedAt: null, archivedAt: null },
        include: ORDER_CLEANUP_INCLUDE,
      });
      if (!order) {
        return;
      }
      const report = this.emptyReport();
      await this.cleanupOne(order, now, report);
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
    const cutoff = guestGalleryCutoff(now);
    await this.walkFiles(
      {
        guestId: { not: null },
        orderId: null,
        deletedAt: null,
        OR: [{ guestTouchedAt: { lt: cutoff } }, { guestTouchedAt: null, createdAt: { lt: cutoff } }],
      },
      report,
      async (file) => {
        const result = await this.forgetUploadedFile(file);
        if (result === 'removed') {
          report.guestPhotosRemoved += 1;
          return;
        }
        report.errors.push({ scope: 'guest-photo', id: file.id, message: 'storage delete failed' });
      },
    );
    return report;
  }

  async purgeUserDeletedOrders(_now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    await this.walkOrdersWithPhotos({ deletedAt: { not: null } }, async (order) => {
      const ok = await this.destroyOrder(order.id, order.photos, report, 'user-deleted-order');
      if (ok) {
        report.userDeletedOrdersRemoved += 1;
      }
    });
    return report;
  }

  async purgeExpiredDrafts(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    const cutoff = new Date(now.getTime() - DRAFT_RETENTION_MS);
    await this.walkOrdersWithPhotos(
      {
        status: OrderStatus.DRAFT,
        deletedAt: null,
        archivedAt: null,
        updatedAt: { lt: cutoff },
        payments: { none: {} },
      },
      async (order) => {
        const ok = await this.destroyOrder(order.id, order.photos, report, 'expired-draft');
        if (ok) {
          report.expiredDraftsRemoved += 1;
        }
      },
    );
    return report;
  }

  async cleanupTrashAndUnused(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    const trashCutoff = new Date(now.getTime() - TRASH_RETENTION_MS);
    await this.walkOrders(
      {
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
      },
      report,
      async (order) => {
        await this.cleanupOne(order, now, report);
        return true;
      },
    );
    return report;
  }

  async archiveDueOrders(now = new Date(), report = this.emptyReport()): Promise<CleanupReport> {
    const cutoff = new Date(now.getTime() - PLACED_ORDER_RETENTION_MS);
    const olderThan: Prisma.OrderWhereInput = {
      OR: [{ submittedAt: { lt: cutoff } }, { submittedAt: null, createdAt: { lt: cutoff } }],
    };
    await this.walkOrders(
      {
        deletedAt: null,
        archivedAt: null,
        AND: [
          olderThan,
          {
            OR: [{ status: { not: OrderStatus.DRAFT } }, { payments: { some: {} } }],
          },
        ],
      },
      report,
      async (order) => this.archiveOne(order, now, report),
    );
    return report;
  }

  private async cleanupOne(order: CleanupOrder, now: Date, report: CleanupReport): Promise<void> {
    const retention = this.retentionOf(order);
    const placed = isPlacedForRetention(retention);
    const trash = trashPagesToRemove(order.journalPages, placed, now);
    const trashIds = new Set(trash.map((page) => page.id));
    const keptPages = order.journalPages.filter((page) => !trashIds.has(page.id));
    const activePhotos = order.photos.filter((photo) => !photo.deletedAt);
    const fieldFileIds = await this.fieldFileIds(activePhotos.map((photo) => photo.id));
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

    let photosFailed = false;
    for (const photo of victims) {
      try {
        const result = await this.forgetUploadedFile(photo);
        if (result === 'removed') {
          report.unusedPhotosRemoved += 1;
        } else {
          photosFailed = true;
          report.errors.push({ scope: 'unused-photo', id: photo.id, message: 'storage delete failed' });
        }
      } catch (error) {
        photosFailed = true;
        report.errors.push({ scope: 'unused-photo', id: photo.id, message: errorMessage(error) });
      }
    }

    // A draft keeps the trashed page when its photo could not be deleted, so the next pass still
    // sees that reference. A placed order drops the bin anyway: leftover files are unused and retried.
    if (trash.length > 0 && (placed || !photosFailed)) {
      await this.prisma.journalPage.deleteMany({ where: { id: { in: trash.map((page) => page.id) } } });
      report.trashPagesRemoved += trash.length;
    }
  }

  private async archiveOne(order: CleanupOrder, now: Date, report: CleanupReport): Promise<boolean> {
    const coverIds = coverPhotoIds(order.journalPages, order.photos);
    const removable = order.photos.filter((photo) => !coverIds.has(photo.id));

    // Objects first. Pages stay until every non-cover file is actually gone, so a storage
    // failure leaves the journal intact for the next pass.
    for (const photo of removable) {
      try {
        await this.deleteObjects(photo);
      } catch (error) {
        report.errors.push({ scope: 'archive-file', id: photo.id, message: errorMessage(error) });
        return false;
      }
    }

    try {
      await this.deletePdfArtifact(order.pdfUrl);
    } catch (error) {
      report.errors.push({ scope: 'archive-pdf', id: order.id, message: errorMessage(error) });
      return false;
    }

    for (const photo of removable) {
      await this.prisma.fieldValueFile.deleteMany({ where: { uploadedFileId: photo.id } });
      await this.deleteUploadedRow(photo.id);
    }
    await this.prisma.journalPage.deleteMany({
      where: { orderId: order.id, slotType: { not: PageType.COVER } },
    });
    await this.prisma.questionAnswer.deleteMany({ where: { orderId: order.id } });
    await this.prisma.orderSpread.deleteMany({ where: { orderId: order.id } });
    await this.prisma.phoneUploadSession.deleteMany({ where: { orderId: order.id } });

    await this.prisma.order.update({
      where: { id: order.id },
      data: { archivedAt: now, pdfUrl: null, pdfGeneratedAt: null, pdfJobId: null },
    });
    report.ordersArchived += 1;
    return true;
  }

  private async destroyOrder(
    orderId: string,
    photos: StoredPhoto[],
    report: CleanupReport,
    scope: string,
  ): Promise<boolean> {
    for (const photo of photos) {
      try {
        await this.deleteObjects(photo);
      } catch (error) {
        report.errors.push({ scope, id: photo.id, message: errorMessage(error) });
        return false;
      }
    }

    try {
      await this.prisma.$transaction([
        this.prisma.phoneUploadSession.deleteMany({ where: { orderId } }),
        this.prisma.orderEvent.deleteMany({ where: { orderId } }),
        this.prisma.payment.deleteMany({ where: { orderId } }),
        this.prisma.orderSpread.deleteMany({ where: { orderId } }),
        this.prisma.fieldValueFile.deleteMany({ where: { uploadedFile: { orderId } } }),
        this.prisma.uploadedFile.deleteMany({ where: { orderId } }),
        this.prisma.order.delete({ where: { id: orderId } }),
      ]);
      return true;
    } catch (error) {
      report.errors.push({ scope, id: orderId, message: errorMessage(error) });
      return false;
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

  private async fieldFileIds(photoIds: string[]): Promise<string[]> {
    if (photoIds.length === 0) {
      return [];
    }
    const links = await this.prisma.fieldValueFile.findMany({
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

  private async deletePdfArtifact(pdfUrl: string | null): Promise<void> {
    const key = this.storage.objectKeyFromUrl(pdfUrl);
    if (key) {
      await this.deleteKey(key);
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
    for (let batch = 0; batch < MAX_CLEANUP_BATCHES; batch += 1) {
      const files = await this.prisma.uploadedFile.findMany({
        where,
        orderBy: { id: 'asc' },
        take: CLEANUP_FILE_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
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
    this.logger.warn('File walk stopped at the batch cap; the next run continues from the start');
  }

  private async walkOrdersWithPhotos(
    where: Prisma.OrderWhereInput,
    handle: (order: { id: string; photos: StoredPhoto[] }) => Promise<void>,
  ): Promise<void> {
    let cursor: string | undefined;
    for (let batch = 0; batch < MAX_CLEANUP_BATCHES; batch += 1) {
      const orders = await this.prisma.order.findMany({
        where,
        include: { photos: true },
        orderBy: { id: 'asc' },
        take: CLEANUP_ORDER_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (orders.length === 0) {
        return;
      }
      for (const order of orders) {
        await handle(order);
      }
      cursor = orders[orders.length - 1]?.id;
      if (orders.length < CLEANUP_ORDER_BATCH) {
        return;
      }
    }
    this.logger.warn('Order destroy walk stopped at the batch cap; the next run continues from the start');
  }

  /** Walks a filtered set once per run (cursor), so a no-op order does not block the ones after it. */
  private async walkOrders(
    where: Prisma.OrderWhereInput,
    report: CleanupReport,
    handle: (order: CleanupOrder) => Promise<boolean>,
  ): Promise<void> {
    let cursor: string | undefined;
    for (let batch = 0; batch < MAX_CLEANUP_BATCHES; batch += 1) {
      const orders = await this.prisma.order.findMany({
        where,
        include: ORDER_CLEANUP_INCLUDE,
        orderBy: { id: 'asc' },
        take: CLEANUP_ORDER_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (orders.length === 0) {
        return;
      }
      for (const order of orders) {
        try {
          await handle(order);
        } catch (error) {
          report.errors.push({ scope: 'order', id: order.id, message: errorMessage(error) });
        }
      }
      cursor = orders[orders.length - 1]?.id;
      if (orders.length < CLEANUP_ORDER_BATCH) {
        return;
      }
    }
    this.logger.warn('Order walk stopped at the batch cap; the next run continues from the start');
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
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 'P2025';
}
