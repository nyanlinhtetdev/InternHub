const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const test = require("node:test");
const { authed, createAdmin, createContext, createEmployer, createInternship, createUser, prisma } = require("./harness");

const path = "/api/admin/internships";
const payload = () => ({
  title: "Frontend Intern", companyName: "Sample Co", location: "Yangon", workType: "REMOTE",
  description: "Build apps", requirements: "JS", deadline: "2099-01-01T00:00:00Z",
  sourceUrl: `https://example.test/jobs/${randomUUID()}`, applicationLinkOrContact: "https://example.test/apply",
  noExperienceRequired: true,
});
const review = (actor, row, action = "approve", body = { version: row.version }) =>
  authed.patch(`${path}/${row.id}/${action}`, actor.token).send(body);
const stored = row => prisma.internship.findUniqueOrThrow({ where: { id: row.id } });
const logs = admin => prisma.moderationLog.findMany({ where: { adminId: admin.id }, orderBy: { id: "asc" } });

test("CUR-01: concurrent normalized duplicates create one pending row; only one approval publishes", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), student = await createUser(ctx);
  const data = payload();
  const create = extra => authed.post(path, admin.token).send({ ...data, ...extra });
  const results = await Promise.all([create({}), create({ title: " FRONTEND   intern ", companyName: "sample CO" })]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal(results.find(r => r.status === 409).body.code, "DUPLICATE");
  const row = results.find(r => r.status === 201).body.internship;
  assert.deepEqual([row.status, row.version, row.curatedById, row.employerId], ["PENDING", 1, admin.id, null]);
  await assert.rejects(prisma.internship.create({
    data: { ...data, title: "frontend   INTERN", companyName: "Sample   Co", curatedById: admin.id },
  }), { code: "P2002" });
  const detail = () => authed.get(`/api/internships/${row.id}`, student.token);
  await detail().expect(404);
  const decisions = await Promise.all([review(admin, row), review(admin, row)]);
  assert.deepEqual(decisions.map(r => r.status).sort(), [200, 409]);
  const current = await stored(row);
  assert.deepEqual([current.status, current.version], ["APPROVED", 2]);
  const { item } = (await detail().expect(200)).body;
  assert.equal(item.sourceUrl, data.sourceUrl);
  assert.equal(item.applicationLinkOrContact, data.applicationLinkOrContact);
  assert.equal(item.curatedById, undefined);
  await authed.post("/api/applications", student.token).send({ internshipId: row.id }).expect(400);
  assert.deepEqual((await logs(admin)).map(l => [l.actionType, l.previousStatus, l.newStatus, l.targetId]), [
    ["CREATE_INTERNSHIP", null, "PENDING", row.id], ["APPROVE_INTERNSHIP", "PENDING", "APPROVED", row.id],
  ]);
  await review(admin, current, "close").expect(200);
  assert.equal((await detail().expect(200)).body.item.applicationLinkOrContact, undefined);
  await create({}).expect(409);
});

test("CUR-02: unauthorized writes, unsafe fields, fee demands and forged provenance leave no rows", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), data = payload();
  for (const actor of [await createUser(ctx), await createEmployer(ctx, "APPROVED")]) {
    await authed.post(path, actor.token).send(data).expect(403);
    await review(actor, { id: 1, version: 1 }).expect(403);
  }
  for (const extra of [
    { status: "APPROVED" }, { employerId: 1 }, { curatedById: admin.id }, { version: 3 },
    { paymentRequired: true }, { fee: 0 }, { description: "Application fee: $20" },
    { requirements: "Pay $50 to apply" }, { sourceUrl: "https://login:pass@example.test/" },
    { applicationLinkOrContact: "mailto:jobs@example.test" }, { applicationLinkOrContact: "x@example.test\nBcc:y" },
    { deadline: "2099-02-30T00:00:00Z" }, { deadline: "2099-03-01" }, { deadline: "2000-05-01T12:00:00Z" },
  ]) await authed.post(path, admin.token).send({ ...data, ...extra }).expect(400);
  assert.equal(await prisma.internship.count({ where: { curatedById: admin.id } }), 0);
  assert.deepEqual(await logs(admin), []);
});

