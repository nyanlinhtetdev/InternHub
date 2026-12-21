const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authed,
  createAdmin,
  createContext,
  createInternship,
  createUser,
  prisma,
  submitReport,
} = require("./harness");

const UNRESOLVED = ["OPEN", "UNDER_REVIEW"];

async function unresolvedCount(internshipId, reporterId) {
  return prisma.report.count({
    where: { internshipId, reporterId, status: { in: UNRESOLVED } },
  });
}

test("REP-01: an authenticated USER submits a normalized OPEN report", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const { body } = await submitReport(user.token, internship.id, "  Please   review   this  ")
    .expect(201);

  assert.equal(body.success, true);
  assert.equal(body.report.status, "OPEN");
  assert.equal(body.report.reporterId, user.id);
  assert.equal(body.report.internshipId, internship.id);
  assert.equal(body.report.reason, "Please review this");
  assert.equal(body.report.resolvedByAdminId, null);

  const stored = await prisma.report.findUnique({ where: { id: body.report.id } });
  assert.equal(stored.reason, "Please review this");
  assert.equal(await unresolvedCount(internship.id, user.id), 1);
});

test("REP-02: a second unresolved report from the same reporter is rejected", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  await submitReport(user.token, internship.id, "First report").expect(201);
  const duplicate = await submitReport(user.token, internship.id, "Second report").expect(409);

  assert.equal(duplicate.body.success, false);
  assert.match(duplicate.body.message, /already reported/i);
  assert.ok(duplicate.body.report);
  assert.equal(await unresolvedCount(internship.id, user.id), 1);
});

test("REP-03: simultaneous duplicate submissions leave exactly one unresolved row", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const responses = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      submitReport(user.token, internship.id, `Concurrent report ${i}`)),
  );

  const statuses = responses.map(response => response.status).sort();
  assert.equal(statuses.filter(status => status === 201).length, 1);
  assert.equal(statuses.filter(status => status === 409).length, 5);
  assert.equal(await unresolvedCount(internship.id, user.id), 1);
});

test("REP-04: an admin resolves a report with a note and a RESOLVE_REPORT log", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const submitted = await submitReport(user.token, internship.id, "Needs review").expect(201);
  const reportId = submitted.body.report.id;

  const { body } = await authed
    .patch(`/api/admin/reports/${reportId}/resolve`, admin.token)
    .send({ resolutionNote: "  Reviewed   and closed  " })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.report.status, "RESOLVED");
  assert.equal(body.report.resolutionNote, "Reviewed and closed");
  assert.equal(body.report.resolvedByAdminId, admin.id);
  assert.ok(body.report.resolvedAt);

  const stored = await prisma.report.findUnique({ where: { id: reportId } });
  assert.equal(stored.status, "RESOLVED");

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "RESOLVE_REPORT",
      targetType: "REPORT",
      targetId: reportId,
    },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "OPEN");
  assert.equal(logs[0].newStatus, "RESOLVED");
  assert.equal(logs[0].reason, "Reviewed and closed");
  assert.equal(await unresolvedCount(internship.id, user.id), 0);
});

test("REP-05: concurrent report resolutions produce one winner and one log", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const submitted = await submitReport(user.token, internship.id, "Race report").expect(201);
  const reportId = submitted.body.report.id;

  const responses = await Promise.all([
    authed.patch(`/api/admin/reports/${reportId}/resolve`, admin.token)
      .send({ resolutionNote: "First resolution" }),
    authed.patch(`/api/admin/reports/${reportId}/resolve`, admin.token)
      .send({ resolutionNote: "Second resolution" }),
  ]);

  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const loser = responses.find(response => response.status === 409);
  assert.equal(loser.body.code, "INVALID_TRANSITION");

  const stored = await prisma.report.findUnique({ where: { id: reportId } });
  assert.equal(stored.status, "RESOLVED");
  assert.ok(["First resolution", "Second resolution"].includes(stored.resolutionNote));

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "RESOLVE_REPORT",
      targetType: "REPORT",
      targetId: reportId,
    },
  });
  assert.equal(logs.length, 1);
});

test("REP-06: a reporter can submit again after the unresolved report is resolved", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const first = await submitReport(user.token, internship.id, "Original report").expect(201);
  await authed
    .patch(`/api/admin/reports/${first.body.report.id}/resolve`, admin.token)
    .send({ resolutionNote: "Handled" })
    .expect(200);

  const second = await submitReport(user.token, internship.id, "Fresh report").expect(201);
  assert.notEqual(second.body.report.id, first.body.report.id);
  assert.equal(second.body.report.status, "OPEN");

  const rows = await prisma.report.findMany({
    where: { internshipId: internship.id, reporterId: user.id },
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.status).sort(), ["OPEN", "RESOLVED"]);
  assert.equal(await unresolvedCount(internship.id, user.id), 1);
});

test("REP-07: private drafts cannot be reported", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const draft = await createInternship(ctx, { status: "DRAFT" });

  const response = await submitReport(user.token, draft.id, "Report draft").expect(403);
  assert.equal(response.body.code, "PRIVATE_DRAFT_ACCESS_BLOCKED");
  assert.equal(await prisma.report.count({ where: { internshipId: draft.id } }), 0);
});

test("REP-08: reporting a missing internship returns 404", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);

  const response = await submitReport(user.token, 2147483647, "Missing listing").expect(404);
  assert.equal(response.body.success, false);
});

test("REP-09: no dismissal or review endpoints were invented", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });
  const submitted = await submitReport(user.token, internship.id, "Workflow report").expect(201);
  const reportId = submitted.body.report.id;

  await authed
    .patch(`/api/admin/reports/${reportId}/dismiss`, admin.token)
    .send({ reason: "No such endpoint" })
    .expect(404);
  await authed
    .patch(`/api/admin/reports/${reportId}/review`, admin.token)
    .send({ reason: "No such endpoint" })
    .expect(404);

  const stored = await prisma.report.findUnique({ where: { id: reportId } });
  assert.equal(stored.status, "OPEN");
  assert.equal(stored.resolutionNote, null);
});
