ALTER TABLE "users" ADD COLUMN "designerNetwork" TEXT, ADD COLUMN "designerProfile" TEXT;

UPDATE "users" u SET "designerNetwork" = recent."layoutIssueNetwork", "designerProfile" = recent."layoutIssueProfile"
FROM (
  SELECT DISTINCT ON ("userId") "userId", "layoutIssueNetwork", "layoutIssueProfile"
  FROM "orders"
  WHERE "layoutIssueNetwork" IS NOT NULL AND "layoutIssueProfile" IS NOT NULL
  ORDER BY "userId", "layoutIssueAt" DESC NULLS LAST, id DESC
) recent WHERE recent."userId" = u.id;
