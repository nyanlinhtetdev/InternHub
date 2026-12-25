const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { app, request, prisma, createEmployer } = require("../harness");

const endpoint = "/api/employer/analytics";
const get = owner => request(app).get(endpoint).auth(owner.token, { type: "bearer" });
const day = 86400000;
const offset = 390 * 60000;

async function listing(owner, status = "APPROVED", deadline = new Date("2099-01-01T00:00:00Z")) {
  return prisma.internship.create({ data: { employerId: owner.employerId, title: "Analytics role", companyName: "Test Company", location: "Yangon", workType: "REMOTE", description: "Test listing", requirements: "Test", status, deadline } });
}
async function application(t, internship, status, createdAt) {
  const user = await prisma.user.create({ data: { name: "Analytics Applicant", email: randomUUID() + "@example.test", passwordHash: "not-a-login-password", role: "USER" } });
  t.after(() => prisma.user.delete({ where: { id: user.id } }));
  return prisma.application.create({ data: { userId: user.id, internshipId: internship.id, status, createdAt, applicantName: user.name, applicantEmail: user.email, cvStorageKey: "test/" + randomUUID(), cvOriginalName: "CV.pdf" } });
}

test("analytics isolates ownership, aggregates actual statuses and respects Myanmar date boundaries", async t => {
  const owner = await createEmployer(t, "APPROVED"), other = await createEmployer(t, "APPROVED");
  const active = await listing(owner), closed = await listing(owner, "CLOSED"), expired = await listing(owner, "APPROVED", new Date(0)), removed = await listing(owner), foreign = await listing(other);
  await listing(owner, "DRAFT", null);
  const now = new Date();
  const today = new Date(now.getTime() + offset).toISOString().slice(0, 10);
  const start = new Date(Date.parse(today + "T00:00:00Z") - offset - 29 * day);
  const recent = new Date(now.getTime() - 2 * day);
  for (const status of ["SUBMITTED", "SELECTED", "REJECTED"]) await application(t, active, status, recent);
  await application(t, closed, "SUBMITTED", recent);
  await application(t, expired, "SELECTED", start);
  await application(t, active, "SUBMITTED", new Date(start.getTime() - 1));
  await application(t, foreign, "SUBMITTED", recent);
  await application(t, removed, "SUBMITTED", recent);
  await prisma.internship.update({ where: { id: removed.id }, data: { status: "REMOVED" } });
  const { body } = await get(owner).expect(200).expect("Cache-Control", "no-store");
  assert.deepEqual(body.summary, { total: 5, awaiting: 2, selected: 2, rejected: 1, active: 1 });
  assert.equal(body.timeZone, "Asia/Yangon");
  assert.equal(body.start, start.toISOString());
  assert.equal(body.trend.length, 30);
  assert.equal(body.trend[0].count, 1);
  assert.equal(body.trend.reduce((sum, row) => sum + row.count, 0), 5);
  assert.ok(body.rows.every(row => row.id !== foreign.id));
  assert.ok(body.internships.every(row => row.id !== foreign.id));
  assert.equal(body.rows.find(row => row.id === expired.id).displayStatus, "EXPIRED");
  assert.equal(body.rows.find(row => row.id === removed.id).total, 0);
  assert.equal(JSON.stringify(body).includes("Analytics Applicant"), false);
  const seven = await get(owner).query({ days: "7" }).expect(200);
  assert.equal(seven.body.summary.total, 4);
  assert.equal(seven.body.trend.length, 7);
  const filtered = await get(owner).query({ days: "7", internshipId: active.id }).expect(200);
  assert.equal(filtered.body.rows.length, 1);
  assert.equal(filtered.body.summary.total, 3);
  assert.equal(filtered.body.trend.reduce((sum, row) => sum + row.count, 0), 3);
  await get(owner).query({ internshipId: foreign.id }).expect(404);
  for (const query of [{ days: "365" }, { days: ["7", "30"] }, { internshipId: "1 OR 1=1" }, { internshipId: "2147483648" }, { employerId: other.employerId }]) await get(owner).query(query).expect(400);
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "DEACTIVATED" } });
  const paused = await get(owner).expect(200);
  assert.equal(paused.body.applicationDataAvailable, false);
  assert.deepEqual(paused.body.summary, { total: 0, awaiting: 0, selected: 0, rejected: 0, active: 0 });
  assert.ok(paused.body.rows.every(row => !row.canReview && row.total === 0));
});

test("analytics requires an employer account and handles an empty inventory", async t => {
  await request(app).get(endpoint).expect(401);
  const owner = await createEmployer(t);
  const { body } = await get(owner).expect(200);
  assert.equal(body.rows.length, 0);
  assert.equal(body.trend.length, 30);
  assert.equal(body.summary.total, 0);
  for (const role of ["USER", "ADMIN"]) {
    await prisma.user.update({ where: { id: owner.userId }, data: { role } });
    await get(owner).expect(403);
  }
});
