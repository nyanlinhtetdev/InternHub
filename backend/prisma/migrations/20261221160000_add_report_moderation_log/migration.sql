-- Promoted Person 5 migration (reviewed; apply via prisma migrate deploy in controlled environments only)
-- Person 5: add Report + ModerationLog models/enums.
-- Reviewed against backend/prisma/schema.prisma (ReportStatus, ModerationActionType,
-- ModerationTargetType, Report, ModerationLog). No Person 4-owned tables modified.

CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');

CREATE TYPE "ModerationActionType" AS ENUM (
  'APPROVE_EMPLOYER',
  'REJECT_EMPLOYER',
  'APPROVE_INTERNSHIP',
  'REJECT_INTERNSHIP',
  'CLOSE_INTERNSHIP',
  'CREATE_INTERNSHIP',
  'RESOLVE_REPORT',
  'DISMISS_REPORT'
);

CREATE TYPE "ModerationTargetType" AS ENUM ('EMPLOYER', 'INTERNSHIP', 'REPORT');

CREATE TABLE "Report" (
    "id" SERIAL NOT NULL,
    "internshipId" INTEGER NOT NULL,
    "reporterId" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByAdminId" INTEGER,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ModerationLog" (
    "id" SERIAL NOT NULL,
    "adminId" INTEGER NOT NULL,
    "actionType" "ModerationActionType" NOT NULL,
    "targetType" "ModerationTargetType" NOT NULL,
    "targetId" INTEGER NOT NULL,
    "previousStatus" TEXT,
    "newStatus" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Report_internshipId_idx" ON "Report"("internshipId");
CREATE INDEX "Report_reporterId_idx" ON "Report"("reporterId");
CREATE INDEX "Report_status_idx" ON "Report"("status");
CREATE INDEX "Report_createdAt_idx" ON "Report"("createdAt");

CREATE INDEX "ModerationLog_adminId_idx" ON "ModerationLog"("adminId");
CREATE INDEX "ModerationLog_targetType_targetId_idx" ON "ModerationLog"("targetType", "targetId");
CREATE INDEX "ModerationLog_createdAt_idx" ON "ModerationLog"("createdAt");

ALTER TABLE "Report" ADD CONSTRAINT "Report_internshipId_fkey"
  FOREIGN KEY ("internshipId") REFERENCES "Internship"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Report" ADD CONSTRAINT "Report_reporterId_fkey"
  FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Report" ADD CONSTRAINT "Report_resolvedByAdminId_fkey"
  FOREIGN KEY ("resolvedByAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ModerationLog" ADD CONSTRAINT "ModerationLog_adminId_fkey"
  FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
