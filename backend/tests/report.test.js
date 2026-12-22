const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

require("dotenv").config();

const NOW = new Date();
const FUTURE_DEADLINE = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
const PAST_DEADLINE = new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString();

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

// Mock Prisma before loading services/controllers.
const prismaMock = {
  internship: { findUnique: async () => null },
  report: {
    findFirst: async () => null,
    create: async () => null,
    findMany: async () => [],
    count: async () => 0,
    findUnique: async () => null,
    update: async () => null,
    updateMany: async () => ({ count: 0 }),
  },
  moderationLog: { create: async () => null, findMany: async () => [], count: async () => 0 },
  $queryRaw: async () => [],
  $transaction: async (arg) => {
    if (typeof arg === "function") return arg(prismaMock);
    return Promise.all(arg);
  },
};

const prismaPath = require.resolve("../src/config/prisma");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: prismaMock,
};

const reportService = require("../src/services/report.service");
const reportController = require("../src/controllers/report.controller");
const adminController = require("../src/controllers/admin.controller");
const adminService = require("../src/services/admin.service");
const { authorizeRoles } = require("../src/middleware/role.middleware");

beforeEach(() => {
  prismaMock.internship.findUnique = async () => null;
  prismaMock.report.findFirst = async () => null;
  prismaMock.report.create = async () => null;
  prismaMock.report.findMany = async () => [];
  prismaMock.report.count = async () => 0;
  prismaMock.report.findUnique = async () => null;
  prismaMock.report.update = async () => null;
  prismaMock.report.updateMany = async () => ({ count: 0 });
  prismaMock.moderationLog.create = async () => null;
  prismaMock.moderationLog.findMany = async () => [];
  prismaMock.moderationLog.count = async () => 0;
  prismaMock.$queryRaw = async () => [];
  prismaMock.$transaction = async (arg) => {
    if (typeof arg === "function") return arg(prismaMock);
    return Promise.all(arg);
  };
});

test("Unauthenticated report submission is rejected by auth middleware", () => {
  const req = { headers: {} };
  const res = createResponse();
  const { protect } = require("../src/middleware/auth.middleware");
  // protect is async but returns early on missing header
  return protect(req, res, () => assert.fail("should not pass")).then(() => {
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.success, false);
  });
});

test("Non-job-seeker cannot submit reports (role guard)", () => {
  const req = { user: { role: "EMPLOYER" } };
  const res = createResponse();
  let allowed = false;
  authorizeRoles("USER")(req, res, () => {
    allowed = true;
  });
  assert.equal(allowed, false);
  assert.equal(res.statusCode, 403);
});

test("Unauthorized admin report access is rejected", () => {
  const req = { user: { role: "USER" } };
  const res = createResponse();
  let allowed = false;
  authorizeRoles("ADMIN")(req, res, () => {
    allowed = true;
  });
  assert.equal(allowed, false);
  assert.equal(res.statusCode, 403);
});

test("Valid report submission creates report with authenticated reporterId", async () => {
  prismaMock.internship.findUnique = async () => ({ id: 10 });
  prismaMock.report.findFirst = async () => null;
  prismaMock.report.create = async ({ data }) => ({
    id: 1,
    ...data,
    resolutionNote: null,
    createdAt: new Date(NOW.toISOString()),
    updatedAt: new Date(NOW.toISOString()),
    resolvedAt: null,
    resolvedByAdminId: null,
  });

  const req = {
    user: { id: 55, role: "USER" },
    body: { internshipId: 10, reason: "  Suspicious listing  " },
  };
  const res = createResponse();

  await reportController.createReport(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.report.reporterId, 55);
  assert.equal(res.body.report.internshipId, 10);
  assert.equal(res.body.report.reason, "Suspicious listing");
  assert.equal(res.body.report.status, "OPEN");
});

test("Report submission rejects private drafts without exposing draft contents", async () => {
  let createCalled = false;
  prismaMock.internship.findUnique = async () => ({
    id: 10,
    status: "DRAFT",
    title: "Secret draft title",
    description: "Private draft description",
  });
  prismaMock.report.create = async () => {
    createCalled = true;
    return { id: 1 };
  };

  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 10, reason: "Suspicious listing" } };
  const res = createResponse();
  await reportController.createReport(req, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, adminService.PRIVATE_DRAFT_ACCESS_BLOCKED);
  assert.equal(JSON.stringify(res.body).includes("Secret draft title"), false);
  assert.equal(JSON.stringify(res.body).includes("Private draft description"), false);
  assert.equal(createCalled, false);
});

test("Report submission rejects invalid internship ID", async () => {
  const req = { user: { id: 55, role: "USER" }, body: { internshipId: "abc", reason: "bad" } };
  const res = createResponse();
  await reportController.createReport(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid internship id/i);
});

test("Report submission rejects missing reason", async () => {
  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 10, reason: "   " } };
  const res = createResponse();
  await reportController.createReport(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /reason is required/i);
});

test("Report submission rejects invalid reason type", async () => {
  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 10, reason: { bad: true } } };
  const res = createResponse();
  await reportController.createReport(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /reason is required/i);
});

test("Report submission returns 404 when internship does not exist", async () => {
  prismaMock.internship.findUnique = async () => null;
  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 999, reason: "Missing" } };
  const res = createResponse();
  await reportController.createReport(req, res);
  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /internship not found/i);
});

test("Duplicate unresolved report is prevented (provisional policy)", async () => {
  prismaMock.internship.findUnique = async () => ({ id: 10 });
  prismaMock.report.findFirst = async () => ({ id: 7, status: "OPEN" });
  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 10, reason: "Duplicate" } };
  const res = createResponse();
  await reportController.createReport(req, res);
  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /already reported/i);
});

