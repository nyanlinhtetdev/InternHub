BEGIN;

-- Legacy rows keep both fields NULL. Never attribute them to an arbitrary admin.
ALTER TABLE "Internship"
  ADD COLUMN "curatedById" INTEGER REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "applicationLinkOrContact" TEXT,
  ADD CONSTRAINT "Internship_curated_provenance" CHECK (
    ("curatedById" IS NULL AND "applicationLinkOrContact" IS NULL) OR
    ("curatedById" IS NOT NULL AND "employerId" IS NULL AND status <> 'DRAFT'
      AND "sourceUrl" IS NOT NULL AND btrim("sourceUrl") <> ''
      AND "applicationLinkOrContact" IS NOT NULL AND btrim("applicationLinkOrContact") <> '')
  );

-- Include closed/rejected rows. Concurrent inserts cannot both pass review.
CREATE UNIQUE INDEX "Internship_unique_curated_source" ON "Internship" (
  lower(btrim(regexp_replace(title, '[[:space:]]+', ' ', 'g'))),
  lower(btrim(regexp_replace("companyName", '[[:space:]]+', ' ', 'g'))),
  "sourceUrl"
) WHERE "curatedById" IS NOT NULL;

COMMIT;
