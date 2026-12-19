-- Designer review is not part of the order lifecycle. The site has no live placed
-- orders; any leftover rows are moved to the nearest real status before the new value is added.
UPDATE "orders"
SET "status" = 'PAID'
WHERE "status" IN ('IN_DESIGN', 'DESIGN_REVIEW', 'APPROVED');

-- BEFORE keeps Prisma's enum order (READY sits right after PAID). The new value is not used
-- in this migration, so it is safe inside PostgreSQL's transaction.
ALTER TYPE "OrderStatus" ADD VALUE 'READY' BEFORE 'IN_DESIGN';
