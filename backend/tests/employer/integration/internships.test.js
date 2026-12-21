const { test } = require("node:test");
const assert = require("node:assert/strict");
const { app, request, prisma, createEmployer } = require("../harness");

const path = "/api/employer/internships";
function api(owner, method, suffix = "") {
  return request(app)[method](path + suffix).auth(owner.token, { type: "bearer" });
}

test("DFT-01: a pending employer can save a private title-only draft with server-controlled ownership", async t => {
  const owner = await createEmployer(t);
  const { body: { internship } } = await api(owner, "post").send({ title: "  QA Intern " }).expect(201);
  assert.equal(internship.title, "QA Intern");
  assert.equal(internship.status, "DRAFT");
  assert.equal(internship.version, 1);
  assert.equal(internship.employerId, owner.employerId);
  assert.equal(internship.companyName, "Test Company");
  assert.equal(internship.deadline, null);
  assert.equal(internship.noExperienceRequired, true);
  assert.deepEqual(internship.actions, ["edit", "delete"]);
  for (const field of [{ employerId: 3 }, { companyName: "Other" }, { status: "APPROVED" }, { version: 1 }, { title: " " }]) {
    await api(owner, "post").send({ title: "QA", ...field }).expect(400);
  }
  assert.equal(await prisma.internship.count({ where: { employerId: owner.employerId } }), 1);
});

const full = {
  title: "Developer", location: "KL", workType: "REMOTE", description: "Build apps",
  requirements: "JS", deadline: "2099-04-04T08:00:00+08:00",
};

test("LIST-01/02/03/04 SUB-05 API-01: own records, search, pagination and permitted actions", async t => {
  const owner = await createEmployer(t, "APPROVED");
  const other = await createEmployer(t);
  const data = { ...full, companyName: "Test Company", employerId: owner.employerId };
  const curated = await prisma.internship.create({ data: { ...data, employerId: null } });
  t.after(() => prisma.internship.delete({ where: { id: curated.id } }));
  await prisma.internship.createMany({ data: Array.from({ length: 11 }, (_, i) =>
    ({ ...data, title: "Developer " + i, status: "DRAFT" })) });
  const expired = await prisma.internship.create({ data: { ...data, deadline: new Date(0), status: "APPROVED" } });
  const { body } = await api(owner, "get").expect(200);
  assert.equal(body.total, 12);
  assert.equal(body.items.length, 10);
  assert.equal(body.items[0].id, expired.id);
  assert.equal(body.items[0].displayStatus, "EXPIRED");
  assert.deepEqual(body.items[0].actions, []);
  const page = await api(owner, "get", "?title=DEVel&status=DRAFT&page=2").expect(200);
  assert.equal(page.body.total, 11);
  assert.equal(page.body.items[0].title, "Developer 0");
  assert.deepEqual(page.body.items[0].actions, ["edit", "submit", "delete"]);
  for (const [status, count] of [["APPROVED", 0], ["EXPIRED", 1]]) {
    const result = await api(owner, "get", "?status=" + status).expect(200);
    assert.equal(result.body.total, count);
  }
  for (const suffix of ["?page=0", "?status=INVALID", "/abc"]) await api(owner, "get", suffix).expect(400);
  for (const id of [curated.id, expired.id]) await api(other, "get", "/" + id).expect(404);
  assert.equal((await api(other, "get")).body.total, 0);
  await request(app).get(path).expect(401);
});

test("DFT-02/03 VER-01/02/05: versioned saves, ownership and deletion", async t => {
  const owner = await createEmployer(t, "REJECTED");
  const other = await createEmployer(t);
  const { body: { internship } } = await api(owner, "post").send(full).expect(201);
  const url = "/" + internship.id;
  for (const method of ["put", "delete"]) {
    await api(other, method, url).send({ version: 1, ...(method === "put" && { title: "Other" }) }).expect(404);
  }
  for (const version of [undefined, "1", 0, -1, 1.5]) {
    await api(owner, "put", url).send({ title: "change", version }).expect(400);
  }
  const saves = await Promise.all(["A", "B"].map(title => api(owner, "put", url).send({ version: 1, title })));
  assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
  const saved = (await api(owner, "get", url).expect(200)).body.internship;
  assert.equal(saved.title, saves.find(r => r.status === 200).body.internship.title);
  assert.equal(saved.deadline, "2099-04-04T00:00:00.000Z");
  assert.equal(saved.version, 2);
  assert.deepEqual(saved.actions, ["edit", "delete"]);
  await api(owner, "delete", url).send({ version: 1 }).expect(409);
  await api(owner, "delete", url).send({ version: 2 }).expect(200);
  await api(owner, "get", url).expect(404);
});

