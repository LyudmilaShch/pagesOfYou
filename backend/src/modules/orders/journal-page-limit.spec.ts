jest.mock('../pdf-export/pdf-export.service', () => ({ PdfExportService: class {} }));
import { PageType } from '@prisma/client';
import { OrdersService } from './orders.service';
import { buildInitialJournalSlots, countJournalPages } from '../../shared/utils/journal-structure.util';
import type { MagazinePage } from '@prisma/client';

const templates = [PageType.COVER, PageType.TOC, PageType.SPREAD, PageType.BACK_COVER]
  .map((pageType) => ({ id: pageType, pageType, canvasData: {} }) as MagazinePage);

function setup(maxJournalPages: number | null) {
  const journalPages = buildInitialJournalSlots(templates, { includedSpreads: 8 });
  const order = { status: 'DRAFT', magazineType: { includedSpreads: 8 }, journalPages };
  const db = {
    order: { findFirst: jest.fn().mockResolvedValue(order), update: jest.fn() },
    journalPage: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn() },
    magazineType: { findFirst: jest.fn().mockResolvedValue({ includedSpreads: 8 }) },
    magazinePage: { findMany: jest.fn().mockResolvedValue(templates) },
    magazineDefaultSpread: { findMany: jest.fn().mockResolvedValue([]) },
    platformSettings: { findUnique: jest.fn().mockResolvedValue({ maxJournalPages }) },
    $queryRaw: jest.fn(),
  };
  const prisma = { ...db, $transaction: (run: (tx: typeof db) => Promise<void>) => run(db) };
  const service = new OrdersService(prisma as never, { get: jest.fn() } as never,
    {} as never, {} as never, {} as never, {} as never);
  return { db, service, journalPages };
}

it.each([12, 16])('blocks adding and restoring to a 16-page journal with a cap of %i', async (limit) => {
  const { service, db } = setup(limit);
  await expect(service.addJournalSpread('journal', 'owner')).rejects.toThrow(String(limit));
  await expect(service.restoreJournalSpread('journal', 'owner', 'removed')).rejects.toThrow(String(limit));
  expect(db.journalPage.updateMany).not.toHaveBeenCalled();
});

it.each([18, null])('allows the next spread when the cap is %s', async (limit) => {
  const { service, db } = setup(limit);
  await service.addJournalSpread('journal', 'owner');
  expect(db.journalPage.create).toHaveBeenCalledTimes(1);
  await service.restoreJournalSpread('journal', 'owner', 'removed');
  expect(db.journalPage.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: 'removed', deletedAt: { not: null } }),
  }));
});

it('rejects an oversized guest import before creating an order', async () => {
  const { service, journalPages } = setup(12);
  await expect(service.createDraft('owner', { magazineTypeId: 'type', journalPages })).rejects.toThrow('12');
});

it.each([[12, 12], [14, 12], [20, 16], [null, 16]])(
  'seeds printable pages including both covers and contents with cap %s', (maxJournalPages, expected) => {
    const slots = buildInitialJournalSlots(templates, { includedSpreads: 8, maxJournalPages });
    expect(countJournalPages(slots)).toBe(expected);
    expect(slots.map((slot) => slot.slotType)).toContain(PageType.TOC);
  },
);
