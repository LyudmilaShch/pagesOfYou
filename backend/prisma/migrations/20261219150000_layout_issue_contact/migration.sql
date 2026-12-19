ALTER TABLE "orders" ADD COLUMN "layoutIssueNetwork" TEXT,
  ADD COLUMN "layoutIssueProfile" TEXT,
  ADD COLUMN "layoutIssueResolved" BOOLEAN NOT NULL DEFAULT false;
