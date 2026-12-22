const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request, prisma, createEmployer } = require("../harness");

const path = "/api/employer/dashboard";
const dashboard = owner => request(app).get(path).auth(owner.token, { type: "bearer" });
const future = new Date("2099-01-01T00:00:00Z");
const past = new Date(0);
const listing = {
  title: "Developer", companyName: "Test Company", location: "KL", workType: "REMOTE",
  description: "Build apps", requirements: "JS", deadline: future, status: "APPROVED",
};

test("DASH-02/03/05: isolate counts and the five newest posts, including expired approvals", async t => {
  const owner = await createEmployer(t, "APPROVED");
  const other = await createEmployer(t, "APPROVED");
  const statuses = ["APPROVED", "APPROVED", "CLOSED", "DRAFT", "PENDING", "APPROVED", "REJECTED", "REMOVED"];
  await prisma.internship.createMany({ data: statuses.map((status, i) => ({
    ...listing, employerId: owner.employerId, status, title: "Post " + i,
    deadline: i === 5 ? past : future, createdAt: new Date(2020, 0, i + 1),
  })) });
  await prisma.internship.create({ data: { ...listing, employerId: other.employerId } });
  const curated = await prisma.internship.create({ data: listing });
  t.after(() => prisma.internship.delete({ where: { id: curated.id } }));

  const { body } = await dashboard(owner).query({ employerId: other.employerId })
    .expect(200).expect("Cache-Control", "no-store");
  assert.equal(body.success, true);
  assert.deepEqual(body.counts, { active: 2, expired: 1, closed: 1, pending: 1, drafts: 1 });
  assert.deepEqual(body.recent.map(row => row.title), ["Post 7", "Post 6", "Post 5", "Post 4", "Post 3"]);
  assert.deepEqual(body.recent.map(row => row.displayStatus), ["REMOVED", "REJECTED", "EXPIRED", "PENDING", "DRAFT"]);
  assert.ok(body.recent.every(row => Number.isInteger(row.id)));
  assert.deepEqual(body.recent[4].actions, ["edit", "submit", "delete"]);
  assert.deepEqual(body.applications, { total: 0, awaiting: 0, recent: [] });
});

test("DASH-01/02/05: empty dashboard and current verification control submission and active count", async t => {
  const owner = await createEmployer(t);
  const empty = await dashboard(owner).expect(200);
  assert.deepEqual(empty.body, {
    success: true, companyName: "Test Company", verificationStatus: "PENDING",
    canCreateDraft: true, canSubmit: false,
    counts: { active: 0, expired: 0, closed: 0, pending: 0, drafts: 0 }, recent: [],
  });
  await prisma.internship.create({ data: { ...listing, employerId: owner.employerId } });
  for (const verificationStatus of ["APPROVED", "REJECTED"]) {
    await prisma.employerProfile.update({ where: { id: owner.employerId },
      data: { verificationStatus, companyName: "Renamed" } });
    const { body } = await dashboard(owner).expect(200);
    const approved = verificationStatus === "APPROVED";
    assert.equal(body.companyName, "Renamed");
    assert.equal(body.verificationStatus, verificationStatus);
    assert.equal(body.canSubmit, approved);
    assert.equal(body.counts.active, approved ? 1 : 0);
    assert.deepEqual(body.recent[0].actions, approved ? ["close"] : []);
  }
});

test("API-01: dashboard requires an authenticated employer", async t => {
  await request(app).get(path).expect(401);
  const owner = await createEmployer(t);
  for (const role of ["USER", "ADMIN"]) {
    await prisma.user.update({ where: { id: owner.userId }, data: { role } });
    await dashboard(owner).expect(403);
  }
});
