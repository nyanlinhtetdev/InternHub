const { test } = require("node:test");
const assert = require("node:assert/strict");

require("dotenv").config();

const { authorizeRoles } = require("../src/middleware/role.middleware");
const adminController = require("../src/controllers/admin.controller");
const adminService = require("../src/services/admin.service");
const {
  evaluateEmployerApproval,
  evaluateReviewedTransition,
  validateModerationRequest,
} = require("../src/services/adminInternshipPolicy");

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

const NOW = new Date("2026-01-15T00:00:00.000Z");
const FUTURE_DEADLINE = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
const PAST_DEADLINE = new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString();

function submittedListing(overrides = {}) {
  return {
    id: 150, version: 4, status: "PENDING", employerId: 9,
    companyName: "Submitted name", title: "Developer", location: "Yangon",
    description: "Build features", requirements: "JavaScript", workType: "REMOTE",
    deadline: new Date(FUTURE_DEADLINE), noExperienceRequired: true,
    employer: {
      id: 9, companyName: "Renamed company", verificationStatus: "APPROVED",
      user: { id: 42, role: "EMPLOYER", isActive: true },
    },
    ...overrides,
  };
}

const eligible = { eligible: true, code: null };

test("APR: verified profile ID (not account ID) qualifies without curated fields or snapshot changes", () => {
  const row = submittedListing();
  const before = structuredClone(row);
  assert.deepEqual(evaluateEmployerApproval(row, 4, NOW), eligible);
  assert.deepEqual(row, before);
  assert.deepEqual(evaluateReviewedTransition(row, "APPROVE", 4, NOW), eligible);
  assert.equal(adminService.evaluateInternshipModeration(row, "APPROVE", NOW).code, "PUBLICATION_BLOCKED");
});

for (const [name, changes, code] of [
  ["missing owner", { employerId: null }, "PUBLICATION_BLOCKED"],
  ["missing profile", { employer: null }, "PUBLICATION_BLOCKED"],
  ["account ID used as profile ID", { employerId: 42 }, "PUBLICATION_BLOCKED"],
  ["draft", { status: "DRAFT" }, "PRIVATE_DRAFT_ACCESS_BLOCKED"],
  ["elapsed deadline", { deadline: new Date(PAST_DEADLINE) }, "EXPIRED"],
  ["deadline at decision", { deadline: NOW }, "EXPIRED"],
  ["absent deadline", { deadline: null }, "INCOMPLETE_LISTING"],
  ["invalid deadline", { deadline: new Date(NaN) }, "INCOMPLETE_LISTING"],
  ["unsupported work type", { workType: "HYBRID" }, "INCOMPLETE_LISTING"],
  ["experience required", { noExperienceRequired: false }, "POSTING_POLICY_VIOLATION"],
  ["non-boolean experience policy", { noExperienceRequired: "true" }, "POSTING_POLICY_VIOLATION"],
]) {
  test(`APR: blocks ${name} without echoing the listing`, () => {
    assert.deepEqual(evaluateEmployerApproval(submittedListing(changes), 4, NOW), { eligible: false, code });
  });
}

test("APR: missing internship and all non-pending states fail closed", () => {
  assert.equal(evaluateEmployerApproval(null, 4, NOW).code, "NOT_FOUND");
  for (const status of ["APPROVED", "CLOSED", "REJECTED", "REMOVED"]) {
    assert.equal(evaluateEmployerApproval(submittedListing({ status }), 4, NOW).code, "INVALID_TRANSITION");
  }
});

for (const status of ["PENDING", "REJECTED", "DEACTIVATED"]) {
  test(`APR: ${status} employer cannot qualify`, () => {
    const row = submittedListing();
    row.employer.verificationStatus = status;
    assert.equal(evaluateEmployerApproval(row, 4, NOW).code, "EMPLOYER_NOT_APPROVED");
  });
}

test("APR: requires an existing active EMPLOYER account", () => {
  const row = submittedListing();
  for (const user of [null, { role: "USER", isActive: true }, { role: "ADMIN", isActive: true }]) {
    row.employer.user = user;
    assert.equal(evaluateEmployerApproval(row, 4, NOW).code, "PUBLICATION_BLOCKED");
  }
  row.employer.user = { role: "EMPLOYER", isActive: false };
  assert.equal(evaluateEmployerApproval(row, 4, NOW).code, "EMPLOYER_INACTIVE");
});