test("CUR-05: expired listings, inactive curators and non-admin actors cannot authorize publication", async t => {
  const ctx = createContext(t), author = await createAdmin(ctx), reviewer = await createAdmin(ctx);
  const student = await createUser(ctx);
  const service = require("../../src/services/admin.service");
  assert.equal((await service.createCuratedInternship(payload(), student.id)).code, "FORBIDDEN");
  const row = (await authed.post(path, author.token).send(payload()).expect(201)).body.internship;
  const attempt = await service.moderateInternship(row.id, "APPROVE", {
    adminId: student.id, body: { version: row.version },
  });
  assert.equal(attempt.code, "FORBIDDEN");
  await prisma.user.update({ where: { id: author.id }, data: { isActive: false } });
  assert.equal((await review(reviewer, row).expect(409)).body.code, "PUBLICATION_BLOCKED");
  await prisma.internship.update({ where: { id: row.id }, data: { deadline: new Date(0) } });
  assert.equal((await review(reviewer, row).expect(409)).body.code, "EXPIRED");
  assert.equal((await stored(row)).version, 1);
  assert.deepEqual(await logs(reviewer), []);
  assert.deepEqual(await logs(student), []);
});

test("CUR-03: database rejects mixed ownership and partial provenance; current contact is revalidated", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), owner = await createEmployer(ctx, "APPROVED");
  const row = (await authed.post(path, admin.token).send(payload()).expect(201)).body.internship;
  for (const data of [{ employerId: owner.employerId }, { curatedById: null }, { applicationLinkOrContact: null }]) {
    await assert.rejects(prisma.internship.update({ where: { id: row.id }, data }), /Internship_curated_provenance/);
  }
  await prisma.internship.update({ where: { id: row.id }, data: { applicationLinkOrContact: "javascript:alert(1)" } });
  await review(admin, row).expect(409);
  assert.equal((await stored(row)).status, "PENDING");
  assert.equal((await logs(admin)).length, 1);
});

test("VER-01/04: withdrawal, edit and resubmission invalidate old approvals and rejections", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), owner = await createEmployer(ctx, "APPROVED");
  const row = await createInternship(ctx, { employerId: owner.employerId, noExperienceRequired: true, sourceUrl: null });
  const url = `/api/employer/internships/${row.id}`;
  for (const action of ["approve", "reject"]) {
    for (const body of [{}, { version: "1" }, { version: 1, status: "APPROVED" }, { version: 1, reason: 9 }]) {
      await review(admin, row, action, body).expect(400);
    }
  }
  await authed.patch(url + "/withdraw", owner.token).send({ version: 1 }).expect(200);
  await review(admin, row).expect(403);
  await authed.put(url, owner.token).send({ version: 2, title: "New content" }).expect(200);
  await authed.patch(url + "/submit", owner.token).send({ version: 3 }).expect(200);
  for (const action of ["approve", "reject"]) {
    assert.equal((await review(admin, row, action).expect(409)).body.code, "VERSION_CONFLICT");
  }
  assert.deepEqual(await logs(admin), []);
  const latest = await stored(row);
  assert.equal(latest.version, 4);
  await review(admin, latest).expect(200);
  await authed.patch(url + "/withdraw", owner.token).send({ version: 4 }).expect(409);
  const approved = await stored(row);
  assert.equal(approved.version, 5);
  assert.equal(approved.title, "New content");
  assert.equal(approved.companyName, owner.companyName);
  await review(admin, approved, "close", {}).expect(400);
  await review(admin, latest, "close").expect(409);
  assert.equal((await logs(admin)).length, 1);
});