test("Admin report listing supports status filter and pagination", async () => {
  let capturedFindMany;
  let capturedCount;
  prismaMock.report.findMany = async (args) => {
    capturedFindMany = args;
    return [{ id: 1, status: "OPEN" }];
  };
  prismaMock.report.count = async (args) => {
    capturedCount = args;
    return 1;
  };

  const req = { query: { status: "OPEN", page: "2", pageSize: "5" } };
  const res = createResponse();
  await adminController.listReports(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.page, 2);
  assert.equal(res.body.pageSize, 5);
  assert.equal(res.body.total, 1);
  assert.deepEqual(capturedFindMany.where, { status: "OPEN" });
  assert.equal(capturedFindMany.skip, 5);
  assert.equal(capturedFindMany.take, 5);
  assert.deepEqual(capturedCount.where, { status: "OPEN" });
});

test("Admin report listing rejects invalid status filter", async () => {
  const req = { query: { status: "BAD" } };
  const res = createResponse();
  await adminController.listReports(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid report status/i);
});

test("Admin get report returns 404 when missing", async () => {
  prismaMock.report.findUnique = async () => null;
  const req = { params: { id: "77" } };
  const res = createResponse();
  await adminController.getReportById(req, res);
  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /report not found/i);
});

test("Admin report resolution updates report and creates moderation log atomically", async () => {
  const calls = [];
  let findUniqueCalls = 0;
  prismaMock.report.findUnique = async () => {
    findUniqueCalls += 1;
    if (findUniqueCalls === 1) return { id: 7, status: "OPEN" };
    return {
      id: 7,
      internshipId: 10,
      reporterId: 55,
      reason: "Spam",
      status: "RESOLVED",
      resolutionNote: "Reviewed and resolved",
      createdAt: new Date(NOW.toISOString()),
      updatedAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
      resolvedAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
      resolvedByAdminId: 1,
      internship: { id: 10, title: "t", companyName: "c", status: "APPROVED", deadline: null, sourceUrl: null },
      reporter: { id: 55, name: "U", email: "u@example.com", role: "USER" },
      resolvedByAdmin: { id: 1, name: "Admin", email: "a@example.com", role: "ADMIN" },
    };
  };
  prismaMock.report.updateMany = async (args) => {
    calls.push(["updateMany", args]);
    return { count: 1 };
  };
  prismaMock.moderationLog.create = async (args) => {
    calls.push(["moderationLog.create", args]);
    return { id: 1, ...args.data };
  };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "7" }, body: { resolutionNote: "  Reviewed and resolved  " } };
  const res = createResponse();
  await adminController.resolveReport(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.report.status, "RESOLVED");
  assert.equal(res.body.report.resolvedByAdminId, 1);
  assert.equal(calls[0][0], "updateMany");
  assert.deepEqual(calls[0][1].where, { id: 7, status: { in: ["OPEN", "UNDER_REVIEW"] } });
  assert.equal(calls[0][1].data.status, "RESOLVED");
  assert.equal(calls[0][1].data.resolutionNote, "Reviewed and resolved");
  assert.equal(calls[1][0], "moderationLog.create");
  assert.equal(calls[1][1].data.actionType, "RESOLVE_REPORT");
  assert.equal(calls[1][1].data.targetType, "REPORT");
  assert.equal(calls[1][1].data.targetId, 7);
  assert.equal(calls[1][1].data.previousStatus, "OPEN");
  assert.equal(calls[1][1].data.newStatus, "RESOLVED");
  assert.equal(calls[1][1].data.adminId, 1);
  assert.equal(calls[1][1].data.reason, "Reviewed and resolved");
});

test("Admin report resolution rejects invalid status transition", async () => {
  prismaMock.report.findUnique = async () => ({ id: 7, status: "RESOLVED" });
  let updateCalled = false;
  let logCalled = false;
  prismaMock.report.update = async () => { updateCalled = true; };
  prismaMock.moderationLog.create = async () => { logCalled = true; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "7" }, body: { resolutionNote: "Done" } };
  const res = createResponse();
  await adminController.resolveReport(req, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "INVALID_TRANSITION");
  assert.equal(updateCalled, false);
  assert.equal(logCalled, false);
});

test("Admin report resolution requires resolution details", async () => {
  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "7" }, body: { resolutionNote: "" } };
  const res = createResponse();
  await adminController.resolveReport(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /resolution details are required/i);
});

test("Transaction failure propagates (no silent success) for report resolution", async () => {
  prismaMock.$transaction = async () => {
    throw new Error("tx failed");
  };

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "7" }, body: { resolutionNote: "Done" } };
  const res = createResponse();
  await adminController.resolveReport(req, res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
});

test("Admin report resolution blocks concurrent status change (no duplicate log)", async () => {
  let findUniqueCalls = 0;
  let logCalled = false;
  prismaMock.report.findUnique = async () => {
    findUniqueCalls += 1;
    if (findUniqueCalls === 1) return { id: 7, status: "OPEN" };
    return { id: 7, status: "RESOLVED" }; // changed concurrently
  };
  prismaMock.report.updateMany = async () => ({ count: 0 });
  prismaMock.moderationLog.create = async () => { logCalled = true; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "7" }, body: { resolutionNote: "Done" } };
  const res = createResponse();
  await adminController.resolveReport(req, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "INVALID_TRANSITION");
  assert.equal(logCalled, false);
});

