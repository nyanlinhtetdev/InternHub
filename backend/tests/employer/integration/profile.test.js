const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request, createEmployer, prisma } = require("../harness");

const path = "/api/employer/profile";
const profile = (actor) => request(app).get(path).auth(actor.token, { type: "bearer" });

test("CO-01: read only the authenticated company's details even with duplicate names", async (t) => {
  const owner = await createEmployer(t);
  const other = await createEmployer(t, "APPROVED");
  const saved = await prisma.employerProfile.update({
    where: { id: owner.employerId }, data: { companyAddress: "Mandalay" },
    include: { user: true },
  });
  const { body } = await profile(owner).query({ userId: other.userId }).expect(200);
  assert.deepEqual(body, { success: true, profile: {
    companyName: "Test Company", companyAddress: "Mandalay", companyWebsite: "https://example.test",
    contactName: "Test Recruiter", email: saved.user.email, registrationNumber: null,
    verificationStatus: "PENDING", createdAt: saved.createdAt.toISOString(),
  } });
  await prisma.employerProfile.update({
    where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" },
  });
  const refreshed = await profile(owner).expect(200);
  assert.equal(refreshed.body.profile.verificationStatus, "APPROVED");
});

const fields = {
  companyName: "Test Company", companyAddress: "Yangon", companyWebsite: "https://example.test",
  registrationNumber: "", contactName: "New Contact",
};
const edit = (actor, changes = {}) => request(app).put(path)
  .auth(actor.token, { type: "bearer" }).send({ ...fields, ...changes });
const resubmit = (actor) => request(app).post(path + "/resubmit").auth(actor.token, { type: "bearer" });

test("API-01: every company endpoint requires an authenticated employer", async (t) => {
  const actor = await createEmployer(t);
  for (const role of [null, "USER", "ADMIN"]) {
    if (role) await prisma.user.update({ where: { id: actor.userId }, data: { role } });
    for (const req of [request(app).get(path), request(app).put(path), request(app).post(path + "/resubmit")]) {
      if (role) req.auth(actor.token, { type: "bearer" });
      await req.expect(role ? 403 : 401);
    }
  }
});

test("CO-02/03: invalid or privileged input never partially updates either record", async (t) => {
  const owner = await createEmployer(t);
  const initial = (await profile(owner)).body;
  for (const changes of [
    { contactName: " " }, { companyName: "" }, { companyAddress: null },
    { companyWebsite: "javascript:alert(1)" }, { companyWebsite: "invalid" },
    { registrationNumber: 123 }, { email: "other@example.test" }, { role: "ADMIN" },
    { verificationStatus: "APPROVED" }, { userId: 2 }, { employerId: 5 },
  ]) await edit(owner, changes).expect(400);
  assert.deepEqual((await profile(owner)).body, initial);
});

const history = owner => prisma.companyAuditLog.findMany({
  where: { employerId: owner.employerId }, orderBy: { id: "desc" },
});

test("CO-06/08: all edits preserve approval and log only actual changes", async (t) => {
  const owner = await createEmployer(t, "APPROVED");
  const contact = await edit(owner, { contactName: " New Contact " }).expect(200);
  assert.equal(contact.body.profile.verificationStatus, "APPROVED");
  assert.equal(contact.body.profile.contactName, "New Contact");
  const changes = { companyName: " New Company ", registrationNumber: " 123 " };
  const changed = await edit(owner, changes).expect(200);
  assert.equal(changed.body.profile.verificationStatus, "APPROVED");
  assert.equal(changed.body.profile.companyName, "New Company");
  assert.equal(changed.body.profile.registrationNumber, "123");
  assert.deepEqual((await profile(owner)).body, changed.body);
  await edit(owner, changes).expect(200);
  await edit(owner, { verificationStatus: "PENDING" }).expect(400);
  const entries = await history(owner);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].actorId, owner.userId);
  assert.equal(entries[0].employerId, owner.employerId);
  assert.ok(Date.parse(entries[0].createdAt));
  assert.deepEqual(entries[0].changes, {
    companyName: { from: "Test Company", to: "New Company" },
    registrationNumber: { from: null, to: "123" },
  });
  assert.deepEqual(entries[1].changes, { contactName: { from: "Test Recruiter", to: "New Contact" } });
});

test("CO-07: rejected companies edit before explicitly resubmitting once", async (t) => {
  const owner = await createEmployer(t, "REJECTED");
  const result = await edit(owner, { companyWebsite: "https://new.example.test" }).expect(200);
  assert.equal(result.body.profile.verificationStatus, "REJECTED");
  const decisions = await Promise.all([resubmit(owner), resubmit(owner)]);
  assert.deepEqual(decisions.map(r => r.status).sort(), [200, 409]);
  assert.equal((await profile(owner)).body.profile.verificationStatus, "PENDING");
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" } });
  await resubmit(owner).expect(409);
});

test("CO-06/10: only admin deactivation pauses discovery and bookmarks", async (t) => {
  const owner = await createEmployer(t, "APPROVED");
  const reader = await createEmployer(t);
  await prisma.user.update({ where: { id: reader.userId }, data: { role: "USER" } });
  const post = await prisma.internship.create({ data: {
    employerId: owner.employerId, companyName: fields.companyName, title: "Role " + owner.employerId,
    description: "Description", requirements: "Skills", location: "Yangon", workType: "REMOTE",
    deadline: new Date(Date.now() + 86400000), status: "APPROVED",
  } });
  const get = url => request(app).get(url).auth(reader.token, { type: "bearer" });
  const detail = "/api/internships/" + post.id;
  const bookmark = () => request(app).put("/api/bookmarks/" + post.id).auth(reader.token, { type: "bearer" });
  await get(detail).expect(200);
  await bookmark().expect(200);
  await edit(owner, { companyAddress: "Mandalay" }).expect(200);
  await get(detail).expect(200);
  assert.equal((await get("/api/bookmarks")).body.items[0].available, true);
  // Simulate a status change made by the separate admin module.
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "DEACTIVATED" } });
  const saved = await edit(owner, { companyWebsite: "https://updated.example.test" }).expect(200);
  assert.equal(saved.body.profile.verificationStatus, "DEACTIVATED");
  await resubmit(owner).expect(409);
  await get(detail).expect(404);
  await bookmark().expect(404);
  assert.equal((await get("/api/internships").query({ title: post.title })).body.total, 0);
  assert.equal((await get("/api/bookmarks")).body.items[0].available, false);
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" } });
  await get(detail).expect(200);
  assert.equal((await get("/api/bookmarks")).body.items[0].available, true);
});

