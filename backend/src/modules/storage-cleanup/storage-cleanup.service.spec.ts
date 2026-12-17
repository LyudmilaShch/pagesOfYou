import { StorageCleanupService } from './storage-cleanup.service';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function photo(id: string, key: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    storageKey: key,
    previewKey: null as string | null,
    url: `https://storage.yandexcloud.net/bucket/${key}`,
    previewUrl: null as string | null,
    deletedAt: null as Date | null,
    orderId: 'order-1',
    guestId: null as string | null,
    ...overrides,
  };
}

function createPrisma() {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    pendingStorageDelete: {
      count: jest.fn().mockResolvedValue(0),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    uploadedFile: {
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    order: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    journalPage: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    placeholderValue: { update: jest.fn().mockResolvedValue({}) },
    questionAnswer: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    fieldValueFile: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    phoneUploadSession: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    orderEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    payment: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    orderSpread: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
  return prisma;
}

function createService(
  prisma: ReturnType<typeof createPrisma>,
  storage: { deleteFile: jest.Mock; objectKeyFromUrl: jest.Mock },
) {
  return new StorageCleanupService(prisma as never, storage as never);
}

describe('StorageCleanupService', () => {
  it('previews all stages without writes, locks, queue draining or duplicate photo counts', async () => {
    const prisma = createPrisma();
    prisma.uploadedFile.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    prisma.pendingStorageDelete.count.mockResolvedValue(3);
    const old = new Date(NOW.getTime() - 400 * DAY);
    const cover = photo('cover', 'cover.jpg');
    const inner = photo('inner', 'inner.jpg');
    const page = (id: string, file: typeof cover, deletedAt: Date | null = null) => ({
      id,
      slotType: id === 'cover' ? 'COVER' : 'SPREAD',
      deletedAt,
      placeholderValues: [],
      pageSnapshot: { url: file.url },
    });
    const draft = {
      status: 'DRAFT',
      updatedAt: old,
      createdAt: old,
      deletedAt: null,
      archivedAt: null,
      payments: [],
      questionAnswers: [],
      journalPages: [],
      photos: [],
      pdfUrl: null,
    };
    prisma.order.findMany.mockResolvedValueOnce([
      { ...draft, id: 'deleted', deletedAt: old, photos: [photo('a', 'a.jpg')] },
      { ...draft, id: 'expired', photos: [photo('b', 'b.jpg'), photo('c', 'c.jpg', { deletedAt: old })] },
      {
        ...draft,
        id: 'archive',
        status: 'PAID',
        submittedAt: old,
        pdfUrl: 'order.pdf',
        photos: [cover, inner, photo('unused', 'unused.jpg')],
        journalPages: [page('cover', cover), page('inside', inner), page('trash', inner, old)],
      },
    ]);
    const storage = { deleteFile: jest.fn(), objectKeyFromUrl: jest.fn((url) => url) };
    const result = await createService(prisma, storage).preview(NOW);
    expect(result).toEqual({
      dryRun: true,
      asOf: NOW.toISOString(),
      totalUploadedFiles: 7,
      planned: {
        guestPhotos: 2,
        softDeletedFiles: 1,
        pendingStorageDeletes: 3,
        userDeletedOrders: 1,
        expiredDrafts: 1,
        photosInDeletedOrders: 2,
        trashPages: 1,
        unusedPhotos: 1,
        ordersToArchive: 1,
        additionalArchivePhotos: 1,
        pdfFiles: 1,
      },
    });
    expect(storage.deleteFile).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    for (const delegate of Object.values(prisma)) {
      for (const [name, fn] of Object.entries(delegate)) {
        if (jest.isMockFunction(fn) && !['count', 'findMany'].includes(name)) {
          expect(fn).not.toHaveBeenCalled();
        }
      }
    }
  });

  it('deletes an abandoned guest photo from storage and the database, including its preview', async () => {
    const prisma = createPrisma();
    const guest = photo('guest-1', 'order-photos/guest.jpg', {
      orderId: null,
      guestId: 'gallery-1',
      previewKey: 'order-photos/guest-preview.jpg',
      createdAt: new Date(NOW.getTime() - 20 * DAY),
      guestTouchedAt: null,
    });
    prisma.uploadedFile.findMany.mockResolvedValueOnce([guest]);
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    const report = await service.purgeExpiredGuestPhotos(NOW);

    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/guest.jpg');
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/guest-preview.jpg');
    expect(prisma.uploadedFile.delete).toHaveBeenCalledWith({ where: { id: 'guest-1' } });
    expect(report.guestPhotosRemoved).toBe(1);
    expect(report.errors).toEqual([]);
  });

  it('keeps going when one storage delete fails and leaves that row for the next pass', async () => {
    const prisma = createPrisma();
    const bad = photo('bad', 'order-photos/bad.jpg', {
      orderId: null,
      guestId: 'g',
      createdAt: new Date(NOW.getTime() - 20 * DAY),
    });
    const good = photo('good', 'order-photos/good.jpg', {
      orderId: null,
      guestId: 'g',
      createdAt: new Date(NOW.getTime() - 20 * DAY),
    });
    prisma.uploadedFile.findMany.mockResolvedValueOnce([bad, good]);
    const storage = {
      deleteFile: jest.fn(async (key: string) => {
        if (key === 'order-photos/bad.jpg') {
          throw new Error('s3 down');
        }
      }),
      objectKeyFromUrl: jest.fn(),
    };
    const service = createService(prisma, storage);

    const report = await service.purgeExpiredGuestPhotos(NOW);

    expect(report.guestPhotosRemoved).toBe(1);
    expect(report.errors).toEqual([{ scope: 'guest-photo', id: 'bad', message: 'storage delete failed' }]);
    expect(prisma.uploadedFile.delete).toHaveBeenCalledTimes(1);
    expect(prisma.uploadedFile.delete).toHaveBeenCalledWith({ where: { id: 'good' } });
    expect(prisma.uploadedFile.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: 'bad', deletedAt: null, orderId: null }),
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('selects expired drafts without payments and destroys a user-deleted order immediately', async () => {
    const prisma = createPrisma();
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    await service.purgeExpiredDrafts(NOW);
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'DRAFT',
          deletedAt: null,
          payments: { none: {} },
          updatedAt: { lt: new Date(NOW.getTime() - 30 * DAY) },
        }),
      }),
    );

    prisma.order.findMany.mockReset();
    const deleted = {
      id: 'draft-deleted',
      photos: [photo('p1', 'order-photos/p1.jpg', { orderId: 'draft-deleted' })],
    };
    prisma.order.findMany.mockResolvedValueOnce([{ id: deleted.id }]);
    prisma.order.findFirst.mockResolvedValueOnce(deleted);
    const report = await service.purgeUserDeletedOrders(NOW);

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ deletedAt: { not: null }, payments: { none: {} } }) }),
    );
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/p1.jpg');
    expect(prisma.payment.deleteMany).not.toHaveBeenCalled();
    expect(prisma.order.delete).toHaveBeenCalledWith({ where: { id: 'draft-deleted' } });
    expect(report.userDeletedOrdersRemoved).toBe(1);
  });

  it('retries only failed objects after committing a deletion', async () => {
    const prisma = createPrisma();
    prisma.order.findMany.mockResolvedValueOnce([{ id: 'order-1' }]);
    prisma.order.findFirst.mockResolvedValueOnce({
      id: 'order-1',
      photos: [photo('a', 'a.jpg'), photo('b', 'b.jpg')],
    });
    const storage = {
      deleteFile: jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('S3')),
      objectKeyFromUrl: jest.fn(),
    };
    const service = createService(prisma, storage);
    const report = await service.purgeUserDeletedOrders(NOW);
    expect(report.userDeletedOrdersRemoved).toBe(1);
    expect(prisma.pendingStorageDelete.createMany).toHaveBeenCalledWith({
      data: [{ key: 'a.jpg' }, { key: 'b.jpg' }],
      skipDuplicates: true,
    });
    expect(prisma.pendingStorageDelete.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.pendingStorageDelete.deleteMany).toHaveBeenCalledWith({ where: { key: 'a.jpg' } });
    prisma.pendingStorageDelete.findMany.mockResolvedValueOnce([{ key: 'b.jpg' }]);
    await service.run(NOW);
    expect(storage.deleteFile.mock.calls).toEqual([['a.jpg'], ['b.jpg'], ['b.jpg']]);
    expect(prisma.pendingStorageDelete.deleteMany).toHaveBeenLastCalledWith({ where: { key: 'b.jpg' } });
  });

  it('skips a guest photo claimed or touched after selection', async () => {
    const prisma = createPrisma();
    prisma.uploadedFile.findMany.mockResolvedValueOnce([photo('a', 'a.jpg', { orderId: null, guestId: 'g' })]);
    prisma.uploadedFile.updateMany.mockResolvedValueOnce({ count: 0 });
    const storage = { deleteFile: jest.fn(), objectKeyFromUrl: jest.fn() };
    await createService(prisma, storage).purgeExpiredGuestPhotos(NOW);
    expect(prisma.uploadedFile.updateMany.mock.calls[0][0].where).toEqual({
      ...prisma.uploadedFile.findMany.mock.calls[0][0].where,
      id: 'a',
    });
    expect(storage.deleteFile).not.toHaveBeenCalled();
    expect(prisma.uploadedFile.delete).not.toHaveBeenCalled();
  });

  it('checks status, activity and payments again under lock before expiring a draft', async () => {
    const prisma = createPrisma();
    prisma.order.findMany.mockResolvedValueOnce([{ id: 'changed' }]);
    prisma.order.findFirst.mockResolvedValueOnce(null);
    const storage = { deleteFile: jest.fn(), objectKeyFromUrl: jest.fn() };
    const report = await createService(prisma, storage).purgeExpiredDrafts(NOW);
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.order.findFirst.mock.invocationCallOrder[0],
    );
    expect(prisma.order.findFirst.mock.calls[0][0].where).toEqual({
      ...prisma.order.findMany.mock.calls[0][0].where,
      id: 'changed',
    });
    expect(report.errors).toEqual([]);
    expect(prisma.order.delete).not.toHaveBeenCalled();
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('does not touch storage when the database transaction fails', async () => {
    const prisma = createPrisma();
    prisma.order.findMany.mockResolvedValueOnce([{ id: 'order-1' }]);
    prisma.order.findFirst.mockResolvedValueOnce({ photos: [photo('p', 'p.jpg')] });
    prisma.order.delete.mockRejectedValueOnce(new Error('rollback'));
    const storage = { deleteFile: jest.fn(), objectKeyFromUrl: jest.fn() };
    const report = await createService(prisma, storage).purgeExpiredDrafts(NOW);
    expect(report.errors[0].message).toBe('rollback');
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('walks beyond 2000 unchanged orders using the last ID as a lower bound', async () => {
    const prisma = createPrisma();
    for (let i = 0; i < 40; i++) {
      prisma.order.findMany.mockResolvedValueOnce(
        Array.from({ length: 50 }, (_, j) => ({ id: String(10000 + i * 50 + j) })),
      );
    }
    prisma.order.findMany.mockResolvedValueOnce([{ id: '12000' }]);
    await createService(prisma, { deleteFile: jest.fn(), objectKeyFromUrl: jest.fn() }).cleanupTrashAndUnused(NOW);
    expect(prisma.order.findMany.mock.calls[40][0].where.id).toEqual({ gt: '11999' });
    expect(prisma.order.findFirst).toHaveBeenCalledTimes(2001);
  });

  it('continues after the last file of a full batch was deleted', async () => {
    const prisma = createPrisma();
    const files = Array.from({ length: 101 }, (_, i) =>
      photo(String(100 + i), String(i), { orderId: null, guestId: 'g' }),
    );
    prisma.uploadedFile.findMany.mockResolvedValueOnce(files.slice(0, 100)).mockResolvedValueOnce(files.slice(100));
    const report = await createService(prisma, {
      deleteFile: jest.fn(),
      objectKeyFromUrl: jest.fn(),
    }).purgeExpiredGuestPhotos(NOW);
    expect(prisma.uploadedFile.findMany.mock.calls[1][0].where.id).toEqual({ gt: '199' });
    expect(report.guestPhotosRemoved).toBe(101);
  });

  it('drops placed-order trash and an unused gallery photo, and keeps the cover photo', async () => {
    const prisma = createPrisma();
    const cover = photo('cover', 'order-photos/cover.jpg');
    const unused = photo('loose', 'order-photos/loose.jpg');
    const order = {
      id: 'order-1',
      status: 'PAID',
      deletedAt: null,
      archivedAt: null,
      submittedAt: new Date(NOW.getTime() - 10 * DAY),
      createdAt: new Date(NOW.getTime() - 10 * DAY),
      updatedAt: NOW,
      pdfUrl: null,
      payments: [],
      questionAnswers: [],
      photos: [cover, unused],
      journalPages: [
        {
          id: 'cover-page',
          slotType: 'COVER',
          deletedAt: null,
          pageSnapshot: {
            elements: [
              { type: 'photo-placeholder', defaultImageUrl: cover.url, frame: { imageUrl: 'https://cdn/frame.png' } },
            ],
          },
          placeholderValues: [],
        },
        {
          id: 'trash-page',
          slotType: 'SPREAD',
          deletedAt: new Date(NOW.getTime() - DAY),
          pageSnapshot: { elements: [] },
          placeholderValues: [],
        },
      ],
    };
    prisma.order.findMany.mockResolvedValueOnce([{ id: order.id }]);
    prisma.order.findFirst.mockResolvedValueOnce(order);
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    const report = await service.cleanupTrashAndUnused(NOW);

    expect(prisma.journalPage.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['trash-page'] } } });
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/loose.jpg');
    expect(storage.deleteFile).not.toHaveBeenCalledWith('order-photos/cover.jpg');
    expect(report.trashPagesRemoved).toBe(1);
    expect(report.unusedPhotosRemoved).toBe(1);
  });

  it('keeps a draft gallery photo that is not on the expired trash page', async () => {
    const prisma = createPrisma();
    const onTrash = photo('on-trash', 'order-photos/trash.jpg');
    const galleryOnly = photo('gallery', 'order-photos/gallery.jpg');
    const order = {
      id: 'order-1',
      status: 'DRAFT',
      deletedAt: null,
      archivedAt: null,
      submittedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      pdfUrl: null,
      payments: [],
      questionAnswers: [],
      photos: [onTrash, galleryOnly],
      journalPages: [
        {
          id: 'stale-trash',
          slotType: 'SPREAD',
          deletedAt: new Date(NOW.getTime() - 20 * DAY),
          pageSnapshot: { elements: [{ type: 'photo-placeholder', defaultImageUrl: onTrash.url }] },
          placeholderValues: [],
        },
      ],
    };
    prisma.order.findMany.mockResolvedValueOnce([{ id: order.id }]);
    prisma.order.findFirst.mockResolvedValueOnce(order);
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    const report = await service.cleanupTrashAndUnused(NOW);

    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/trash.jpg');
    expect(storage.deleteFile).not.toHaveBeenCalledWith('order-photos/gallery.jpg');
    expect(report.unusedPhotosRemoved).toBe(1);
    expect(report.trashPagesRemoved).toBe(1);
  });

  it('archives a year-old cancelled order, deletes interior pages, and leaves the cover file', async () => {
    const prisma = createPrisma();
    const cover = photo('cover', 'order-photos/cover.jpg');
    const inner = photo('inner', 'order-photos/inner.jpg');
    const order = {
      id: 'order-1',
      status: 'CANCELLED',
      deletedAt: null,
      archivedAt: null,
      submittedAt: new Date(NOW.getTime() - 400 * DAY),
      createdAt: new Date(NOW.getTime() - 400 * DAY),
      updatedAt: NOW,
      pdfUrl: 'https://storage.yandexcloud.net/bucket/order-pdfs/order-1.pdf',
      payments: [],
      questionAnswers: [{ id: 'answer-1', jsonValue: { url: inner.url } }],
      photos: [cover, inner],
      journalPages: [
        {
          id: 'cover-page',
          slotType: 'COVER',
          deletedAt: null,
          pageSnapshot: { elements: [{ type: 'photo-placeholder', defaultImageUrl: cover.url }] },
          placeholderValues: [{ jsonValue: { url: cover.url } }],
        },
        {
          id: 'spread',
          slotType: 'SPREAD',
          deletedAt: null,
          pageSnapshot: {
            elements: [{ type: 'group', children: [{ type: 'photo-placeholder', defaultImageUrl: inner.url }] }],
          },
          placeholderValues: [],
        },
      ],
    };
    prisma.order.findMany.mockResolvedValueOnce([{ id: order.id }]);
    prisma.order.findFirst.mockResolvedValueOnce(order);
    const storage = {
      deleteFile: jest.fn().mockResolvedValue(undefined),
      objectKeyFromUrl: jest.fn().mockReturnValue('order-pdfs/order-1.pdf'),
    };
    const service = createService(prisma, storage);

    const report = await service.archiveDueOrders(NOW);

    expect(prisma.journalPage.deleteMany).toHaveBeenCalledWith({
      where: { orderId: 'order-1', slotType: { not: 'COVER' } },
    });
    expect(prisma.questionAnswer.deleteMany).toHaveBeenCalledWith({ where: { orderId: 'order-1' } });
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/inner.jpg');
    expect(storage.deleteFile).toHaveBeenCalledWith('order-pdfs/order-1.pdf');
    expect(storage.deleteFile).not.toHaveBeenCalledWith('order-photos/cover.jpg');
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { archivedAt: NOW, pdfUrl: null, pdfGeneratedAt: null, pdfJobId: null },
    });
    expect(report.ordersArchived).toBe(1);
  });

  it('keeps the order archived and the failed key queued during an outage', async () => {
    const prisma = createPrisma();
    const cover = photo('cover', 'order-photos/cover.jpg');
    const inner = photo('inner', 'order-photos/inner.jpg');
    prisma.order.findMany.mockResolvedValueOnce([{ id: 'order-1' }]);
    prisma.order.findFirst.mockResolvedValueOnce({
      id: 'order-1',
      status: 'DELIVERED',
      deletedAt: null,
      archivedAt: null,
      submittedAt: new Date(NOW.getTime() - 400 * DAY),
      createdAt: new Date(NOW.getTime() - 400 * DAY),
      updatedAt: NOW,
      pdfUrl: null,
      payments: [],
      questionAnswers: [],
      photos: [cover, inner],
      journalPages: [
        {
          id: 'cover-page',
          slotType: 'COVER',
          deletedAt: null,
          pageSnapshot: { elements: [{ type: 'photo-placeholder', defaultImageUrl: cover.url }] },
          placeholderValues: [],
        },
      ],
    });
    const storage = {
      deleteFile: jest.fn().mockRejectedValue(new Error('s3 down')),
      objectKeyFromUrl: jest.fn().mockReturnValue(null),
    };
    const service = createService(prisma, storage);

    const report = await service.archiveDueOrders(NOW);

    expect(prisma.order.update).toHaveBeenCalled();
    expect(prisma.pendingStorageDelete.deleteMany).not.toHaveBeenCalled();
    expect(report.ordersArchived).toBe(1);
    expect(report.errors[0]?.id).toBe('order-photos/inner.jpg');
  });

  it('clears a journal reference before deleting a gallery photo', async () => {
    const prisma = createPrisma();
    const file = photo('shot', 'order-photos/shot.jpg');
    prisma.journalPage.findMany.mockResolvedValueOnce([
      {
        id: 'page-1',
        pageSnapshot: { elements: [{ type: 'photo-placeholder', defaultImageUrl: file.url, cropX: 3 }] },
        placeholderValues: [{ id: 'value-1', jsonValue: { url: file.url }, valueType: 'PHOTO' }],
      },
    ]);
    prisma.questionAnswer.findMany.mockResolvedValueOnce([
      { id: 'answer-1', jsonValue: { urls: [file.url, 'https://cdn/other.jpg'] } },
    ]);
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    await service.forgetUploadedFile(file as never);

    expect(prisma.journalPage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'page-1' },
        data: {
          pageSnapshot: {
            elements: [{ type: 'photo-placeholder', defaultImageUrl: null, cropX: 0, cropY: 0, imageScale: 1 }],
          },
        },
      }),
    );
    expect(prisma.placeholderValue.update).toHaveBeenCalledWith({
      where: { id: 'value-1' },
      data: { jsonValue: { url: '' } },
    });
    expect(prisma.questionAnswer.update).toHaveBeenCalledWith({
      where: { id: 'answer-1' },
      data: { jsonValue: { urls: ['https://cdn/other.jpg'] } },
    });
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/shot.jpg');
    expect(prisma.uploadedFile.delete).toHaveBeenCalledWith({ where: { id: 'shot' } });
  });
});
