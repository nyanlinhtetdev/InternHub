ALTER TYPE "InternshipStatus" ADD VALUE 'DRAFT';

-- Preserve existing statuses and the PENDING default for curated listings.
-- Compare as text so the new enum label is safe within the migration transaction.
ALTER TABLE "Internship"
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
    ALTER COLUMN "location" DROP NOT NULL,
    ALTER COLUMN "workType" DROP NOT NULL,
    ALTER COLUMN "description" DROP NOT NULL,
    ALTER COLUMN "requirements" DROP NOT NULL,
    ALTER COLUMN "deadline" DROP NOT NULL,
    ADD CONSTRAINT "Internship_complete_unless_draft" CHECK (
        "status"::text = 'DRAFT' OR (
            "location" IS NOT NULL AND "workType" IS NOT NULL
            AND "description" IS NOT NULL AND "requirements" IS NOT NULL
            AND "deadline" IS NOT NULL
        )
    );
