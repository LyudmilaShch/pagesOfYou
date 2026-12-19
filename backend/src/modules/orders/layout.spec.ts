jest.mock('../pdf-export/pdf-export.service', () => ({ PdfExportService: class {} }));
import { OrdersService } from './orders.service';

function setup(overrides = {}) {
  const order = {
    id: 'journal', userId: 'owner', fulfillment: 'LAYOUT', paidAt: new Date(),
    status: 'READY', layoutExports: 0, journalPages: [], ...overrides,
  };
  const findFirst = jest.fn().mockResolvedValue(order);
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const buildPdf = jest.fn().mockResolvedValue(Buffer.from('pdf'));
  const service = new OrdersService(
    { order: { findFirst, updateMany }, $transaction: (run: Function) => run({
      order: { updateMany }, user: { update: jest.fn() }, orderEvent: { create: jest.fn() },
    }) } as never,
    { get: jest.fn() } as never, {} as never, {} as never,
    { buildPdf } as never, {} as never,
  );
  return { service, findFirst, updateMany, buildPdf };
}

describe('customer PDF', () => {
  it.each([{ paidAt: null }, { archivedAt: new Date() }])(
    'rejects unavailable orders %p before rendering', async (fields) => {
      const { service, buildPdf } = setup(fields);
      await expect(service.downloadLayout('journal', 'owner')).rejects.toThrow();
      expect(buildPdf).not.toHaveBeenCalled();
    },
  );

  it('checks ownership and allows downloads beyond three exports', async () => {
    const { service, findFirst, updateMany } = setup({ layoutExports: 12, fulfillment: 'PRINT', status: 'DELIVERED' });
    await expect(service.downloadLayout('journal', 'owner')).resolves.toEqual(Buffer.from('pdf'));
    expect(findFirst.mock.calls[0][0].where).toMatchObject({ id: 'journal', userId: 'owner', deletedAt: null });
    expect(updateMany.mock.calls[0][0].where).not.toHaveProperty("layoutExports");
    expect(updateMany.mock.calls[0][0]).toMatchObject({
      data: { layoutExports: { increment: 1 } },
    });
  });

  it('withholds the PDF if the order becomes unavailable', async () => {
    const { service, updateMany } = setup();
    updateMany.mockResolvedValue({ count: 0 });
    await expect(service.downloadLayout('journal', 'owner')).rejects.toThrow('недоступна');
  });

  it('does not count failed renders', async () => {
    const { service, updateMany, buildPdf } = setup();
    buildPdf.mockRejectedValue(new Error('render'));
    await expect(service.downloadLayout('journal', 'owner')).rejects.toThrow('render');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('locks answers after export', async () => {
    const { service } = setup({ layoutExports: 1 });
    await expect(service.upsertQuestionnaireAnswers('journal', 'owner', { answers: [] })).rejects.toThrow('Анкета');
  });

  it('accepts a single nonempty issue after repeated exports', async () => {
    const { service, updateMany } = setup({ layoutExports: 3 });
    await expect(service.reportLayoutIssue('journal', 'owner', '  ', 'VK', 'user')).rejects.toThrow();
    expect(updateMany).not.toHaveBeenCalled();
    await service.reportLayoutIssue('journal', 'owner', '  обрезано фото  ', 'Telegram', '@user');
    expect(updateMany.mock.calls[0][0]).toMatchObject({
      where: { OR: [{ layoutIssue: null }, { layoutIssueResolved: true }], userId: 'owner' }, data: { layoutIssue: 'обрезано фото', layoutIssueNetwork: 'Telegram', layoutIssueProfile: '@user', layoutIssueAt: expect.any(Date) },
    });
  });
});
