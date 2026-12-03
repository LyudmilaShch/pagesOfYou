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
  return {
    uploadedFile: {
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
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
}

function createService(prisma: ReturnType<typeof createPrisma>, storage: { deleteFile: jest.Mock; objectKeyFromUrl: jest.Mock }) {
  return new StorageCleanupService(prisma as never, storage as never);
}

describe('StorageCleanupService', () => {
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
    const bad = photo('bad', 'order-photos/bad.jpg', { orderId: null, guestId: 'g', createdAt: new Date(NOW.getTime() - 20 * DAY) });
    const good = photo('good', 'order-photos/good.jpg', { orderId: null, guestId: 'g', createdAt: new Date(NOW.getTime() - 20 * DAY) });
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
    expect(prisma.uploadedFile.update).toHaveBeenCalledWith({
      where: { id: 'bad' },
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
    prisma.order.findMany.mockResolvedValueOnce([deleted]);
    const report = await service.purgeUserDeletedOrders(NOW);

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: { not: null } } }),
    );
    expect(storage.deleteFile).toHaveBeenCalledWith('order-photos/p1.jpg');
    expect(prisma.payment.deleteMany).toHaveBeenCalledWith({ where: { orderId: 'draft-deleted' } });
    expect(prisma.order.delete).toHaveBeenCalledWith({ where: { id: 'draft-deleted' } });
    expect(report.userDeletedOrdersRemoved).toBe(1);
  });

  it('does not destroy an order when storage delete fails', async () => {
    const prisma = createPrisma();
    prisma.order.findMany.mockResolvedValueOnce([
      { id: 'draft-1', photos: [photo('p1', 'order-photos/p1.jpg')] },
    ]);
    const storage = { deleteFile: jest.fn().mockRejectedValue(new Error('s3 down')), objectKeyFromUrl: jest.fn() };
    const service = createService(prisma, storage);

    const report = await service.purgeUserDeletedOrders(NOW);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(report.userDeletedOrdersRemoved).toBe(0);
    expect(report.errors[0]?.scope).toBe('user-deleted-order');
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
            elements: [{ type: 'photo-placeholder', defaultImageUrl: cover.url, frame: { imageUrl: 'https://cdn/frame.png' } }],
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
    prisma.order.findMany.mockResolvedValueOnce([order]);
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
    prisma.order.findMany.mockResolvedValueOnce([order]);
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
          pageSnapshot: { elements: [{ type: 'group', children: [{ type: 'photo-placeholder', defaultImageUrl: inner.url }] }] },
          placeholderValues: [],
        },
      ],
    };
    prisma.order.findMany.mockResolvedValueOnce([order]);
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

  it('does not mark an order archived when a non-cover file fails to leave storage', async () => {
    const prisma = createPrisma();
    const cover = photo('cover', 'order-photos/cover.jpg');
    const inner = photo('inner', 'order-photos/inner.jpg');
    prisma.order.findMany.mockResolvedValueOnce([
      {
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
      },
    ]);
    const storage = {
      deleteFile: jest.fn().mockRejectedValue(new Error('s3 down')),
      objectKeyFromUrl: jest.fn().mockReturnValue(null),
    };
    const service = createService(prisma, storage);

    const report = await service.archiveDueOrders(NOW);

    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(prisma.journalPage.deleteMany).not.toHaveBeenCalled();
    expect(report.ordersArchived).toBe(0);
    expect(report.errors[0]?.id).toBe('inner');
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
