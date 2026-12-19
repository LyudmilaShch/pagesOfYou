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
