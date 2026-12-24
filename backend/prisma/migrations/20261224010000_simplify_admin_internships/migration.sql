BEGIN;

ALTER TABLE "Internship" RENAME COLUMN "curatedById" TO "postedByAdminId";
ALTER TABLE "Internship" RENAME CONSTRAINT "Internship_curatedById_fkey" TO "Internship_postedByAdminId_fkey";

ALTER TABLE "Internship"
  DROP CONSTRAINT "Internship_complete_unless_draft",
  DROP CONSTRAINT "Internship_curated_provenance",
  DROP COLUMN "applicationLinkOrContact",
  ALTER COLUMN "companyName" DROP NOT NULL,
  ADD COLUMN "isAutoDeadline" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "Internship_complete_unless_draft" CHECK (
    status::text = 'DRAFT' OR (
      location IS NOT NULL AND "workType" IS NOT NULL AND description IS NOT NULL
      AND deadline IS NOT NULL AND ("postedByAdminId" IS NOT NULL OR requirements IS NOT NULL)
    )
  ),
  ADD CONSTRAINT "Internship_admin_provenance" CHECK (
    ("postedByAdminId" IS NULL AND "companyName" IS NOT NULL AND NOT "isAutoDeadline") OR
    ("postedByAdminId" IS NOT NULL AND "employerId" IS NULL AND status::text <> 'DRAFT'
      AND "sourceUrl" IS NOT NULL AND btrim("sourceUrl") <> '')
  );

-- Keep the original index for older rows with a company. NULL company names
-- would otherwise bypass uniqueness on the new admin form.
CREATE UNIQUE INDEX "Internship_unique_admin_source" ON "Internship" (
  lower(btrim(regexp_replace(title, '[[:space:]]+', ' ', 'g'))), "sourceUrl"
) WHERE "postedByAdminId" IS NOT NULL AND "companyName" IS NULL;

COMMIT;
