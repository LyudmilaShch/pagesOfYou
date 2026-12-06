-- Step 1 catalog: lead time, format, pages metadata, both old prices, and the details modal copy.
ALTER TABLE "magazine_types" ADD COLUMN "oldPrintPrice" DECIMAL(10,2),
ADD COLUMN "printLeadTime" VARCHAR(80),
ADD COLUMN "layoutLeadTime" VARCHAR(80),
ADD COLUMN "printFormat" VARCHAR(80),
ADD COLUMN "layoutFormat" VARCHAR(80),
ADD COLUMN "printMaterial" VARCHAR(120),
ADD COLUMN "layoutMaterial" VARCHAR(120),
ADD COLUMN "printVariantDescription" VARCHAR(300),
ADD COLUMN "layoutVariantDescription" VARCHAR(300),
ADD COLUMN "deliveryPriceFrom" DECIMAL(10,2),
ADD COLUMN "layoutDeliveryNote" VARCHAR(40),
ADD COLUMN "priceExplanation" TEXT,
ADD COLUMN "priceExplanationDetails" TEXT;

-- Fill existing rows so the picker is not empty. New types stay blank until an admin writes them.
UPDATE "magazine_types"
SET
  "printLeadTime" = '3–4 дня',
  "layoutLeadTime" = '1–2 дня',
  "printFormat" = 'Печатный',
  "layoutFormat" = 'PDF',
  "printMaterial" = 'Мелованная бумага',
  "printVariantDescription" = 'Полноцветная печать и доставка по всей России',
  "layoutVariantDescription" = 'Электронный журнал в формате PDF',
  "layoutDeliveryNote" = 'Бесплатно',
  "priceExplanation" = 'Базовая стоимость указана за ' || ("includedSpreads" * 2) || ' страниц. Каждая дополнительная страница +150 ₽.',
  "priceExplanationDetails" = 'Точная сумма считается в конструкторе: базовый объём уже включён в цену на карточке, каждый разворот сверх него добавляет доплату. Доставка печатного журнала в эту сумму не входит.'
WHERE "deletedAt" IS NULL;

UPDATE "magazine_types"
SET "deliveryPriceFrom" = 350
WHERE "deletedAt" IS NULL AND "printPrice" IS NOT NULL;
