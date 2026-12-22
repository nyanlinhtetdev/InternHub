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

test("EMP-06: admin deactivates an approved employer with mandatory reason and atomic audits", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Deactivate Co");

  const { body } = await authed
    .patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token)
    .send({ reason: "Policy violation" })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.changed, true);
  assert.equal(body.employer.verificationStatus, "DEACTIVATED");

  const logs = await prisma.moderationLog.findMany({
    where: { adminId: admin.id, actionType: "DEACTIVATE_EMPLOYER", targetType: "EMPLOYER", targetId: employer.id },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "APPROVED");
  assert.equal(logs[0].newStatus, "DEACTIVATED");
  assert.equal(logs[0].reason, "Policy violation");

  const audits = await prisma.companyAuditLog.findMany({
    where: { employerId: employer.profileId, actorId: admin.id },
    orderBy: { id: "desc" },
  });
  assert.equal(audits.length, 1);
  assert.deepEqual(audits[0].changes, { verificationStatus: { from: "APPROVED", to: "DEACTIVATED" } });
});

test("EMP-07: admin reactivates a deactivated employer to APPROVED with mandatory reason", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "DEACTIVATED", "Reactivate Co");

  const { body } = await authed
    .patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token)
    .send({ reason: "Issue resolved" })
    .expect(200);

  assert.equal(body.success, true);
  assert.equal(body.changed, true);
  assert.equal(body.employer.verificationStatus, "APPROVED");

  const logs = await prisma.moderationLog.findMany({
    where: { adminId: admin.id, actionType: "REACTIVATE_EMPLOYER", targetType: "EMPLOYER", targetId: employer.id },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, "DEACTIVATED");
  assert.equal(logs[0].newStatus, "APPROVED");
  assert.equal(logs[0].reason, "Issue resolved");
});

test("EMP-08: deactivation/reactivation validation and unsupported transitions", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const approved = await createEmployer(ctx, "APPROVED", "Approved Val Co");
  const pending = await createEmployer(ctx, "PENDING", "Pending Val Co");
  const deactivated = await createEmployer(ctx, "DEACTIVATED", "Deactivated Val Co");

  for (const payload of [{}, { reason: "" }, { reason: "   " }, { reason: 123 }, { reason: "a".repeat(1001) }]) {
    const res = await authed.patch(`/api/admin/employers/${approved.id}/deactivate`, admin.token).send(payload).expect(400);
    assert.equal(res.body.success, false);
  }

  const badReactivate = await authed.patch(`/api/admin/employers/${pending.id}/reactivate`, admin.token).send({ reason: "nope" }).expect(409);
  assert.equal(badReactivate.body.code, "REACTIVATION_NOT_ALLOWED");

  const badDeactivate = await authed.patch(`/api/admin/employers/${deactivated.id}/deactivate`, admin.token).send({ reason: "nope" }).expect(200);
  assert.equal(badDeactivate.body.changed, false);

  const rejectApproved = await authed.patch(`/api/admin/employers/${approved.id}/reject`, admin.token).send({ reason: "no" }).expect(409);
  assert.equal(rejectApproved.body.code, "DEACTIVATION_REQUIRED");
});

test("EMP-09: reactivation is idempotent and does not duplicate logs", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "DEACTIVATED", "Idempotent Co");

  const first = await authed.patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token).send({ reason: "restore" }).expect(200);
  assert.equal(first.body.changed, true);
  const second = await authed.patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token).send({ reason: "restore again" }).expect(200);
  assert.equal(second.body.changed, false);
  assert.equal(second.body.employer.verificationStatus, "APPROVED");

  const logs = await prisma.moderationLog.count({ where: { targetType: "EMPLOYER", targetId: employer.id, actionType: "REACTIVATE_EMPLOYER" } });
  assert.equal(logs, 1);
});

test("EMP-10: concurrent deactivations produce one state change and one audit/log pair", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Concurrent Deactivate Co");

  const responses = await Promise.all([
    authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "concurrent" }),
    authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "concurrent" }),
  ]);

  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  assert.deepEqual(responses.map(r => r.body.changed).sort(), [false, true]);
  assert.equal((await prisma.moderationLog.count({ where: { targetType: "EMPLOYER", targetId: employer.id, actionType: "DEACTIVATE_EMPLOYER" } })), 1);
  assert.equal((await prisma.companyAuditLog.count({ where: { employerId: employer.profileId, actorId: admin.id } })), 1);
});
