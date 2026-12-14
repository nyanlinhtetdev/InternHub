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
    deadline: "2026-12-31T00:00:00.000Z",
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

test("Internship moderation blocks approval when ownership/verification cannot be enforced", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date("2026-12-31T00:00:00Z") },
    "APPROVE",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "PUBLICATION_BLOCKED");
});

test("Internship moderation blocks approving an expired internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date("2026-12-01T00:00:00Z") },
    "APPROVE",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "EXPIRED");
});

test("Internship moderation blocks approving a non-pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "CLOSED", deadline: new Date("2026-12-31T00:00:00Z") },
    "APPROVE",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Internship moderation allows rejecting a pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date("2026-12-31T00:00:00Z") },
    "REJECT",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, true);
  assert.equal(result.nextStatus, "REJECTED");
});

test("Internship moderation blocks rejecting a non-pending internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "APPROVED", deadline: new Date("2026-12-31T00:00:00Z") },
    "REJECT",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Internship moderation allows closing an approved internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "APPROVED", deadline: new Date("2026-12-31T00:00:00Z") },
    "CLOSE",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, true);
  assert.equal(result.nextStatus, "CLOSED");
});

test("Internship moderation blocks closing a non-approved internship", () => {
  const result = adminService.evaluateInternshipModeration(
    { status: "PENDING", deadline: new Date("2026-12-31T00:00:00Z") },
    "CLOSE",
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_TRANSITION");
});

test("Curated internship validation rejects missing source URL", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ sourceUrl: "" }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /sourceUrl is required/i);
});

test("Curated internship validation rejects invalid source URL", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ sourceUrl: "not-a-url" }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /valid http\(s\) url/i);
});

test("Curated internship validation rejects invalid deadline", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ deadline: "not-a-date" }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /valid date/i);
});

test("Curated internship validation rejects expired deadline", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ deadline: "2026-12-01T00:00:00Z" }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /future/i);
});

test("Curated internship validation rejects missing required fields", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ title: "   " }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /title is required/i);
});

test("Curated internship validation rejects invalid external application link/contact", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationLinkOrContact: "x" }),
    new Date("2026-12-15T00:00:00Z")
  );

  assert.equal(result.ok, false);
  assert.match(result.message, /applicationLinkOrContact/i);
});

test("Curated internship validation rejects fee-related fields", () => {
  const result = adminService.validateCuratedInternshipPayload(
    validCuratedPayload({ applicationFee: 5000 }),
    new Date("2026-12-15T00:00:00Z")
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
    new Date("2026-12-15T00:00:00Z"),
    { findDuplicateCuratedInternship: async () => null }
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, "SCHEMA_BLOCKED");
  assert.match(result.message, /shared schema contract required/i);
});

test("Curated internship creation rejects duplicates before creation", async () => {
  const result = await adminService.createCuratedInternship(
    validCuratedPayload(),
    new Date("2026-12-15T00:00:00Z"),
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
