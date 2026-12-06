import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMagazineTypeDto } from './create-magazine-type.dto';
import { UpdateMagazineTypeDto } from './update-magazine-type.dto';

const base = {
  name: 'Женский журнал',
  slug: 'women',
};

function asCreate(payload: object): CreateMagazineTypeDto {
  return plainToInstance(CreateMagazineTypeDto, payload);
}

function asUpdate(payload: object): UpdateMagazineTypeDto {
  return plainToInstance(UpdateMagazineTypeDto, payload);
}

describe('magazine type catalog fields', () => {
  it('accepts both prices, metadata and tags for the step-1 card', async () => {
    const dto = asCreate({
      ...base,
      printPrice: 3200,
      layoutPrice: 2400,
      oldPrice: 2900,
      oldPrintPrice: '3900',
      printLeadTime: '  3–4 дня  ',
      layoutLeadTime: '1–2 дня',
      printFormat: 'Печатный',
      layoutFormat: 'PDF',
      printMaterial: 'Мелованная бумага',
      printVariantDescription: 'Полноцветная печать и доставка по всей России',
      layoutVariantDescription: 'Электронный журнал в формате PDF',
      deliveryPriceFrom: 350,
      layoutDeliveryNote: 'Бесплатно',
      priceExplanation:
        'Базовая стоимость указана за 20 страниц. Каждая дополнительная страница +150 ₽.',
      priceExplanationDetails: 'Доставка считается отдельно.',
      tags: [' Красота ', '', 'Стиль'],
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.oldPrintPrice).toBe(3900);
    expect(dto.printLeadTime).toBe('3–4 дня');
    expect(dto.tags).toEqual(['Красота', 'Стиль']);
  });

  it('clears a blank lead time and a null delivery hint instead of storing a dash', async () => {
    const dto = asUpdate({
      printLeadTime: '   ',
      layoutMaterial: null,
      deliveryPriceFrom: null,
      tags: [],
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.printLeadTime).toBeNull();
    expect(dto.layoutMaterial).toBeNull();
    expect(dto.deliveryPriceFrom).toBeNull();
    expect(dto.tags).toEqual([]);
  });

  it('rejects a negative delivery hint, an oversized tag and a lead time that does not fit the card', async () => {
    const dto = asCreate({
      ...base,
      deliveryPriceFrom: -10,
      printLeadTime: 'д'.repeat(81),
      tags: ['К'.repeat(41)],
    });

    const errors = await validate(dto);
    const fields = errors.map((error) => error.property);
    expect(fields).toEqual(expect.arrayContaining(['deliveryPriceFrom', 'printLeadTime', 'tags']));
  });
});