test("APR: every required text field must contain non-whitespace text", () => {
  for (const key of ["title", "companyName", "location", "description", "requirements"]) {
    for (const value of [undefined, null, " \t\n", 1]) {
      const row = submittedListing({ [key]: value });
      assert.equal(evaluateEmployerApproval(row, 4, NOW).code, "INCOMPLETE_LISTING", key);
    }
  }
});

test("APR: request and approval require an explicit positive PostgreSQL Int version", () => {
  for (const version of [undefined, null, 0, -1, 1.5, true, "4", [4], NaN, Infinity, 2147483648]) {
    assert.equal(validateModerationRequest({ version }).code, "INVALID_VERSION");
    assert.equal(evaluateEmployerApproval(submittedListing(), version, NOW).code, "INVALID_VERSION");
  }
  for (const version of [1, 2147483647]) {
    assert.deepEqual(validateModerationRequest({ version }), { ok: true, version, reason: null });
  }
});

test("APR: review contract validates trimmed reasons and rejects client-controlled fields", () => {
  const parse = (body) => validateModerationRequest(body);
  assert.deepEqual(parse({ version: 4, reason: " Reviewed listing. " }),
    { ok: true, version: 4, reason: "Reviewed listing." });
  for (const reason of [null, "", "   "]) assert.equal(parse({ version: 4, reason }).reason, null);
  assert.equal(parse({ version: 4, reason: "a".repeat(1000) }).ok, true);
  for (const reason of [false, 12, [], "a".repeat(1001)]) {
    assert.equal(parse({ version: 4, reason }).code, "VALIDATION_ERROR");
  }
  for (const key of ["adminId", "employerId", "status", "verificationStatus", "eligible", "title"]) {
    assert.equal(parse({ version: 4, [key]: 1 }).code, "VALIDATION_ERROR");
  }
  for (const body of [undefined, null, [], "4"]) assert.equal(parse(body).ok, false);
});

test("APR: all reviewed decisions reject missing and stale versions, including resubmission", () => {
  for (const action of ["APPROVE", "REJECT", "CLOSE"]) {
    const row = submittedListing({ status: action === "CLOSE" ? "APPROVED" : "PENDING" });
    assert.equal(evaluateReviewedTransition(row, action, undefined, NOW).code, "INVALID_VERSION");
    assert.equal(evaluateReviewedTransition(row, action, 2, NOW).code, "VERSION_CONFLICT");
    assert.deepEqual(evaluateReviewedTransition(row, action, 4, NOW), eligible);
    row.status = "DRAFT";
    assert.equal(evaluateReviewedTransition(row, action, 2, NOW).code, "PRIVATE_DRAFT_ACCESS_BLOCKED");
  }
});

test("APR: defensive rejection and closing use state and version, not publication eligibility", () => {
  const row = submittedListing({ deadline: new Date(PAST_DEADLINE) });
  row.employer.verificationStatus = "REJECTED";
  assert.deepEqual(evaluateReviewedTransition(row, "REJECT", 4, NOW), eligible);
  assert.equal(evaluateReviewedTransition(row, "CLOSE", 4, NOW).code, "INVALID_TRANSITION");
  row.status = "APPROVED";
  assert.deepEqual(evaluateReviewedTransition(row, "CLOSE", 4, NOW), eligible);
  assert.deepEqual(evaluateReviewedTransition(row, "REMOVE", 4, NOW), eligible);
  assert.equal(evaluateReviewedTransition(row, "REJECT", 4, NOW).code, "INVALID_TRANSITION");
});

function validCuratedPayload(overrides = {}) {
  return {
    title: "Frontend Intern",
    companyName: "Example Co",
    location: "Yangon",
    workType: "ONSITE",
    noExperienceRequired: true,
    description: "Assist with frontend tasks.",
    requirements: "Basic HTML/CSS knowledge.",
    sourceUrl: "https://example.com/jobs/frontend-intern",
    applicationLinkOrContact: "https://example.com/apply",
    deadline: FUTURE_DEADLINE,
    ...overrides,
  };
}

test("Admin can access admin-only routes", () => {
  const req = { user: { role: "ADMIN" } };
  const res = createResponse();
  let allowed = false;

  authorizeRoles("ADMIN")(req, res, () => {
    allowed = true;
  });

  assert.equal(allowed, true);
});

