const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const {
  authed,
  createAdmin,
  createContext,
  createEmployer,
  createInternship,
  prisma,
} = require("./harness");

test("LOG-01: employer moderation logs carry correct identifiers and statuses", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "PENDING", "Log Target Co");

  await authed
    .patch(`/api/admin/employers/${employer.id}/reject`, admin.token)
    .send({ reason: "Failed verification" })
    .expect(200);

  const logs = await prisma.moderationLog.findMany({
    where: { adminId: admin.id },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actionType, "REJECT_EMPLOYER");
  assert.equal(logs[0].targetType, "EMPLOYER");
  // Contract in admin.service.js: employer targets use the account userId.
  assert.equal(logs[0].targetId, employer.id);
  assert.equal(logs[0].previousStatus, "PENDING");
  assert.equal(logs[0].newStatus, "REJECTED");
  assert.equal(logs[0].reason, "Failed verification");
  assert.ok(logs[0].createdAt instanceof Date);
});

test("LOG-02: moderation logs filter by action type and target type", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const approvedEmployer = await createEmployer(ctx, "PENDING", "Filter Approve Co");
  const rejectedEmployer = await createEmployer(ctx, "PENDING", "Filter Reject Co");
  const internship = await createInternship(ctx, { status: "PENDING" });

  await authed
    .patch(`/api/admin/employers/${approvedEmployer.id}/approve`, admin.token)
    .expect(200);
  await authed
    .patch(`/api/admin/employers/${rejectedEmployer.id}/reject`, admin.token)
    .expect(200);
  await authed
    .patch(`/api/admin/internships/${internship.id}/reject`, admin.token)
    .send({ version: internship.version })
    .expect(200);

  const byAction = await authed
    .get("/api/admin/moderation-logs?actionType=APPROVE_EMPLOYER", admin.token)
    .expect(200);
  assert.ok(byAction.body.items.length >= 1);
  assert.ok(byAction.body.items.every(item => item.actionType === "APPROVE_EMPLOYER"));
  assert.ok(byAction.body.items.some(item => item.targetId === approvedEmployer.id));

  const byTarget = await authed
    .get("/api/admin/moderation-logs?targetType=INTERNSHIP", admin.token)
    .expect(200);
  assert.ok(byTarget.body.items.length >= 1);
  assert.ok(byTarget.body.items.every(item => item.targetType === "INTERNSHIP"));
  assert.ok(byTarget.body.items.some(item => item.targetId === internship.id));
  assert.equal(
    byTarget.body.items.every(item => item.actionType !== "APPROVE_EMPLOYER"),
    true,
  );
});

test("LOG-03: moderation logs paginate in createdAt/id order", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);

  for (let i = 0; i < 3; i += 1) {
    const employer = await createEmployer(ctx, "PENDING", `Page Co ${i}`);
    await authed
      .patch(`/api/admin/employers/${employer.id}/reject`, admin.token)
      .expect(200);
  }

  const expected = (await prisma.moderationLog.findMany({
    where: { adminId: admin.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  })).map(row => row.id);
  assert.equal(expected.length, 3);

  const pageOne = await authed
    .get("/api/admin/moderation-logs?page=1&pageSize=2", admin.token)
    .expect(200);
  const pageTwo = await authed
    .get("/api/admin/moderation-logs?page=2&pageSize=2", admin.token)
    .expect(200);

  assert.equal(pageOne.body.total, 3);
  assert.equal(pageOne.body.items.length, 2);
  assert.equal(pageTwo.body.items.length, 1);
  assert.deepEqual(pageOne.body.items.map(item => item.id), expected.slice(0, 2));
  assert.deepEqual(pageTwo.body.items.map(item => item.id), expected.slice(2));
  assert.ok(pageOne.body.items[0].admin.id === admin.id);
  assert.equal(pageOne.body.items[0].admin.role, "ADMIN");
});

test("LOG-04: a rolled-back transaction leaves no ModerationLog row", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const marker = `rollback-${randomUUID()}`;

  await assert.rejects(
    prisma.$transaction(async (tx) => {
      await tx.moderationLog.create({
        data: {
          adminId: admin.id,
          actionType: "REJECT_EMPLOYER",
          targetType: "EMPLOYER",
          targetId: admin.id,
          previousStatus: "PENDING",
          newStatus: "REJECTED",
          reason: marker,
        },
      });
      throw new Error("forced rollback");
    }),
    /forced rollback/,
  );

  const count = await prisma.moderationLog.count({ where: { reason: marker } });
  assert.equal(count, 0);
});