test("VER-05: competing employer publication and rejection commit exactly one version and log", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), owner = await createEmployer(ctx, "APPROVED");
  const row = await createInternship(ctx, { employerId: owner.employerId, noExperienceRequired: true, sourceUrl: null });
  const results = await Promise.all([review(admin, row), review(admin, row, "reject")]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const current = await stored(row);
  assert.equal(current.version, 2);
  assert.deepEqual((await logs(admin)).map(l => l.newStatus), [current.status]);
});

test("APR: inactive, expired, unverified, incomplete, fee-bearing and mixed-source listings stay pending", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), owner = await createEmployer(ctx, "APPROVED");
  const create = changes => createInternship(ctx, { employerId: owner.employerId, sourceUrl: null, noExperienceRequired: true, ...changes });
  for (const changes of [{ deadline: new Date(0) }, { description: " " }, { requirements: "Recruitment fee required" },
    { noExperienceRequired: false }, { sourceUrl: "https://example.test" }]) {
    const row = await create(changes);
    await review(admin, row).expect(409);
    assert.deepEqual(await stored(row), row);
  }
  const row = await create({});
  await prisma.user.update({ where: { id: owner.id }, data: { isActive: false } });
  assert.equal((await review(admin, row).expect(409)).body.code, "EMPLOYER_INACTIVE");
  for (const verificationStatus of ["PENDING", "REJECTED", "DEACTIVATED"]) {
    await prisma.employerProfile.update({ where: { id: owner.employerId }, data: { verificationStatus } });
    assert.equal((await review(admin, row).expect(409)).body.code, "EMPLOYER_NOT_APPROVED");
  }
  assert.deepEqual(await stored(row), row);
  assert.deepEqual(await logs(admin), []);
});

test("CUR-04: PostgreSQL log failure rolls back both creation and approval", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx);
  const row = (await authed.post(path, admin.token).send(payload()).expect(201)).body.internship;
  const before = await stored(row);
  const name = "fail_publication_" + randomUUID().replaceAll("-", "");
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected publication failure'; END; $$`),
    prisma.$executeRawUnsafe(`CREATE TRIGGER ${name} BEFORE INSERT ON "ModerationLog"
      FOR EACH ROW WHEN (NEW."adminId" = ${admin.id}) EXECUTE FUNCTION ${name}()`),
  ]);
  try {
    await authed.post(path, admin.token).send(payload()).expect(500);
    await review(admin, row).expect(500);
    assert.deepEqual(await stored(row), before);
    assert.equal(await prisma.internship.count({ where: { curatedById: admin.id } }), 1);
    assert.deepEqual((await logs(admin)).map(l => l.actionType), ["CREATE_INTERNSHIP"]);
  } finally {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`DROP TRIGGER ${name} ON "ModerationLog"`),
      prisma.$executeRawUnsafe(`DROP FUNCTION ${name}()`),
    ]);
  }
});

test("INT-REMOVE: admin can remove an approved listing; it disappears from discovery and cannot be applied to", async t => {
  const ctx = createContext(t), admin = await createAdmin(ctx), student = await createUser(ctx), owner = await createEmployer(ctx, "APPROVED");
  const row = await createInternship(ctx, { employerId: owner.employerId, noExperienceRequired: true, sourceUrl: null, status: "APPROVED" });
  await review(admin, row, "remove", { version: row.version, reason: "Misleading listing" }).expect(200);
  const current = await stored(row);
  assert.deepEqual([current.status, current.version], ["REMOVED", row.version + 1]);
  await authed.get(`/api/internships/${row.id}`, student.token).expect(404);
  await authed.post("/api/applications", student.token).send({ internshipId: row.id }).expect(404);
  const mod = await prisma.moderationLog.findFirst({ where: { targetId: row.id, actionType: "REMOVE_INTERNSHIP" } });
  assert.deepEqual([mod?.previousStatus, mod?.newStatus, mod?.reason], ["APPROVED", "REMOVED", "Misleading listing"]);
  await review(admin, current, "remove", { version: current.version }).expect(409);
});