for (const role of ["USER", "EMPLOYER"]) {
  test(`${role} cannot access admin-only routes`, () => {
    const req = { user: { role } };
    const res = createResponse();
    let allowed = false;

    authorizeRoles("ADMIN")(req, res, () => {
      allowed = true;
    });

    assert.equal(allowed, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
  });
}

test("Guest cannot access admin-only routes", () => {
  const req = {};
  const res = createResponse();

  authorizeRoles("ADMIN")(req, res, () => {
    assert.fail("Guest access should be rejected");
  });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
});

test("Admin employer list rejects invalid verification status filter", async () => {
  const req = { query: { status: "INVALID" } };
  const res = createResponse();

  await adminController.listEmployers(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /invalid verification status/i);
});

for (const [name, handler] of [
  ["approve", adminController.approveEmployer],
  ["reject", adminController.rejectEmployer],
]) {
  test(`Admin employer ${name} rejects invalid user ID`, async () => {
    const req = { params: { userId: "abc" } };
    const res = createResponse();

    await handler(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /invalid employer user id/i);
  });
}

test("Admin internship list rejects invalid status filter", async () => {
  const req = { query: { status: "INVALID" } };
  const res = createResponse();

  await adminController.listInternships(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /invalid internship status/i);
});

test("Admin status registries recognize DRAFT and DEACTIVATED without enabling new workflows", () => {
  assert.equal(adminService.INTERNSHIP_STATUSES.includes("DRAFT"), true);
  assert.equal(adminService.VERIFICATION_STATUSES.includes("DEACTIVATED"), true);
  assert.equal(adminService.VERIFICATION_STATUSES.includes("DEACTIVATED_BY_ADMIN"), false);
});

test("Admin internship DRAFT filter is recognized but blocked without draft access policy", async () => {
  const req = { query: { status: "DRAFT" } };
  const res = createResponse();

  await adminController.listInternships(req, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, adminService.PRIVATE_DRAFT_ACCESS_BLOCKED);
  assert.equal(res.body.internships, undefined);
});

for (const [name, handler] of [
  ["approve", adminController.approveInternship],
  ["reject", adminController.rejectInternship],
  ["close", adminController.closeInternship],
]) {
  test(`Admin internship ${name} rejects invalid internship ID`, async () => {
    const req = { params: { id: "0" } };
    const res = createResponse();

    await handler(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /invalid internship id/i);
  });
}

for (const action of ["APPROVE", "REJECT", "CLOSE"]) {
  test(`Internship moderation blocks ${action.toLowerCase()} of a private draft without exposing contents`, () => {
    const draft = {
      id: 7,
      status: "DRAFT",
      deadline: new Date(FUTURE_DEADLINE),
      title: "Secret draft title",
      description: "Private draft description",
      requirements: "Private requirements",
      sourceUrl: "https://private.example/job",
      employerId: 9,
      version: 1,
    };

    const result = adminService.evaluateInternshipModeration(draft, action, NOW);
    const serialized = JSON.stringify(result);

    assert.equal(result.ok, false);
    assert.equal(result.code, adminService.PRIVATE_DRAFT_ACCESS_BLOCKED);
    assert.equal(result.internship, undefined);
    assert.equal(serialized.includes("Secret draft title"), false);
    assert.equal(serialized.includes("Private draft description"), false);
    assert.equal(serialized.includes("https://private.example/job"), false);
  });
}

test("Internship moderation blocks approval when ownership/verification cannot be enforced", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date(FUTURE_DEADLINE) },
    "APPROVE",
    NOW
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "PUBLICATION_BLOCKED");
});

test("Internship moderation blocks approving an expired internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date(PAST_DEADLINE) },
    "APPROVE",
    NOW
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "EXPIRED");
});

test("Internship moderation blocks approving a non-pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "CLOSED", deadline: new Date(FUTURE_DEADLINE) },
    "APPROVE",
    NOW
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Internship moderation allows rejecting a pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date(FUTURE_DEADLINE) },
    "REJECT",
    NOW
  );

  assert.equal(result.ok, true);
  assert.equal(result.nextStatus, "REJECTED");
});

test("Internship moderation blocks rejecting a non-pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "APPROVED", deadline: new Date(FUTURE_DEADLINE) },
    "REJECT",
    NOW
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Internship moderation allows closing an approved internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "APPROVED", deadline: new Date(FUTURE_DEADLINE) },
    "CLOSE",
    NOW
  );

  assert.equal(result.ok, true);
  assert.equal(result.nextStatus, "CLOSED");
});

test("Internship moderation blocks closing a non-approved internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date(FUTURE_DEADLINE) },
    "CLOSE",
    NOW
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Curated internship validation rejects missing source URL", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ sourceUrl: "" }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /sourceUrl is required/i);
});

