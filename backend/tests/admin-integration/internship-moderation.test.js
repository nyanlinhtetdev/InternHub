const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authed,
  createAdmin,
  createContext,
  createInternship,
  prisma,
} = require("./harness");

test("INT-01: admin rejects a pending internship and logs REJECT_INTERNSHIP", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const internship = await createInternship(ctx, { status: "PENDING" });

  const { body } = await authed
    .patch(`/api/admin/internships/${internship.id}/reject`, admin.token)
    .send({ version: internship.version, reason: "Misleading listing" })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.internship.status, "REJECTED");
  assert.equal(body.internship.id, internship.id);

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "REJECT_INTERNSHIP",
      targetType: "INTERNSHIP",
      targetId: internship.id,
    },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "PENDING");
  assert.equal(logs[0].newStatus, "REJECTED");
  assert.equal(logs[0].reason, "Misleading listing");
});

test("INT-02: admin closes an approved internship and logs CLOSE_INTERNSHIP", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const internship = await createInternship(ctx, { status: "APPROVED" });

  const { body } = await authed
    .patch(`/api/admin/internships/${internship.id}/close`, admin.token)
    .send({ version: internship.version })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.internship.status, "CLOSED");

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "CLOSE_INTERNSHIP",
      targetType: "INTERNSHIP",
      targetId: internship.id,
    },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "APPROVED");
  assert.equal(logs[0].newStatus, "CLOSED");
});

test("INT-03: private drafts are protected from admin reads and moderation", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const draft = await createInternship(ctx, {
    status: "DRAFT",
    title: "SECRET DRAFT TITLE",
  });

  const listed = await authed
    .get("/api/admin/internships?status=DRAFT", admin.token)
    .expect(403);
  assert.equal(listed.body.code, "PRIVATE_DRAFT_ACCESS_BLOCKED");
  assert.equal(JSON.stringify(listed.body).includes("SECRET DRAFT TITLE"), false);

  for (const action of ["approve", "reject", "close"]) {
    const { body } = await authed
      .patch(`/api/admin/internships/${draft.id}/${action}`, admin.token)
      .expect(403);
    assert.equal(body.code, "PRIVATE_DRAFT_ACCESS_BLOCKED");
    assert.equal(JSON.stringify(body).includes("SECRET DRAFT TITLE"), false);
  }

  const unchanged = await prisma.internship.findUnique({ where: { id: draft.id } });
  assert.equal(unchanged.status, "DRAFT");

  const logs = await prisma.moderationLog.count({
    where: { adminId: admin.id, targetType: "INTERNSHIP", targetId: draft.id },
  });
  assert.equal(logs, 0);
});

test("INT-04: unowned legacy approval remains PUBLICATION_BLOCKED and is not logged", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const internship = await createInternship(ctx, { status: "PENDING" });

  const { body } = await authed
    .patch(`/api/admin/internships/${internship.id}/approve`, admin.token)
    .send({ version: internship.version })
    .expect(409);

  assert.equal(body.code, "PUBLICATION_BLOCKED");
  assert.equal(body.internship.status, "PENDING");

  const unchanged = await prisma.internship.findUnique({ where: { id: internship.id } });
  assert.equal(unchanged.status, "PENDING");

  const logs = await prisma.moderationLog.count({
    where: { adminId: admin.id, targetType: "INTERNSHIP", targetId: internship.id },
  });
  assert.equal(logs, 0);
});

test("INT-05: invalid internship transitions are rejected without logs", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const approved = await createInternship(ctx, { status: "APPROVED" });
  const pending = await createInternship(ctx, { status: "PENDING" });

  const closePending = await authed
    .patch(`/api/admin/internships/${pending.id}/close`, admin.token)
    .expect(409);
  assert.equal(closePending.body.code, "INVALID_TRANSITION");

  const rejectApproved = await authed
    .patch(`/api/admin/internships/${approved.id}/reject`, admin.token)
    .expect(409);
  assert.equal(rejectApproved.body.code, "INVALID_TRANSITION");

  const logs = await prisma.moderationLog.count({ where: { adminId: admin.id } });
  assert.equal(logs, 0);
});

test("INT-06: concurrent internship rejections change once and log once", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const internship = await createInternship(ctx, { status: "PENDING" });

  const responses = await Promise.all([
    authed.patch(`/api/admin/internships/${internship.id}/reject`, admin.token).send({ version: internship.version }),
    authed.patch(`/api/admin/internships/${internship.id}/reject`, admin.token).send({ version: internship.version }),
  ]);

  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);

  const current = await prisma.internship.findUnique({ where: { id: internship.id } });
  assert.equal(current.status, "REJECTED");

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "REJECT_INTERNSHIP",
      targetType: "INTERNSHIP",
      targetId: internship.id,
    },
  });
  assert.equal(logs.length, 1);
});
