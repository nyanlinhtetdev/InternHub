const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authed,
  createAdmin,
  createContext,
  createEmployer,
  createInternship,
  createUser,
  request,
  app,
  submitReport,
} = require("./harness");

const ADMIN_PATHS = [
  "/api/admin/stats",
  "/api/admin/employers",
  "/api/admin/internships",
  "/api/admin/reports",
  "/api/admin/moderation-logs",
];

test("AUTH-01: guest requests are rejected with 401", async (t) => {
  createContext(t);
  for (const path of ADMIN_PATHS) {
    await request(app).get(path).expect(401);
  }
  await request(app).get("/api/employer/dashboard").expect(401);
  await request(app).post("/api/reports").send({ internshipId: 1, reason: "x" }).expect(401);
});

test("AUTH-02: unauthorized roles receive 403 on admin, report and employer routes", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const employer = await createEmployer(ctx, "APPROVED");
  const admin = await createAdmin(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  for (const path of ADMIN_PATHS) {
    await authed.get(path, user.token).expect(403);
    await authed.get(path, employer.token).expect(403);
  }

  await authed.get("/api/employer/dashboard", user.token).expect(403);
  await authed.get("/api/employer/dashboard", admin.token).expect(403);

  await submitReport(employer.token, internship.id, "Employer report").expect(403);
  await submitReport(admin.token, internship.id, "Admin report").expect(403);
});

test("AUTH-03: ADMIN requests succeed on every admin resource", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);

  for (const path of ADMIN_PATHS) {
    const { body } = await authed.get(path, admin.token).expect(200);
    assert.equal(body.success, true);
  }
  await authed.get("/api/admin/reports/2147483647", admin.token).expect(404);
});

test("AUTH-04: employer ownership restrictions are enforced", async (t) => {
  const ctx = createContext(t);
  const owner = await createEmployer(ctx, "APPROVED", "Owner Co");
  const other = await createEmployer(ctx, "APPROVED", "Other Co");
  const internship = await createInternship(ctx, {
    status: "DRAFT",
    employerId: owner.employerId,
  });

  const detail = await authed
    .get(`/api/employer/internships/${internship.id}`, other.token)
    .expect(404);
  assert.equal(detail.body.success, false);

  const edit = await authed
    .put(`/api/employer/internships/${internship.id}`, other.token)
    .send({ version: 1, title: "Stolen title" })
    .expect(404);
  assert.equal(edit.body.success, false);

  const list = await authed.get("/api/employer/internships", other.token).expect(200);
  assert.equal(
    list.body.items.some(item => item.id === internship.id),
    false,
  );

  const ownerDetail = await authed
    .get(`/api/employer/internships/${internship.id}`, owner.token)
    .expect(200);
  assert.equal(ownerDetail.body.internship.id, internship.id);
});

test("AUTH-05: report creation accepts only the USER role", async (t) => {
  const ctx = createContext(t);
  const user = await createUser(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const created = await submitReport(user.token, internship.id, "Student report").expect(201);
  assert.equal(created.body.report.reporterId, user.id);

  const listed = await authed
    .get(`/api/admin/reports/${created.body.report.id}`, (await createAdmin(ctx)).token)
    .expect(200);
  assert.equal(listed.body.report.reporter.role, "USER");
});