test("SUB-01/02/03 CLS-03 API-02: submit atomically, withdraw and reuse the same draft", async t => {
  const owner = await createEmployer(t);
  const { body: { internship } } = await api(owner, "post").send({ title: "Draft" }).expect(201);
  const url = "/" + internship.id;
  const submit = changes => api(owner, "patch", url + "/submit").send({ version: 1, ...changes });
  await submit(full).expect(403);
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "APPROVED" } });
  const missing = await submit({}).expect(400);
  assert.deepEqual(Object.keys(missing.body.fields).sort(), ["deadline", "description", "location", "requirements", "workType"]);
  for (const invalid of [
    { deadline: "2020-01-01T00:00:00Z" }, { deadline: "2099-02-30T10:00:00Z" },
    { deadline: "2099-01-01T09:00" }, { description: " " }, { requirements: null },
    { workType: "HYBRID" }, { noExperienceRequired: "false" }, { status: "APPROVED" },
  ]) await submit({ ...full, ...invalid }).expect(400);
  const draft = (await api(owner, "get", url)).body.internship;
  assert.equal(draft.title, "Draft");
  assert.equal(draft.description, null);
  assert.equal(draft.version, 1);
  const pending = (await submit({ ...full, noExperienceRequired: false }).expect(200)).body.internship;
  assert.equal(pending.status, "PENDING");
  assert.equal(pending.noExperienceRequired, true);
  assert.deepEqual(pending.actions, ["withdraw"]);
  await submit(full).expect(409);
  await api(owner, "put", url).send({ version: 2, title: "Blocked" }).expect(409);
  await prisma.internship.update({ where: { id: internship.id }, data: { deadline: new Date(0) } });
  const withdrawn = await api(owner, "patch", url + "/withdraw").send({ version: 2 }).expect(200);
  assert.equal(withdrawn.body.internship.status, "DRAFT");
  await submit({ version: 3 }).expect(400);
  const again = await submit({ version: 3, deadline: full.deadline }).expect(200);
  assert.equal(again.body.internship.version, 4);
  assert.equal(await prisma.internship.count({ where: { employerId: owner.employerId } }), 1);
});

test("SUB-04/05 CLS-01 VER-03: revise rejected posts, lock approved posts and retain bookmarks on close", async t => {
  const owner = await createEmployer(t, "APPROVED");
  const other = await createEmployer(t, "APPROVED");
  const row = await prisma.internship.create({ data: {
    ...full, companyName: "Test Company", employerId: owner.employerId, status: "REJECTED", deadline: new Date(0),
  } });
  const url = "/" + row.id;
  const action = (name, version, extra = {}) => api(owner, "patch", url + "/" + name).send({ version, ...extra });
  assert.deepEqual((await api(owner, "get", url)).body.internship.actions, ["revise"]);
  await api(owner, "put", url).send({ title: "No", version: 1 }).expect(409);
  await api(other, "patch", url + "/revise").send({ version: 1 }).expect(404);
  await action("revise", 1).expect(200);
  await action("submit", 2, full).expect(200);
  const where = { id: row.id };
  await prisma.internship.update({ where, data: { status: "APPROVED", version: { increment: 1 } } });
  await action("withdraw", 3).expect(409);
  assert.deepEqual((await api(owner, "get", url)).body.internship.actions, ["close"]);
  await api(owner, "put", url).send({ title: "No", version: 4 }).expect(409);
  await api(owner, "delete", url).send({ version: 4 }).expect(409);
  await action("revise", 4).expect(409);
  await action("close", 4, { title: "Changed" }).expect(400);
  const bookmark = { userId: other.userId, internshipId: row.id };
  await prisma.bookmark.create({ data: bookmark });
  const closed = (await action("close", 4).expect(200)).body.internship;
  assert.equal(closed.status, "CLOSED");
  assert.equal(closed.version, 5);
  assert.deepEqual(closed.actions, []);
  assert.equal(await prisma.bookmark.count({ where: bookmark }), 1);
  await action("close", 5).expect(409);
  for (const status of ["CLOSED", "REMOVED", "APPROVED"]) {
    await prisma.internship.update({ where, data: { status, deadline: new Date(0) } });
    await api(owner, "put", url).send({ title: "No", version: 5 }).expect(409);
    await action("close", 5).expect(409);
  }
});

test("API-01: role and approval changes take effect with an existing token", async t => {
  const owner = await createEmployer(t, "APPROVED");
  const row = await prisma.internship.create({ data: {
    ...full, companyName: "Test Company", employerId: owner.employerId, status: "APPROVED",
  } });
  await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus: "REJECTED" } });
  await api(owner, "patch", "/" + row.id + "/close").send({ version: 1 }).expect(403);
  await prisma.user.update({ where: { id: owner.userId }, data: { role: "USER" } });
  await api(owner, "get").expect(403);
  await api(owner, "post").send({ title: "Blocked" }).expect(403);
});
