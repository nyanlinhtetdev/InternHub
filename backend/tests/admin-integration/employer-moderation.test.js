const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authed,
  createAdmin,
  createContext,
  createEmployer,
  prisma,
} = require("./harness");

test("EMP-01: admin approves a pending employer and logs APPROVE_EMPLOYER", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "PENDING", "Approval Co");

  const { body } = await authed
    .patch(`/api/admin/employers/${employer.id}/approve`, admin.token)
    .send({ reason: "Verified documents" })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.changed, true);
  assert.equal(body.employer.verificationStatus, "APPROVED");

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "APPROVE_EMPLOYER",
      targetType: "EMPLOYER",
      targetId: employer.id,
    },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "PENDING");
  assert.equal(logs[0].newStatus, "APPROVED");
  assert.equal(logs[0].reason, "Verified documents");
});

test("EMP-02: admin rejects a pending employer and logs REJECT_EMPLOYER", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "PENDING", "Rejection Co");

  const { body } = await authed
    .patch(`/api/admin/employers/${employer.id}/reject`, admin.token)
    .send({ reason: "Incomplete registration" })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.changed, true);
  assert.equal(body.employer.verificationStatus, "REJECTED");

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "REJECT_EMPLOYER",
      targetType: "EMPLOYER",
      targetId: employer.id,
    },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "PENDING");
  assert.equal(logs[0].newStatus, "REJECTED");
  assert.equal(logs[0].reason, "Incomplete registration");
});

test("EMP-03: a no-op verification does not create another log", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Already Approved Co");

  const { body } = await authed
    .patch(`/api/admin/employers/${employer.id}/approve`, admin.token)
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.changed, false);
  assert.equal(body.employer.verificationStatus, "APPROVED");

  const logs = await prisma.moderationLog.count({
    where: {
      adminId: admin.id,
      targetType: "EMPLOYER",
      targetId: employer.id,
    },
  });
  assert.equal(logs, 0);
});

test("EMP-04: ordinary endpoints cannot reactivate or change a DEACTIVATED employer", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "DEACTIVATED", "Paused Co");

  for (const action of ["approve", "reject"]) {
    const { body } = await authed
      .patch(`/api/admin/employers/${employer.id}/${action}`, admin.token)
      .expect(409);
    assert.equal(body.code, "DEACTIVATED_TRANSITION_BLOCKED");
  }

  const logs = await prisma.moderationLog.count({
    where: { targetType: "EMPLOYER", targetId: employer.id },
  });
  assert.equal(logs, 0);
});

test("EMP-05: concurrent identical approvals change once and log once", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "PENDING", "Concurrent Co");

  const responses = await Promise.all([
    authed.patch(`/api/admin/employers/${employer.id}/approve`, admin.token),
    authed.patch(`/api/admin/employers/${employer.id}/approve`, admin.token),
  ]);

  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  assert.deepEqual(
    responses.map(response => response.body.changed).sort(),
    [false, true],
  );

  const logs = await prisma.moderationLog.findMany({
    where: {
      adminId: admin.id,
      actionType: "APPROVE_EMPLOYER",
      targetType: "EMPLOYER",
      targetId: employer.id,
    },
  });
  assert.equal(logs.length, 1);
});
