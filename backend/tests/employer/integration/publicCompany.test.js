const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { app, request, prisma, createEmployer } = require("../harness");
const { registerUser } = require("../../../src/services/auth.service");

async function viewer(t) {
  const email = randomUUID() + "@example.test", password = randomUUID() + "A1!";
  const user = await registerUser({ name: "Company Viewer", email, password, role: "USER" });
  t.after(() => prisma.user.delete({ where: { id: user.id } }));
  const { body } = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return { id: user.id, token: body.token };
}

test("users can view only public company fields and paginated active internships", async t => {
  const owner = await createEmployer(t, "APPROVED"), other = await createEmployer(t, "APPROVED"), user = await viewer(t);
  const prefix = "CompanyRole-" + randomUUID();
  const basic = { title: prefix, employerId: owner.employerId, companyName: "Test Company", location: "Yangon", workType: "REMOTE", description: "Learn by building", requirements: "JS", deadline: new Date("2099-01-01"), status: "APPROVED" };
  await prisma.internship.createMany({ data: Array.from({ length: 11 }, (_, i) => ({ ...basic, title: prefix + " " + i })) });
  for (const status of ["DRAFT", "PENDING", "REJECTED", "REMOVED", "CLOSED"]) await prisma.internship.create({ data: { ...basic, status } });
  await prisma.internship.create({ data: { ...basic, deadline: new Date(0) } });
  await prisma.internship.create({ data: { ...basic, employerId: other.employerId } });
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { registrationNumber: "PRIVATE-REGISTRATION" } });
  const get = path => request(app).get(path).auth(user.token, { type: "bearer" });
  const path = "/api/companies/" + owner.employerId;
  const { body } = await get(path).expect(200).expect("Cache-Control", "no-store");
  assert.deepEqual(Object.keys(body.company).sort(), ["id", "companyName", "companyAddress", "companyWebsite", "verificationStatus"].sort());
  assert.equal(body.company.id, owner.employerId);
  assert.equal(body.total, 11);
  assert.equal(body.internships.length, 9);
  assert.ok(body.internships.every(row => Object.keys(row).sort().join() === ["id", "title", "location", "workType", "description", "deadline"].sort().join()));
  assert.equal(JSON.stringify(body).includes("PRIVATE-REGISTRATION"), false);
  const page2 = await get(path + "?page=2").expect(200);
  assert.equal(page2.body.internships.length, 2);
  assert.ok(!page2.body.internships.some(row => body.internships.some(first => first.id === row.id)));
  const feed = await get("/api/internships").query({ title: prefix }).expect(200);
  assert.ok(feed.body.items.every(row => Number.isInteger(row.employerId)));
  const detail = await get("/api/internships/" + body.internships[0].id).expect(200);
  assert.equal(detail.body.item.employerId, owner.employerId);
  for (const verificationStatus of ["PENDING", "REJECTED", "DEACTIVATED"]) {
    await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus } });
    await get(path).expect(404);
  }
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" } });
  await prisma.user.update({ where: { id: owner.userId }, data: { isActive: false } });
  await get(path).expect(404);
});

test("company lookup enforces user access and validates IDs and pagination", async t => {
  const owner = await createEmployer(t, "APPROVED"), user = await viewer(t);
  const path = "/api/companies/" + owner.employerId;
  await request(app).get(path).expect(401);
  await request(app).get(path).auth(owner.token, { type: "bearer" }).expect(403);
  await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  await request(app).get(path).auth(user.token, { type: "bearer" }).expect(403);
  await prisma.user.update({ where: { id: user.id }, data: { role: "USER" } });
  for (const invalid of ["0", "abc", "2147483648"]) await request(app).get("/api/companies/" + invalid).auth(user.token, { type: "bearer" }).expect(400);
  for (const suffix of ["?page=0", "?page=100001", "?page=1&page=2", "?include=users"]) await request(app).get(path + suffix).auth(user.token, { type: "bearer" }).expect(400);
  const empty = await request(app).get(path).auth(user.token, { type: "bearer" }).expect(200);
  assert.equal(empty.body.total, 0);
  assert.deepEqual(empty.body.internships, []);
});

test("employers preview only their own public fields and do not publish unapproved profiles", async t => {
  const owner = await createEmployer(t), other = await createEmployer(t, "APPROVED"), user = await viewer(t);
  const previewPath = "/api/employer/profile/preview";
  const preview = query => request(app).get(previewPath).auth(owner.token, { type: "bearer" }).query(query ?? {});
  await request(app).get(previewPath).expect(401);
  await request(app).get(previewPath).auth(user.token, { type: "bearer" }).expect(403);
  const draft = await preview().expect(200).expect("Cache-Control", "no-store");
  assert.equal(draft.body.company.id, owner.employerId);
  assert.equal(draft.body.publiclyVisible, false);
  assert.equal(draft.body.company.verificationStatus, "PENDING");
  assert.deepEqual(draft.body.internships, []);
  assert.deepEqual(Object.keys(draft.body.company).sort(), ["id", "companyName", "companyAddress", "companyWebsite", "verificationStatus"].sort());
  await request(app).get("/api/companies/" + owner.employerId).auth(user.token, { type: "bearer" }).expect(404);
  await preview({ employerId: other.employerId }).expect(400);
  await preview({ page: "0" }).expect(400);
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" } });
  await prisma.internship.create({ data: { employerId: owner.employerId, companyName: "Test Company", title: "Public role", location: "Yangon", workType: "REMOTE", description: "Build", requirements: "JS", status: "APPROVED", deadline: new Date("2099-01-01") } });
  const approved = await preview().expect(200);
  const publicView = await request(app).get("/api/companies/" + owner.employerId).auth(user.token, { type: "bearer" }).expect(200);
  assert.deepEqual(approved.body, publicView.body);
  assert.equal(approved.body.internships.length, 1);
});
