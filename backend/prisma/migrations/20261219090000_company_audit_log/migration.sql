ALTER TYPE "VerificationStatus" ADD VALUE 'DEACTIVATED';

CREATE TABLE "CompanyAuditLog" (
    "id" SERIAL PRIMARY KEY,
    "employerId" INTEGER NOT NULL,
    "actorId" INTEGER NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompanyAuditLog_employerId_fkey" FOREIGN KEY ("employerId")
        REFERENCES "EmployerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CompanyAuditLog_employerId_id_idx" ON "CompanyAuditLog"("employerId", "id");