test("Admin moderation logs listing supports filters and pagination", async () => {
  let capturedFindMany;
  let capturedCount;
  prismaMock.moderationLog.findMany = async (args) => { capturedFindMany = args; return [{ id: 1 }]; };
  prismaMock.moderationLog.count = async (args) => { capturedCount = args; return 1; };
  prismaMock.$transaction = async (arg) => Promise.all(arg);

  const req = { query: { actionType: "RESOLVE_REPORT", targetType: "REPORT", page: "2", pageSize: "5" } };
  const res = createResponse();
  await adminController.listModerationLogs(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.page, 2);
  assert.equal(res.body.pageSize, 5);
  assert.deepEqual(capturedFindMany.where, { actionType: "RESOLVE_REPORT", targetType: "REPORT" });
  assert.equal(capturedFindMany.skip, 5);
  assert.equal(capturedFindMany.take, 5);
  assert.deepEqual(capturedFindMany.orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
  assert.deepEqual(capturedCount.where, { actionType: "RESOLVE_REPORT", targetType: "REPORT" });
  // ensure minimal admin info selection is present
  assert.equal(capturedFindMany.select.admin.select.email, true);
  assert.equal(capturedFindMany.select.admin.select.name, true);
  assert.equal(capturedFindMany.select.admin.select.role, true);
  assert.equal(capturedFindMany.select.admin.select.id, true);
});

test("Admin moderation logs listing rejects invalid action type filter", async () => {
  const req = { query: { actionType: "BAD" } };
  const res = createResponse();
  await adminController.listModerationLogs(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid moderation action type/i);
});

test("Admin moderation logs listing rejects invalid target type filter", async () => {
  const req = { query: { targetType: "BAD" } };
  const res = createResponse();
  await adminController.listModerationLogs(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid moderation target type/i);
});

test("Admin moderation logs listing rejects invalid pagination", async () => {
  const req = { query: { page: "0" } };
  const res = createResponse();
  await adminController.listModerationLogs(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid page number/i);
});

test("Moderation logs endpoint is read-only (no write handlers exported)", () => {
  // controller only exposes listModerationLogs; no create/update/delete handlers
  assert.equal(typeof adminController.listModerationLogs, "function");
  assert.equal(adminController.createModerationLog, undefined);
  assert.equal(adminController.updateModerationLog, undefined);
  assert.equal(adminController.deleteModerationLog, undefined);
});

test("Employer approval creates moderation log in atomic transaction", async () => {
  const calls = [];
  let employerFindCalls = 0;
  prismaMock.employerProfile = {
    findUnique: async () => {
      employerFindCalls += 1;
      if (employerFindCalls === 1) return { id: 9, userId: 42, verificationStatus: "PENDING" };
      return { id: 9, userId: 42, companyName: "Co", companyAddress: "A", companyWebsite: null, registrationNumber: "R1", verificationStatus: "APPROVED", createdAt: new Date(), updatedAt: new Date(), user: { id: 42, name: "E", email: "e@example.com", role: "EMPLOYER", isActive: true } };
    },
    updateMany: async (args) => { calls.push(["updateMany", args]); return { count: 1 }; },
  };
  prismaMock.moderationLog.create = async (args) => { calls.push(["log", args]); return { id: 1 }; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { userId: "42" }, body: { reason: "Verified docs" } };
  const res = createResponse();
  await adminController.approveEmployer(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.changed, true);
  assert.equal(calls[0][0], "updateMany");
  assert.deepEqual(calls[0][1].where, { userId: 42, verificationStatus: "PENDING" });
  assert.equal(calls[1][0], "log");
  assert.equal(calls[1][1].data.actionType, "APPROVE_EMPLOYER");
  assert.equal(calls[1][1].data.targetType, "EMPLOYER");
  assert.equal(calls[1][1].data.targetId, 42); // employer account userId (endpoint identifier)
  assert.equal(calls[1][1].data.previousStatus, "PENDING");
  assert.equal(calls[1][1].data.newStatus, "APPROVED");
  assert.equal(calls[1][1].data.reason, "Verified docs");
  assert.equal(calls[1][1].data.adminId, 1);
});

test("Employer rejection creates moderation log", async () => {
  const calls = [];
  let employerFindCalls = 0;
  prismaMock.employerProfile = {
    findUnique: async () => {
      employerFindCalls += 1;
      if (employerFindCalls === 1) return { id: 9, userId: 42, verificationStatus: "PENDING" };
      return { id: 9, userId: 42, companyName: "Co", companyAddress: "A", companyWebsite: null, registrationNumber: "R1", verificationStatus: "REJECTED", createdAt: new Date(), updatedAt: new Date(), user: { id: 42, name: "E", email: "e@example.com", role: "EMPLOYER", isActive: true } };
    },
    updateMany: async () => { calls.push("updateMany"); return { count: 1 }; },
  };
  prismaMock.moderationLog.create = async (args) => { calls.push(args.data.actionType); return { id: 2 }; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { userId: "42" }, body: {} };
  const res = createResponse();
  await adminController.rejectEmployer(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, ["updateMany", "REJECT_EMPLOYER"]);
});

test("Employer verification no-op does not create moderation log", async () => {
  let logCalled = false;
  prismaMock.employerProfile = {
    findUnique: async () => ({ id: 9, userId: 42, verificationStatus: "APPROVED", companyName: "Co", companyAddress: "A", companyWebsite: null, registrationNumber: "R1", createdAt: new Date(), updatedAt: new Date(), user: { id: 42, name: "E", email: "e@example.com", role: "EMPLOYER", isActive: true } }),
    updateMany: async () => ({ count: 0 }),
  };
  prismaMock.moderationLog.create = async () => { logCalled = true; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { userId: "42" }, body: {} };
  const res = createResponse();
  await adminController.approveEmployer(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.changed, false);
  assert.equal(logCalled, false);
});

test("Internship rejection creates moderation log atomically", async () => {
  const calls = [];
  let internshipFindCalls = 0;
  prismaMock.internship.findUnique = async () => {
    internshipFindCalls += 1;
    if (internshipFindCalls === 1) {
      return { id: 5, title: "T", companyName: "C", location: "X", workType: "REMOTE", noExperienceRequired: true, description: "d", requirements: "r", sourceUrl: "https://x.com", deadline: new Date(FUTURE_DEADLINE), status: "PENDING", createdAt: new Date(), updatedAt: new Date() };
    }
    return { id: 5, title: "T", companyName: "C", location: "X", workType: "REMOTE", noExperienceRequired: true, description: "d", requirements: "r", sourceUrl: "https://x.com", deadline: new Date(FUTURE_DEADLINE), status: "REJECTED", createdAt: new Date(), updatedAt: new Date() };
  };
  prismaMock.internship.updateMany = async (args) => { calls.push(["updateMany", args]); return { count: 1 }; };
  prismaMock.moderationLog.create = async (args) => { calls.push(["log", args]); return { id: 1 }; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "5" }, body: { reason: "Incomplete listing" } };
  const res = createResponse();
  await adminController.rejectInternship(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(calls[0][0], "updateMany");
  assert.deepEqual(calls[0][1].where, { id: 5, status: "PENDING" });
  assert.equal(calls[1][1].data.actionType, "REJECT_INTERNSHIP");
  assert.equal(calls[1][1].data.targetType, "INTERNSHIP");
  assert.equal(calls[1][1].data.targetId, 5);
  assert.equal(calls[1][1].data.previousStatus, "PENDING");
  assert.equal(calls[1][1].data.newStatus, "REJECTED");
  assert.equal(calls[1][1].data.reason, "Incomplete listing");
});

test("Internship closing creates moderation log atomically", async () => {
  const calls = [];
  let internshipFindCalls = 0;
  prismaMock.internship.findUnique = async () => {
    internshipFindCalls += 1;
    if (internshipFindCalls === 1) {
      return { id: 6, status: "APPROVED", deadline: new Date(FUTURE_DEADLINE), title: "T", companyName: "C", location: "X", workType: "REMOTE", noExperienceRequired: true, description: "d", requirements: "r", sourceUrl: "https://x.com", createdAt: new Date(), updatedAt: new Date() };
    }
    return { id: 6, status: "CLOSED", deadline: new Date(FUTURE_DEADLINE), title: "T", companyName: "C", location: "X", workType: "REMOTE", noExperienceRequired: true, description: "d", requirements: "r", sourceUrl: "https://x.com", createdAt: new Date(), updatedAt: new Date() };
  };
  prismaMock.internship.updateMany = async () => ({ count: 1 });
  prismaMock.moderationLog.create = async (args) => { calls.push(args.data); return { id: 1 }; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 2, role: "ADMIN" }, params: { id: "6" }, body: {} };
  const res = createResponse();
  await adminController.closeInternship(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].actionType, "CLOSE_INTERNSHIP");
  assert.equal(calls[0].previousStatus, "APPROVED");
  assert.equal(calls[0].newStatus, "CLOSED");
  assert.equal(calls[0].adminId, 2);
});

