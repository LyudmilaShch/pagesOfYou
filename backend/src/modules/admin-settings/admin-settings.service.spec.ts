import { BadRequestException, ConflictException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validate } from 'class-validator';
import { AdminSettingsService } from './admin-settings.service';
import { HomeContentDto } from './dto/home-content.dto';
import { UpdatePlatformSettingsDto } from './dto/update-platform-settings.dto';

const homeFaq = [{ question: 'Вопрос', answer: 'Ответ' }];
const version = new Date('2026-01-01T00:00:00Z');

function setup() {
  const platformSettings = {
    upsert: jest
      .fn()
      .mockResolvedValue({ updatedAt: version, productionDaysMin: 1, productionDaysMax: 3 }),
    update: jest.fn(),
  };
  return { service: new AdminSettingsService({ platformSettings } as never), ...platformSettings };
}

it('requires a loaded version for home updates but not for regular platform settings', async () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const meta = { type: 'body' as const, metatype: UpdatePlatformSettingsDto };
  await expect(pipe.transform({ homeFaq }, meta)).rejects.toThrow(BadRequestException);
  await expect(pipe.transform({ productionDaysMax: 3 }, meta)).resolves.toMatchObject({
    productionDaysMax: 3,
  });
});

it('checks the version in the database write and rejects a concurrent publication', async () => {
  const { service, update } = setup();
  update
    .mockResolvedValueOnce({ homeFaq })
    .mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
  const request = { homeFaq, expectedUpdatedAt: version.toISOString() };
  await service.update(request);
  await expect(service.update(request)).rejects.toThrow(ConflictException);
  for (const [query] of update.mock.calls) {
    expect(query.where).toEqual({ id: 'default', updatedAt: version });
    expect(query.data.updatedAt.getTime()).toBeGreaterThan(version.getTime());
  }
});

it('accepts existing JFIF URLs while rejecting unsupported formats', async () => {
  const dto = new HomeContentDto();
  dto.heroImage = 'https://storage.example.com/magazine-types/cover.JFIF';
  dto.previewImage = '/images/example.txt';
  const errors = await validate(dto, { skipMissingProperties: true });
  expect(errors.map((error) => error.property)).toEqual(['previewImage']);
});