test("Curated internship validation rejects invalid source URL", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ sourceUrl: "not-a-url" }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /valid http\(s\) url/i);
});

test("Curated internship validation rejects invalid deadline", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ deadline: "not-a-date" }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /valid date/i);
});

test("Curated internship validation rejects expired deadline", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ deadline: PAST_DEADLINE }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /future/i);
});

test("Curated internship validation rejects missing required fields", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ title: "   " }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /title is required/i);
});

test("Curated internship validation rejects invalid external application link/contact", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "x" }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /applicationLinkOrContact/i);
});

test("Curated internship validation rejects fee-related fields", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationFee: 5000 }),
    NOW
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /fees are not allowed/i);
});

test("Curated internship duplicate detection matches normalized title/company/source URL", () => {
  const payload = validCuratedPayload();
  const existing = {
    title: " frontend   intern ",
    companyName: "EXAMPLE CO",
    sourceUrl: payload.sourceUrl,
  };

  assert.equal(adminService.matchesCuratedDuplicate(payload, existing), true);
  assert.equal(
    adminService.matchesCuratedDuplicate(
      validCuratedPayload({ sourceUrl: "https://example.com/other" }),
      existing
    ),
    false
  );
});

test("Curated internship creation is blocked when required schema fields are missing", async t => {
  const db = require("../src/config/prisma");
  const original = db.$transaction;
  t.after(() => { db.$transaction = original; });
  db.$transaction = async fn => fn({
    $queryRaw: async () => [{ id: 7 }],
    $executeRaw: async () => 1,
    internship: { findMany: async () => [], create: async () => {
      throw Object.assign(new Error("missing column"), { code: "P2022" });
    } },
  });
  const result = await adminService.createCuratedInternship(validCuratedPayload({ deadline: "2099-01-01T00:00:00Z" }), 7);

  assert.equal(result.ok, false);
  assert.equal(result.code, "SCHEMA_BLOCKED");
  assert.match(result.message, /migration is required/i);
});

test("Curated internship creation rejects duplicates before creation", async t => {
  const db = require("../src/config/prisma");
  const original = db.$transaction;
  t.after(() => { db.$transaction = original; });
  db.$transaction = async fn => fn({
    $queryRaw: async () => [{ id: 7 }],
    $executeRaw: async () => 1,
    internship: { findMany: async () => [{ id: 99, ...validCuratedPayload() }] },
  });
  const result = await adminService.createCuratedInternship(validCuratedPayload({ deadline: "2099-01-01T00:00:00Z" }), 7);

  assert.equal(result.ok, false);
  assert.equal(result.code, "DUPLICATE");
  assert.equal(result.internship.id, 99);
});

test("Curated internship validation rejects unsupported URL scheme in applicationLinkOrContact", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "javascript:alert(1)" }),
    NOW
  );
  assert.equal(result.ok, false);
  assert.match(result.message, /safe http\(s\) url or valid contact/i);
});

test("Curated internship validation rejects ftp URL scheme in applicationLinkOrContact", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "ftp://example.com/apply" }),
    NOW
  );
  assert.equal(result.ok, false);
});

test("Curated internship validation accepts https URL application link", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "https://example.com/apply" }),
    NOW
  );
  assert.equal(result.ok, true);
});

test("Curated internship validation accepts email contact info", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "hr@example.com" }),
    NOW
  );
  assert.equal(result.ok, true);
});

test("Curated internship validation rejects invalid plain contact input", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: ":::::" }),
    NOW
  );
  assert.equal(result.ok, false);
});

for (const [name, handler] of [
  ["approve", adminController.approveEmployer],
  ["reject", adminController.rejectEmployer],
]) {
  test(`Admin employer ${name} rejects boolean/array/non-integer IDs`, async () => {
    for (const userId of ["true", "false", "1.2", "1e2", "0", "-1", "2147483648"]) {
      const req = { params: { userId }, body: {} };
      const res = createResponse();
      await handler(req, res);
      assert.equal(res.statusCode, 400, `expected 400 for ${userId}`);
    }
  });
}

for (const [name, handler] of [
  ["approve", adminController.approveInternship],
  ["reject", adminController.rejectInternship],
  ["close", adminController.closeInternship],
]) {
  test(`Admin internship ${name} rejects non-integer/out-of-range IDs`, async () => {
    for (const id of ["true", "1.1", "abc", "2147483648", "-5"]) {
      const req = { params: { id }, body: {} };
      const res = createResponse();
      await handler(req, res);
      assert.equal(res.statusCode, 400, `expected 400 for ${id}`);
    }
  });
}


