const assert = require("node:assert/strict");
const test = require("node:test");
const { prisma } = require("./harness");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

test("DB-03: generated Prisma client cannot read a dotenv file through the test preload", () => {
  // Run before the generated client is cached. Substitute a synthetic marker
  // below the preload so even a regression cannot read the real file.
  execFileSync(process.execPath, ["-e", `
    const assert = require("node:assert/strict");
    const fs = require("node:fs");
    const original = fs.readFileSync;
    let reads = 0;
    fs.readFileSync = function (file, ...args) {
      if (typeof file === "string" && file.endsWith(".env")) {
        reads++;
        return "P5_DOTENV_MARKER=unexpected";
      }
      return original.call(this, file, ...args);
    };
    require("./tests/test-env-preload.cjs");
    require("./src/config/prisma");
    assert.equal(reads, 0);
    assert.equal(process.env.P5_DOTENV_MARKER, undefined);
  `], { cwd: path.resolve(__dirname, "../.."), timeout: 10000 });
});

test("DB-01: promoted schema exposes all Person 4 and Person 5 objects", async () => {
  const [objects] = await prisma.$queryRaw`
    SELECT
      to_regclass('public."Report"') IS NOT NULL AS report_table,
      to_regclass('public."ModerationLog"') IS NOT NULL AS moderation_log_table,
      to_regclass('public."CompanyAuditLog"') IS NOT NULL AS company_audit_log
  `;
  assert.equal(objects.report_table, true);
  assert.equal(objects.moderation_log_table, true);
  assert.equal(objects.company_audit_log, true);

  const [migrations] = await prisma.$queryRaw`
    SELECT count(*)::int AS count
    FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL
  `;
  assert.ok(migrations.count >= 11, "expected 9 canonical and 2 Person 5 migrations");

  const columns = await prisma.$queryRaw`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'Internship' AND column_name IN ('employerId', 'version')) OR
        (table_name = 'Report' AND column_name IN (
          'internshipId', 'reporterId', 'status', 'resolvedByAdminId')) OR
        (table_name = 'ModerationLog' AND column_name IN (
          'adminId', 'actionType', 'targetType', 'targetId'))
      )
  `;
  const columnNames = columns.map(row => `${row.table_name}.${row.column_name}`);
  for (const column of [
    "Internship.employerId",
    "Internship.version",
    "Report.internshipId",
    "Report.reporterId",
    "Report.status",
    "Report.resolvedByAdminId",
    "ModerationLog.adminId",
    "ModerationLog.actionType",
    "ModerationLog.targetType",
    "ModerationLog.targetId",
  ]) {
    assert.ok(columnNames.includes(column), `${column} is missing`);
  }

  const enums = await prisma.$queryRaw`
    SELECT t.typname AS type_name, e.enumlabel AS label
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE
      (t.typname = 'InternshipStatus' AND e.enumlabel = 'DRAFT') OR
      (t.typname = 'VerificationStatus' AND e.enumlabel = 'DEACTIVATED') OR
      (t.typname = 'ReportStatus' AND e.enumlabel = 'OPEN') OR
      (t.typname = 'ReportStatus' AND e.enumlabel = 'UNDER_REVIEW') OR
      (t.typname = 'ModerationTargetType' AND e.enumlabel = 'REPORT')
  `;
  const labels = enums.map(row => `${row.type_name}.${row.label}`);
  for (const label of [
    "InternshipStatus.DRAFT",
    "VerificationStatus.DEACTIVATED",
    "ReportStatus.OPEN",
    "ReportStatus.UNDER_REVIEW",
    "ModerationTargetType.REPORT",
  ]) {
    assert.ok(labels.includes(label), `${label} is missing`);
  }

  const [constraint] = await prisma.$queryRaw`
    SELECT count(*)::int AS count
    FROM pg_constraint
    WHERE conname = 'Internship_complete_unless_draft'
  `;
  assert.equal(constraint.count, 1);
});

test("DB-02: partial unique index prevents duplicate unresolved reports", async () => {
  const [index] = await prisma.$queryRaw`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'Report_one_unresolved_per_reporter_internship_idx'
  `;
  assert.ok(index, "partial unique index is missing");
  assert.match(index.indexdef, /CREATE\s+UNIQUE\s+INDEX/i);
  assert.match(index.indexdef, /"reporterId"/);
  assert.match(index.indexdef, /"internshipId"/);
  assert.match(index.indexdef, /OPEN/);
  assert.match(index.indexdef, /UNDER_REVIEW/);
  assert.match(index.indexdef, /WHERE/i);
});
