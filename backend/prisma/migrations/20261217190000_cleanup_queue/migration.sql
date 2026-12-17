CREATE TABLE "pending_storage_deletes" ("key" TEXT PRIMARY KEY);

-- Child edits do not advance Prisma's @updatedAt on the parent.
CREATE FUNCTION touch_journal_draft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_id TEXT;
BEGIN
  IF TG_TABLE_NAME = 'placeholder_values' THEN
    SELECT "orderId" INTO target_id FROM journal_pages WHERE id = NEW."journalPageId";
  ELSE
    target_id := NEW."orderId";
  END IF;

  IF target_id IS NOT NULL THEN
    UPDATE orders SET "updatedAt" = GREATEST("updatedAt", clock_timestamp() AT TIME ZONE 'UTC')
    WHERE id = target_id AND status = 'DRAFT' AND "deletedAt" IS NULL AND "archivedAt" IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER touch_page AFTER INSERT OR UPDATE ON journal_pages
FOR EACH ROW EXECUTE FUNCTION touch_journal_draft();
CREATE TRIGGER touch_value AFTER INSERT OR UPDATE ON placeholder_values
FOR EACH ROW EXECUTE FUNCTION touch_journal_draft();
CREATE TRIGGER touch_answer AFTER INSERT OR UPDATE ON question_answers
FOR EACH ROW EXECUTE FUNCTION touch_journal_draft();
CREATE TRIGGER touch_photo AFTER INSERT OR UPDATE OF "orderId", "isFavorite", "deletedAt" ON uploaded_files
FOR EACH ROW WHEN (NEW."orderId" IS NOT NULL) EXECUTE FUNCTION touch_journal_draft();

WITH activity AS (
  SELECT "orderId", MAX(ts) AS latest FROM (
    SELECT "orderId", "updatedAt" AS ts FROM journal_pages
    UNION ALL SELECT p."orderId", v."updatedAt" FROM placeholder_values v JOIN journal_pages p ON p.id = v."journalPageId"
    UNION ALL SELECT "orderId", "updatedAt" FROM question_answers
    UNION ALL SELECT "orderId", "createdAt" FROM uploaded_files WHERE "orderId" IS NOT NULL
  ) edits GROUP BY "orderId"
)
UPDATE orders o SET "updatedAt" = a.latest FROM activity a
WHERE o.id = a."orderId" AND o.status = 'DRAFT' AND o."deletedAt" IS NULL
  AND o."archivedAt" IS NULL AND o."updatedAt" < a.latest;
