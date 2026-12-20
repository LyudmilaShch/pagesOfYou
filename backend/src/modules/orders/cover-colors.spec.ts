jest.mock('../pdf-export/pdf-export.service', () => ({ PdfExportService: class {} }));
import { OrdersService } from './orders.service';
import { PlaceholderValueType } from '@prisma/client';

function setup(slotType = 'COVER') {
  const upsert = jest.fn();
  const service = new OrdersService(
    {
      order: { findFirst: async () => ({ id: 'order', status: 'DRAFT' }) },
      journalPage: { findFirst: async () => ({
        slotType, pageSnapshot: { elements: [
          { id: 'title', type: 'title-placeholder', position: {x:0,y:0}, size: {width:50,height:20} },
          { id: 'photo', type: 'photo-placeholder', position: {x:0,y:0}, size: {width:80,height:80} },
        ] },
      }) },
      placeholderValue: { upsert },
    } as never,
    {} as never, {} as never, {} as never, {} as never, {} as never,
  );
  jest.spyOn(service, 'findOne').mockResolvedValue({} as never);
  const save = (coverChoices: unknown) => service.upsertPlaceholders('order', 'page', 'owner', {
    values: [{elementId: '__cover_colors__', valueType: PlaceholderValueType.TEXT, jsonValue: {coverChoices}}],
  });
  return { save, upsert };
}

describe('cover color settings', () => {
  const choice = { variant: 'dark', color: '#113355' };
  it('writes only the style row and supports resetting all choices', async () => {
    const {save, upsert} = setup();
    await save({title: choice});
    await save({});
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[0][0]).toMatchObject({
      where: {journalPageId_elementId: { journalPageId: 'page', elementId: '__cover_colors__' }},
      update: {jsonValue: {coverChoices: {title:choice}}},
    });
    expect(upsert.mock.calls[1][0].update.jsonValue.coverChoices).toEqual({});
  });
  it('rejects non-text targets, unknown variants, invalid colors and interior pages', async () => {
    const { save, upsert } = setup();
    await expect(save({photo: choice})).rejects.toThrow('цвет');
    await expect(save({title: {...choice, variant:'none'}})).rejects.toThrow('цвет');
    await expect(save({title: {...choice, color:'none'}})).rejects.toThrow('цвет');
    await expect(setup('SPREAD').save({title:choice})).rejects.toThrow('обложки');
    expect(upsert).not.toHaveBeenCalled();
  });
});
