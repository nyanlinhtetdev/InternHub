const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authed,
  createAdmin,
  createContext,
  createEmployer,
  createInternship,
  createUser,
  prisma,
  submitReport,
} = require("./harness");

const future = new Date("2099-01-01T00:00:00Z");

async function stats(admin) {
  const { body } = await authed.get("/api/admin/stats", admin.token).expect(200);
  assert.equal(body.success, true);
  return body.stats;
}

test("DASH-01: dashboard totals reflect real PostgreSQL rows", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const before = await stats(admin);

  const user = await createUser(ctx);
  const employer = await createEmployer(ctx, "PENDING", "Stats Co");
  const internship = await createInternship(ctx, { status: "APPROVED" });
  await prisma.bookmark.create({ data: { userId: user.id, internshipId: internship.id } });
  await submitReport(user.token, internship.id, "Stats report").expect(201);

  const after = await stats(admin);
  assert.equal(after.users.total - before.users.total, 2);
  assert.equal(after.users.byRole.USER - before.users.byRole.USER, 1);
  assert.equal(after.users.byRole.EMPLOYER - before.users.byRole.EMPLOYER, 1);
  assert.equal(after.employers.total - before.employers.total, 1);
  assert.equal(
    after.employers.byVerificationStatus.PENDING - before.employers.byVerificationStatus.PENDING,
    1,
  );
  assert.equal(after.internships.total - before.internships.total, 1);
  assert.equal(after.internships.byStatus.APPROVED - before.internships.byStatus.APPROVED, 1);
  assert.equal(after.bookmarks.total - before.bookmarks.total, 1);
  assert.equal(after.reports.total - before.reports.total, 1);
  assert.equal(after.reports.byStatus.OPEN - before.reports.byStatus.OPEN, 1);
  assert.equal(employer.companyName, "Stats Co");
});

test("DASH-02: DRAFT internships and DEACTIVATED employers appear in admin counts", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const before = await stats(admin);

  await createInternship(ctx, { status: "DRAFT", title: "Private draft" });
  await createEmployer(ctx, "DEACTIVATED", "Paused Stats Co");

  const after = await stats(admin);
  assert.equal(after.internships.byStatus.DRAFT - before.internships.byStatus.DRAFT, 1);
  assert.equal(
    after.employers.byVerificationStatus.DEACTIVATED -
      before.employers.byVerificationStatus.DEACTIVATED,
    1,
  );
  assert.equal(after.internships.active - before.internships.active, 0);
});

test("DASH-03: active internship count follows discovery eligibility rules", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const before = await stats(admin);

  const approvedEmployer = await createEmployer(ctx, "APPROVED");
  const pendingEmployer = await createEmployer(ctx, "PENDING");

  await createInternship(ctx, {
    status: "APPROVED",
    employerId: null,
    sourceUrl: "https://source.example.test/curated",
    deadline: future,
  });
  await createInternship(ctx, {
    status: "APPROVED",
    employerId: approvedEmployer.employerId,
    deadline: future,
  });
  await createInternship(ctx, {
    status: "APPROVED",
    employerId: pendingEmployer.employerId,
    deadline: future,
  });
  await createInternship(ctx, {
    status: "APPROVED",
    employerId: null,
    deadline: new Date(0),
  });
  await createInternship(ctx, { status: "DRAFT" });
  await createInternship(ctx, { status: "PENDING", deadline: future });

  const after = await stats(admin);
  // Only the null-employer future listing and the approved-employer future listing qualify.
  assert.equal(after.internships.active - before.internships.active, 2);
  assert.equal(after.internships.byStatus.APPROVED - before.internships.byStatus.APPROVED, 4);
  assert.equal(after.internships.byStatus.PENDING - before.internships.byStatus.PENDING, 1);
  assert.equal(after.internships.byStatus.DRAFT - before.internships.byStatus.DRAFT, 1);
});