test("EMP-RB-01: deactivate rolls back when CompanyAuditLog create fails", async () => {
  const adminService = require("../src/services/admin.service");
  const realPrisma = require("../src/config/prisma");
  const original = realPrisma.$transaction;
  const calls = { statusUpdate: 0, moderationCreate: 0 };
  realPrisma.$transaction = async (fn) => {
    const tx = {
      $queryRaw: async () => [{ id: 10 }],
      employerProfile: {
        findUnique: async () => ({ id: 10, userId: 99, verificationStatus: "APPROVED" }),
        updateMany: async () => { calls.statusUpdate++; return { count: 1 }; },
      },
      companyAuditLog: { create: async () => { throw new Error("AUDIT_FAIL"); } },
      moderationLog: { create: async () => { calls.moderationCreate++; return { id: 1 }; } },
    };
    return fn(tx);
  };
  try {
    await assert.rejects(() => adminService.deactivateEmployer({ userId: 99, adminId: 1, reason: "x" }), /AUDIT_FAIL/);
    assert.equal(calls.statusUpdate, 1);
    assert.equal(calls.moderationCreate, 0);
  } finally {
    realPrisma.$transaction = original;
  }
});

test("EMP-RB-02: deactivate rolls back when ModerationLog create fails", async () => {
  const adminService = require("../src/services/admin.service");
  const realPrisma = require("../src/config/prisma");
  const original = realPrisma.$transaction;
  const calls = { auditCreate: 0 };
  realPrisma.$transaction = async (fn) => {
    const tx = {
      $queryRaw: async () => [{ id: 10 }],
      employerProfile: {
        findUnique: async () => ({ id: 10, userId: 99, verificationStatus: "APPROVED" }),
        updateMany: async () => ({ count: 1 }),
      },
      companyAuditLog: { create: async () => { calls.auditCreate++; return { id: 1 }; } },
      moderationLog: { create: async () => { throw new Error("MODLOG_FAIL"); } },
    };
    return fn(tx);
  };
  try {
    await assert.rejects(() => adminService.deactivateEmployer({ userId: 99, adminId: 1, reason: "x" }), /MODLOG_FAIL/);
    assert.equal(calls.auditCreate, 1);
  } finally {
    realPrisma.$transaction = original;
  }
});

test("EMP-RB-03: reactivate rolls back when CompanyAuditLog create fails", async () => {
  const adminService = require("../src/services/admin.service");
  const realPrisma = require("../src/config/prisma");
  const original = realPrisma.$transaction;
  const calls = { moderationCreate: 0 };
  realPrisma.$transaction = async (fn) => {
    const tx = {
      $queryRaw: async () => [{ id: 10 }],
      employerProfile: {
        findUnique: async () => ({ id: 10, userId: 99, verificationStatus: "DEACTIVATED" }),
        updateMany: async () => ({ count: 1 }),
      },
      companyAuditLog: { create: async () => { throw new Error("AUDIT_FAIL"); } },
      moderationLog: { create: async () => { calls.moderationCreate++; return { id: 1 }; } },
    };
    return fn(tx);
  };
  try {
    await assert.rejects(() => adminService.reactivateEmployer({ userId: 99, adminId: 1, reason: "x" }), /AUDIT_FAIL/);
    assert.equal(calls.moderationCreate, 0);
  } finally {
    realPrisma.$transaction = original;
  }
});

test("EMP-RB-04: reactivate rolls back when ModerationLog create fails", async () => {
  const adminService = require("../src/services/admin.service");
  const realPrisma = require("../src/config/prisma");
  const original = realPrisma.$transaction;
  const calls = { auditCreate: 0 };
  realPrisma.$transaction = async (fn) => {
    const tx = {
      $queryRaw: async () => [{ id: 10 }],
      employerProfile: {
        findUnique: async () => ({ id: 10, userId: 99, verificationStatus: "DEACTIVATED" }),
        updateMany: async () => ({ count: 1 }),
      },
      companyAuditLog: { create: async () => { calls.auditCreate++; return { id: 1 }; } },
      moderationLog: { create: async () => { throw new Error("MODLOG_FAIL"); } },
    };
    return fn(tx);
  };
  try {
    await assert.rejects(() => adminService.reactivateEmployer({ userId: 99, adminId: 1, reason: "x" }), /MODLOG_FAIL/);
    assert.equal(calls.auditCreate, 1);
  } finally {
    realPrisma.$transaction = original;
  }
});
