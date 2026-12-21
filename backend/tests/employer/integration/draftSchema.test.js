const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request, prisma, createEmployer } = require("../harness");

test("DB-02/03: title-only employer draft starts at version 1 and stays private", async t => {
  const owner = await createEmployer(t, "APPROVED");
  const reader = await createEmployer(t);
  await prisma.user.update({ where: { id: reader.userId }, data: { role: "USER" } });
  const draft = await prisma.internship.create({
    data: {
      employerId: owner.employerId, companyName: "Test Company",
      title: "Draft " + owner.employerId, status: "DRAFT",
    },
  });
  assert.equal(draft.version, 1);
  assert.equal(draft.employerId, owner.employerId);
  for (const field of ["location", "workType", "description", "requirements", "deadline"]) {
    assert.equal(draft[field], null);
  }
  const get = url => request(app).get(url).auth(reader.token, { type: "bearer" });
  const feed = await get("/api/internships").query({ title: draft.title }).expect(200);
  assert.equal(feed.body.total, 0);
  await get("/api/internships/" + draft.id).expect(404);
  await request(app).put("/api/bookmarks/" + draft.id).auth(reader.token, { type: "bearer" }).expect(404);
  // A pre-existing bookmark must not expose draft content either.
  await prisma.bookmark.create({ data: { userId: reader.userId, internshipId: draft.id } });
  const saved = await get("/api/bookmarks").expect(200);
  assert.equal(saved.body.items[0].available, false);
  assert.notEqual(saved.body.items[0].title, draft.title);
});

test("DB-01/02: complete curated listings retain their pending default and optional owner", async t => {
  const listing = await prisma.internship.create({ data: {
    title: "Curated role", companyName: "Example", location: "Yangon", workType: "REMOTE",
    description: "Example", requirements: "Skills", deadline: new Date(Date.now() + 86400000),
  } });
  t.after(() => prisma.internship.delete({ where: { id: listing.id } }));
  assert.equal(listing.employerId, null);
  assert.equal(listing.status, "PENDING");
  assert.equal(listing.version, 1);
});

test("DB-03: an incomplete draft cannot transition to pending, even with a direct write", async t => {
  const owner = await createEmployer(t);
  const draft = await prisma.internship.create({ data: {
    title: "Unfinished", companyName: "Test Company", employerId: owner.employerId, status: "DRAFT",
  } });
  await assert.rejects(prisma.internship.update({
    where: { id: draft.id }, data: { status: "PENDING", version: { increment: 1 } },
  }), /Internship_complete_unless_draft/);
  const unchanged = await prisma.internship.findUniqueOrThrow({ where: { id: draft.id } });
  assert.equal(unchanged.status, "DRAFT");
  assert.equal(unchanged.version, 1);
});

test("DB-02: a conditional version increment allows only one competing draft edit", async t => {
  const owner = await createEmployer(t);
  const draft = await prisma.internship.create({ data: {
    title: "Initial", companyName: "Test Company", employerId: owner.employerId, status: "DRAFT",
  } });
  const save = title => prisma.internship.updateMany({
    where: { id: draft.id, employerId: owner.employerId, status: "DRAFT", version: draft.version },
    data: { title, version: { increment: 1 } },
  });
  const results = await Promise.all([save("First"), save("Second")]);
  assert.deepEqual(results.map(result => result.count).sort(), [0, 1]);
  const saved = await prisma.internship.findUniqueOrThrow({ where: { id: draft.id } });
  assert.equal(saved.version, 2);
  assert.equal(saved.title, results[0].count ? "First" : "Second");
});
