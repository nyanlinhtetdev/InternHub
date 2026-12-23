-- Promoted Person 5 migration (reviewed; apply via prisma migrate deploy in controlled environments only)
-- Person 5: DB-enforced prevention of duplicate unresolved reports.
-- Preserves existing provisional policy: one unresolved report per (reporterId, internshipId)
-- where status is OPEN or UNDER_REVIEW. Resolved/dismissed reports remain historical rows.

-- Safety check before applying in a real environment:
-- SELECT "reporterId", "internshipId", COUNT(*)
-- FROM "Report"
-- WHERE "status" IN ('OPEN', 'UNDER_REVIEW')
-- GROUP BY "reporterId", "internshipId"
-- HAVING COUNT(*) > 1;

CREATE UNIQUE INDEX "Report_one_unresolved_per_reporter_internship_idx"
ON "Report"("reporterId", "internshipId")
WHERE "status" IN ('OPEN', 'UNDER_REVIEW');
