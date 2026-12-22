-- External links are not trusted storage keys. Do not reuse them for PDF access.
ALTER TABLE "StudentProfile" ADD COLUMN "cvStorageKey" TEXT,
    DROP COLUMN "resumeUrl";