test("Blocked internship approval does not update status or create moderation log", async () => {
  let updateCalled = false;
  let logCalled = false;
  prismaMock.internship.findUnique = async () => ({
    id: 5, status: "PENDING", deadline: new Date(FUTURE_DEADLINE),
    title: "T", companyName: "C", location: "X", workType: "REMOTE", noExperienceRequired: true, description: "d", requirements: "r", sourceUrl: "https://x.com", createdAt: new Date(), updatedAt: new Date()
  });
  prismaMock.internship.updateMany = async () => { updateCalled = true; return { count: 1 }; };
  prismaMock.moderationLog.create = async () => { logCalled = true; };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { id: "5" }, body: {} };
  const res = createResponse();
  await adminController.approveInternship(req, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "PUBLICATION_BLOCKED");
  assert.equal(updateCalled, false);
  assert.equal(logCalled, false);
});

test("Failed moderation transaction propagates error (employer approval)", async () => {
  prismaMock.$transaction = async () => { throw new Error("tx failed"); };
  const req = { user: { id: 1, role: "ADMIN" }, params: { userId: "42" }, body: {} };
  const res = createResponse();
  await adminController.approveEmployer(req, res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
});

test("Report submission rejects boolean/array/float/out-of-range internship IDs", async () => {
  for (const internshipId of [true, false, [1], { id: 1 }, 1.2, -1, 0, 2147483648, "1e2", "01a"]) {
    const req = { user: { id: 55, role: "USER" }, body: { internshipId, reason: "bad" } };
    const res = createResponse();
    await reportController.createReport(req, res);
    assert.equal(res.statusCode, 400, `expected 400 for ${String(internshipId)}`);
  }
});

test("Admin report endpoints reject invalid report IDs", async () => {
  for (const id of ["true", "false", "1.2", "-1", "0", "2147483648", "abc"]) {
    const req = { params: { id } };
    const res = createResponse();
    await adminController.getReportById(req, res);
    assert.equal(res.statusCode, 400, `get expected 400 for ${id}`);

    const res2 = createResponse();
    await adminController.resolveReport({ ...req, user: { id: 1 }, body: { resolutionNote: "ok" } }, res2);
    assert.equal(res2.statusCode, 400, `resolve expected 400 for ${id}`);
  }
});

test("Employer verification concurrent conflict returns 409 (not misleading 200)", async () => {
  let employerFindCalls = 0;
  prismaMock.employerProfile = {
    findUnique: async () => {
      employerFindCalls += 1;
      if (employerFindCalls === 1) return { id: 9, userId: 42, verificationStatus: "PENDING" };
      // after failed conditional update, another admin already rejected it
      return { id: 9, userId: 42, companyName: "Co", companyAddress: "A", companyWebsite: null, registrationNumber: "R1", verificationStatus: "REJECTED", createdAt: new Date(), updatedAt: new Date(), user: { id: 42, name: "E", email: "e@example.com", role: "EMPLOYER", isActive: true } };
    },
    updateMany: async () => ({ count: 0 }),
  };
  prismaMock.moderationLog.create = async () => { throw new Error("should not log"); };
  prismaMock.$queryRaw = async () => [{ id: 9 }];
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  const req = { user: { id: 1, role: "ADMIN" }, params: { userId: "42" }, body: {} };
  const res = createResponse();
  await adminController.approveEmployer(req, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "CONFLICT");
  assert.equal(res.body.employer.verificationStatus, "REJECTED");
});

test("Dashboard stats include draft/deactivated counts and discovery-eligible active internships", async () => {
  // mock prisma methods used by getDashboardStats
  const now = new Date("2026-01-15T00:00:00Z");
  prismaMock.user = { count: async () => 10, groupBy: async () => [{ role: "USER", _count: { _all: 7 } }, { role: "EMPLOYER", _count: { _all: 2 } }, { role: "ADMIN", _count: { _all: 1 } }] };
  prismaMock.employerProfile = {
    count: async () => 3,
    groupBy: async () => [
      { verificationStatus: "PENDING", _count: { _all: 1 } },
      { verificationStatus: "APPROVED", _count: { _all: 1 } },
      { verificationStatus: "DEACTIVATED", _count: { _all: 1 } },
    ],
  };
  let internshipCountCalls = 0;
  let activeWhere = null;
  prismaMock.internship.count = async (args) => {
    internshipCountCalls += 1;
    if (args && args.where && args.where.status === "APPROVED" && args.where.deadline) {
      activeWhere = args.where;
      return 3; // active
    }
    return 8; // total
  };
  prismaMock.internship.groupBy = async () => [
    { status: "APPROVED", _count: { _all: 4 } },
    { status: "PENDING", _count: { _all: 2 } },
    { status: "DRAFT", _count: { _all: 5 } },
  ];
  prismaMock.bookmark = { count: async () => 5 };
  prismaMock.report.count = async () => 6;
  prismaMock.report.groupBy = async () => [{ status: "OPEN", _count: { _all: 2 } }, { status: "RESOLVED", _count: { _all: 4 } }];
  prismaMock.$transaction = async (arg) => { if (typeof arg === "function") return arg(prismaMock); return Promise.all(arg); };

  const stats = await adminService.getDashboardStats(now);

  assert.equal(stats.internships.total, 8);
  assert.equal(stats.internships.active, 3);
  assert.equal(internshipCountCalls, 2);
  assert.deepEqual(activeWhere.status, "APPROVED");
  assert.deepEqual(activeWhere.deadline, { gt: now });
  assert.deepEqual(activeWhere.OR, [
    { employerId: null },
    { employer: { is: { verificationStatus: "APPROVED" } } },
  ]);
  assert.equal(stats.internships.byStatus.APPROVED, 4);
  assert.equal(stats.internships.byStatus.PENDING, 2);
  assert.equal(stats.internships.byStatus.DRAFT, 5);
  assert.notEqual(stats.internships.active, 5);
  assert.equal(stats.employers.byVerificationStatus.DEACTIVATED, 1);
  assert.equal(stats.reports.total, 6);
  assert.deepEqual(stats.reports.byStatus, { OPEN: 2, UNDER_REVIEW: 0, RESOLVED: 4, DISMISSED: 0 });
  // preserved fields
  assert.equal(stats.users.total, 10);
  assert.equal(stats.bookmarks.total, 5);
});

test("Admin internship list excludes private drafts and does not read an explicit DRAFT filter", async () => {
  let listArgs = null;
  prismaMock.internship.findMany = async (args) => {
    listArgs = args;
    return [];
  };

  await adminService.listInternships();

  assert.deepEqual(listArgs.where, { status: { not: "DRAFT" } });
  assert.equal(listArgs.select.version, true);
  assert.equal(listArgs.select.employerId, true);

  let findManyCalls = 0;
  prismaMock.internship.findMany = async () => {
    findManyCalls += 1;
    return [];
  };
  const res = createResponse();
  await adminController.listInternships({ query: { status: "DRAFT" } }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, adminService.PRIVATE_DRAFT_ACCESS_BLOCKED);
  assert.equal(res.body.internships, undefined);
  assert.equal(findManyCalls, 0);
});

function reviewRow() {
  return {
    id: 5, version: 4, status: "PENDING", employerId: 9,
    title: "Developer", companyName: "Snapshot", location: "Yangon", workType: "ONSITE",
    description: "Build tools", requirements: "JS", noExperienceRequired: true,
    deadline: new Date(FUTURE_DEADLINE),
    employer: {
      id: 9, companyName: "Current name", verificationStatus: "APPROVED",
      registrationNumber: "private", user: { id: 42, role: "EMPLOYER", isActive: true, email: "private" },
    },
  };
}

test("APR: review list exposes minimal eligibility, keeps snapshot and separates publication", async () => {
  let selection;
  prismaMock.internship.findMany = async ({ select }) => {
    selection = select;
    return [reviewRow(), { ...reviewRow(), id: 6, employerId: null, employer: null }];
  };
  const res = createResponse();
  await adminController.listInternships({ query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(selection.employer.select, {
    id: true, companyName: true, verificationStatus: true,
    user: { select: { role: true, isActive: true } },
  });
  const [owned, unlinked] = res.body.internships;
  assert.equal(owned.version, 4);
  assert.equal(owned.companyName, "Snapshot");
  assert.deepEqual(owned.employer, {
    id: 9, companyName: "Current name", verificationStatus: "APPROVED", accountActive: true,
  });
  assert.deepEqual(owned.approvalEligibility, { eligible: true, code: null });
  assert.equal(owned.publicationAvailable, false);
  assert.equal(unlinked.employer, null);
  assert.deepEqual(unlinked.approvalEligibility, { eligible: false, code: "PUBLICATION_BLOCKED" });
  assert.equal(unlinked.publicationAvailable, false);
});

test("APR: eligible owned internship remains blocked on the live path without writes or logs", async () => {
  prismaMock.internship.findUnique = async () => reviewRow();
  prismaMock.internship.updateMany = async () => assert.fail("unexpected approval");
  prismaMock.moderationLog.create = async () => assert.fail("unexpected audit");
  const res = createResponse();
  await adminController.approveInternship({ user: { id: 1 }, params: { id: "5" }, body: { version: 4 } }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "PUBLICATION_BLOCKED");
  assert.deepEqual(res.body.internship, { status: "PENDING" });
});

for (const status of ["DRAFT", "APPROVED"]) {
  test(`APR: lost rejection race against ${status} returns only safe metadata`, async () => {
    let reads = 0;
    prismaMock.internship.findUnique = async () => ++reads === 1 ? reviewRow() : {
      ...reviewRow(), status, title: "Private replacement", version: 5,
    };
    prismaMock.internship.updateMany = async () => ({ count: 0 });
    prismaMock.moderationLog.create = async () => assert.fail("conflict cannot log");
    const res = createResponse();
    await adminController.rejectInternship({ user: { id: 1 }, params: { id: "5" }, body: {} }, res);
    assert.equal(res.statusCode, status === "DRAFT" ? 403 : 409);
    assert.equal(res.body.code, status === "DRAFT" ? "PRIVATE_DRAFT_ACCESS_BLOCKED" : "INVALID_TRANSITION");
    assert.deepEqual(Object.keys(res.body).sort(), ["code", "message", "success"]);
    assert.doesNotMatch(JSON.stringify(res.body), /Private replacement/);
  });
}

function withdrawnReport() {
  return {
    id: 7, internshipId: 5, reason: "Original report", status: "OPEN",
    internship: { id: 5, status: "DRAFT", title: "Private edit", companyName: "Private name",
      sourceUrl: "https://private.example", location: "Private location" },
  };
}

test("APR: report list preserves history and pagination but hides withdrawn internship", async () => {
  const visible = { ...withdrawnReport(), id: 8, internship: { id: 6, status: "CLOSED", title: "Visible" } };
  prismaMock.report.findMany = async () => [withdrawnReport(), visible];
  prismaMock.report.count = async () => 2;
  const res = createResponse();
  await adminController.listReports({ query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.total, 2);
  assert.deepEqual(res.body.items, [{ ...withdrawnReport(), internship: null }, visible]);
});

test("APR: existing report detail hides the listing after withdrawal", async () => {
  const row = withdrawnReport();
  row.internship.status = "PENDING";
  prismaMock.report.findUnique = async () => row;
  assert.equal((await reportService.getReportById(7)).internship.id, 5);
  row.internship.status = "DRAFT";
  const res = createResponse();
  await adminController.getReportById({ params: { id: "7" } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.report, { ...withdrawnReport(), internship: null });
});

test("APR: resolving a report still logs the decision without exposing a withdrawn draft", async () => {
  let resolved = false;
  const logs = [];
  prismaMock.report.findUnique = async () => resolved
    ? { ...withdrawnReport(), status: "RESOLVED", resolutionNote: "Reviewed" }
    : { id: 7, status: "OPEN" };
  prismaMock.report.updateMany = async () => { resolved = true; return { count: 1 }; };
  prismaMock.moderationLog.create = async ({ data }) => logs.push(data);
  const res = createResponse();
  await adminController.resolveReport({
    params: { id: "7" }, user: { id: 1 }, body: { resolutionNote: "Reviewed" },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actionType, "RESOLVE_REPORT");
  assert.deepEqual(res.body.report, {
    ...withdrawnReport(), status: "RESOLVED", resolutionNote: "Reviewed", internship: null,
  });
});

test("Curated duplicate detection never searches private drafts", async () => {
  let where = null;
  prismaMock.internship.findMany = async (args) => {
    where = args.where;
    return [];
  };

  await adminService.findDuplicateCuratedInternship({
    title: "Frontend Intern",
    companyName: "Example Co",
    sourceUrl: "https://example.com/jobs/frontend-intern",
  });

  assert.deepEqual(where, {
    sourceUrl: "https://example.com/jobs/frontend-intern",
    status: { not: "DRAFT" },
  });
});

test("Admin moderation of a private draft is blocked without exposing draft contents", async () => {
  let updateCalled = false;
  let logCalled = false;
  prismaMock.internship.findUnique = async () => ({
    id: 5,
    status: "DRAFT",
    title: "Secret draft title",
    description: "Private draft description",
    requirements: "Private requirements",
    sourceUrl: "https://private.example/job",
    deadline: new Date(FUTURE_DEADLINE),
    employerId: 9,
    version: 1,
  });
  prismaMock.internship.updateMany = async () => {
    updateCalled = true;
    return { count: 1 };
  };
  prismaMock.moderationLog.create = async () => {
    logCalled = true;
    return { id: 1 };
  };
  prismaMock.$transaction = async (fn) => fn(prismaMock);

  for (const handler of [
    adminController.approveInternship,
    adminController.rejectInternship,
    adminController.closeInternship,
  ]) {
    const res = createResponse();
    await handler({ user: { id: 1 }, params: { id: "5" }, body: {} }, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, adminService.PRIVATE_DRAFT_ACCESS_BLOCKED);
    assert.equal(res.body.internship, undefined);
    assert.equal(JSON.stringify(res.body).includes("Secret draft title"), false);
    assert.equal(JSON.stringify(res.body).includes("Private draft description"), false);
    assert.equal(JSON.stringify(res.body).includes("https://private.example/job"), false);
  }

  assert.equal(updateCalled, false);
  assert.equal(logCalled, false);
});

test("Employer verification filter accepts DEACTIVATED as a read-only filter", async () => {
  let findArgs = null;
  prismaMock.employerProfile = {
    findMany: async (args) => {
      findArgs = args;
      return [];
    },
  };

  const res = createResponse();
  await adminController.listEmployers({ query: { status: "DEACTIVATED" } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(findArgs.where, { verificationStatus: "DEACTIVATED" });
  assert.deepEqual(res.body.employers, []);
});

test("Ordinary employer approve/reject cannot reactivate a DEACTIVATED employer", async () => {
  for (const handler of [adminController.approveEmployer, adminController.rejectEmployer]) {
    let updateCalled = false;
    let logCalled = false;
    prismaMock.employerProfile = {
      findUnique: async () => ({ id: 9, userId: 42, verificationStatus: "DEACTIVATED" }),
      updateMany: async () => {
        updateCalled = true;
        return { count: 1 };
      },
    };
    prismaMock.moderationLog.create = async () => {
      logCalled = true;
      return { id: 1 };
    };
    prismaMock.$queryRaw = async () => [{ id: 9 }];
    prismaMock.$transaction = async (fn) => fn(prismaMock);

    const res = createResponse();
    await handler({ user: { id: 1 }, params: { userId: "42" }, body: {} }, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, adminService.DEACTIVATED_TRANSITION_BLOCKED);
    assert.equal(updateCalled, false);
    assert.equal(logCalled, false);
  }
});

function historyClient(t, findUnique) {
  const express = require("express");
  const jwt = require("jsonwebtoken");
  const request = require("supertest");
  const app = express();
  app.use("/api/admin", require("../src/routes/admin.routes"));
  const previous = { session: prismaMock.session, employerProfile: prismaMock.employerProfile };
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = require("node:crypto").randomBytes(48).toString("hex");
  t.after(() => {
    Object.assign(prismaMock, previous);
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  prismaMock.employerProfile = { findUnique };
  prismaMock.session = {
    findFirst: async ({ where }) => ({
      id: where.id,
      user: { id: where.userId, isActive: where.userId !== 4,
        role: { 1: "ADMIN", 2: "USER", 3: "EMPLOYER", 4: "ADMIN" }[where.userId] },
    }),
  };
  return (path = "42/history", actor = 1, method = "get") => {
    const req = request(app)[method](`/api/admin/employers/${path}`);
    if (!actor) return req;
    const token = jwt.sign({ userId: actor, sessionId: "history-test" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    return req.auth(token, { type: "bearer" });
  };
}

test("CO-09: company audit history is admin-only and has no mutation handlers", async t => {
  const read = historyClient(t, async () => assert.fail("unauthorized query"));
  for (const [actor, status] of [[0, 401], [2, 403], [3, 403], [4, 401]]) {
    await read("42/history", actor).expect(status);
  }
  for (const method of ["post", "put", "patch", "delete"]) {
    await read("42/history", 1, method).expect(404);
  }
});

test("CO-09: invalid IDs, ambiguous parameters and unbounded pages fail before reading history", async t => {
  const read = historyClient(t, async () => assert.fail("invalid query"));
  for (const id of ["0", "-1", "1.5", "01", "NaN", "2147483648"]) {
    await read(`${id}/history`).expect(400);
  }
  for (const query of ["page=0", "page=100001", "pageSize=51", "pageSize=0", "page=1&page=2", "employerId=9"]) {
    await read(`42/history?${query}`).expect(400);
  }
});

test("CO-09: distinguish missing employer from an existing company with no changes", async t => {
  const read = historyClient(t, async ({ where }) => where.userId === 42
    ? { _count: { auditLog: 0 }, auditLog: [] } : null);
  await read("9/history").expect(404);
  const { body } = await read().expect(200).expect("Cache-Control", "no-store");
  assert.deepEqual(body, { success: true, page: 1, pageSize: 10, total: 0, items: [] });
});

test("CO-09: page by account's profile, newest timestamp then ID, only safe actor and field data", async t => {
  const createdAt = "2026-12-21T08:00:00.000Z";
  const companyName = { from: "Old Co", to: "New Co" };
  const verificationStatus = { from: "REJECTED", to: "PENDING" };
  const hidden = { from: "private", to: "private replacement" };
  let query;
  const read = historyClient(t, async args => {
    query = args;
    return {
      id: 9, user: { email: "private" }, _count: { auditLog: 5 },
      auditLog: [
        { id: 8, employerId: 9, actorId: 42, createdAt, token: "private", changes: {
          companyName: { ...companyName, session: "private" }, contactName: hidden, registrationNumber: hidden,
          passwordHash: hidden, email: hidden, session: hidden, cv: hidden, document: hidden,
          companyWebsite: { from: "https://company.test", to: "https://company.test/cv?token=private" },
          companyAddress: { from: "Yangon", to: { token: "private" } },
        } },
        { id: 7, actorId: 42, createdAt, changes: { verificationStatus } },
      ],
    };
  });
  const { body } = await read("42/history?page=2&pageSize=2").expect(200);
  assert.deepEqual(query.where, { userId: 42 });
  assert.deepEqual(query.select.auditLog.orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
  assert.equal(query.select.auditLog.skip, 2);
  assert.equal(query.select.auditLog.take, 2);
  assert.deepEqual(body, { success: true, page: 2, pageSize: 2, total: 5, items: [
    { id: 8, actorId: 42, createdAt, changes: [
      { field: "companyName", ...companyName }, { field: "companyAddress", redacted: true },
      { field: "companyWebsite", redacted: true }, { field: "contactName", redacted: true },
      { field: "registrationNumber", redacted: true },
    ] },
    { id: 7, actorId: 42, createdAt, changes: [{ field: "verificationStatus", ...verificationStatus }] },
  ] });
});

test("CO-09: malformed JSON, credential URLs and unsupported status values are not returned", async t => {
  const read = historyClient(t, async () => ({
    _count: { auditLog: 4 },
    auditLog: [null, ["private"], { companyName: { value: "private" } }, {
      companyWebsite: { from: "https://private@example.test", to: "https://example.test" },
      verificationStatus: { from: "private", to: "PENDING" },
    }].map((changes, id) => ({ id, changes, actorId: 42, createdAt: new Date() })),
  }));
  const { body } = await read().expect(200);
  assert.doesNotMatch(JSON.stringify(body), /private/);
  assert.deepEqual(body.items.map(item => item.changes.length), [0, 0, 0, 2]);
});

test("CO-09: history failures never expose internal errors", async t => {
  t.mock.method(console, "error", () => {});
  const read = historyClient(t, async () => { throw new Error("private query details"); });
  const { body } = await read().expect(500);
  assert.equal(body.success, false);
  assert.doesNotMatch(JSON.stringify(body), /private/);
});

test("HTTP integration: admin moderation-logs route enforces real auth/role (mocked DB)", async () => {
  const express = require("express");
  const jwt = require("jsonwebtoken");
  const adminRoutes = require("../src/routes/admin.routes");

  // Ensure secret exists for this test only (do not log/read .env values).
  const prevSecret = process.env.JWT_SECRET;
  if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "test-secret-person5";

  // mock DB response for the actual route handler
  prismaMock.moderationLog.findMany = async () => [];
  prismaMock.moderationLog.count = async () => 0;
  prismaMock.$transaction = async (arg) => { if (typeof arg === "function") return arg(prismaMock); return Promise.all(arg); };
  prismaMock.session = {
    findFirst: async ({ where }) => {
      if (where.userId === 55) {
        return { id: where.id, expiresAt: new Date(Date.now() + 3600000), user: { id: 55, name: "U", email: "u@example.com", role: "USER", isActive: true, employerProfile: null } };
      }
      if (where.userId === 1) {
        return { id: where.id, expiresAt: new Date(Date.now() + 3600000), user: { id: 1, name: "A", email: "a@example.com", role: "ADMIN", isActive: true, employerProfile: null } };
      }
      return null;
    },
  };

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // unauthenticated
    const noAuth = await fetch(`${base}/api/admin/moderation-logs`);
    assert.equal(noAuth.status, 401);

    // wrong role
    const userToken = jwt.sign({ userId: 55, sessionId: "sess-user", role: "USER" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const wrongRole = await fetch(`${base}/api/admin/moderation-logs`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(wrongRole.status, 403);

    // admin role passes auth/role and reaches handler (DB mocked)
    const adminToken = jwt.sign({ userId: 1, sessionId: "sess-admin", role: "ADMIN" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const ok = await fetch(`${base}/api/admin/moderation-logs?page=1&pageSize=5`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const body = await ok.json();
    assert.equal(ok.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.items, []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test("Duplicate report race is mapped to DUPLICATE_REPORT when DB unique constraint fires (P2002)", async () => {
  prismaMock.internship.findUnique = async () => ({ id: 10 });
  let findFirstCalls = 0;
  prismaMock.report.findFirst = async () => {
    findFirstCalls += 1;
    if (findFirstCalls === 1) return null; // app-level check misses race
    return { id: 99, status: "OPEN" }; // conflicting row after P2002
  };
  prismaMock.report.create = async () => {
    const err = new Error("Unique constraint failed");
    err.code = "P2002";
    throw err;
  };

  const req = { user: { id: 55, role: "USER" }, body: { internshipId: 10, reason: "Race" } };
  const res = createResponse();
  await reportController.createReport(req, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /already reported/i);
});

test("Admin moderation logs listing returns 500 when query fails", async () => {
  const orig = console.error;
  console.error = () => {};
  try {
    prismaMock.moderationLog.findMany = async () => { throw new Error("DB unavailable"); };
    prismaMock.$transaction = async (arg) => Promise.all(arg);

    const req = { query: {} };
    const res = createResponse();
    await adminController.listModerationLogs(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, "Internal server error");
  } finally {
    console.error = orig;
  }
});

test("Admin dashboard stats returns 500 when report stats query fails (migration/dependency failure)", async () => {
  const orig = console.error;
  console.error = () => {};
  try {
    // Simulate missing Report table / report query failure.
    prismaMock.user = { count: async () => 1, groupBy: async () => [] };
    prismaMock.employerProfile = { count: async () => 0, groupBy: async () => [] };
    prismaMock.internship = { count: async () => 0, groupBy: async () => [] };
    prismaMock.bookmark = { count: async () => 0 };
    prismaMock.report.count = async () => { throw new Error("relation \"Report\" does not exist"); };
    prismaMock.report.groupBy = async () => [];
    prismaMock.$transaction = async (arg) => Promise.all(arg);

    const req = {};
    const res = createResponse();
    await adminController.getDashboardStats(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, "Internal server error");
  } finally {
    console.error = orig;
  }
});
