const { test } = require("node:test");
const assert = require("node:assert/strict");

require("dotenv").config();

const { authorizeRoles } = require("../src/middleware/role.middleware");
const adminController = require("../src/controllers/admin.controller");
const adminService = require("../src/services/admin.service");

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

test("Curated internship creation is blocked when required schema fields are missing", async () => {
  const result = await adminService.createCuratedInternship(
    validCuratedPayload(),
    NOW,
    { findDuplicateCuratedInternship: async () => null }
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "SCHEMA_BLOCKED");
  assert.match(result.message, /shared schema contract required/i);
});

test("Curated internship creation rejects duplicates before creation", async () => {
  const result = await adminService.createCuratedInternship(
    validCuratedPayload(),
    NOW,
    {
      findDuplicateCuratedInternship: async () => ({
        id: 99,
        title: "Frontend Intern",
        companyName: "Example Co",
        sourceUrl: "https://example.com/jobs/frontend-intern",
      }),
    }
  );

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
