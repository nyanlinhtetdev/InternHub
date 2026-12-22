const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  app,
  request,
  prisma,
  createContext,
  createUser,
  createEmployer,
  createAdmin,
  createInternship,
  authed,
} = require("./harness");

test("EMP-H1: deactivation/reactivation endpoints enforce auth, role, id, and reason validation without side effects", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const student = await createUser(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Authz Co");

  const cases = [
    { name: "unauthenticated", req: () => request(app).patch(`/api/admin/employers/${employer.id}/deactivate`).send({ reason: "x" }), status: 401 },
    { name: "student", req: () => authed.patch(`/api/admin/employers/${employer.id}/deactivate`, student.token).send({ reason: "x" }), status: 403 },
    { name: "invalid id", req: () => authed.patch(`/api/admin/employers/abc/deactivate`, admin.token).send({ reason: "x" }), status: 400 },
    { name: "missing employer", req: () => authed.patch(`/api/admin/employers/999999/reactivate`, admin.token).send({ reason: "x" }), status: 404 },
    { name: "missing reason", req: () => authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({}), status: 400 },
    { name: "blank reason", req: () => authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "   " }), status: 400 },
    { name: "bad reason type", req: () => authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: 123 }), status: 400 },
    { name: "long reason", req: () => authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "a".repeat(1001) }), status: 400 },
  ];

  for (const c of cases) {
    const res = await c.req().expect(c.status);
    assert.equal(res.body.success, false, c.name);
  }

  const after = await prisma.employerProfile.findUnique({ where: { userId: employer.id }, select: { verificationStatus: true } });
  assert.equal(after.verificationStatus, "APPROVED");
  const logs = await prisma.moderationLog.count({ where: { targetType: "EMPLOYER", targetId: employer.id } });
  const audits = await prisma.companyAuditLog.count({ where: { employerId: employer.employerId } });
  assert.equal(logs, 0);
  assert.equal(audits, 0);
});

test("EMP-H2: deactivated employer is blocked from applicant HTTP access; owner history preserved; reactivation restores access", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Access Co");
  const student = await createUser(ctx);
  // create student profile + fake CV snapshot file
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ih-cv-"));
  const key = `test-cv-${Date.now()}.pdf`;
  const filePath = path.join(dir, key);
  await fs.writeFile(filePath, Buffer.from("%PDF-1.4 test"));
  t.after(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  await prisma.studentProfile.upsert({
    where: { userId: student.id },
    update: { phone: "1", university: "U", major: "CS", bio: "bio", skills: ["JS"], resumeUrl: key },
    create: { userId: student.id, phone: "1", university: "U", major: "CS", bio: "bio", skills: ["JS"], resumeUrl: key },
  });

  const internship = await createInternship(ctx, {
    employerId: employer.employerId,
    companyName: employer.companyName,
    status: "APPROVED",
    sourceUrl: null,
    title: "Access Role",
    location: "Yangon",
    workType: "REMOTE",
    description: "d",
    requirements: "r",
    deadline: new Date(Date.now() + 86400000),
  });

  // create application row directly (existing history) with cvStorageKey pointing to local temp path name pattern not used by resolver;
  // instead test list/detail/status without relying on cv resolver path internals by checking 403 before/after on list/detail.
  const appRow = await prisma.application.create({
    data: {
      userId: student.id,
      internshipId: internship.id,
      status: "SUBMITTED",
      applicantName: "Student",
      applicantEmail: student.email,
      applicantSkills: ["JS"],
      cvStorageKey: "missing-but-not-read.pdf",
      cvOriginalName: "cv.pdf",
    },
    select: { id: true },
  });

  await authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "pause" }).expect(200);

  const listRes = await authed.get(`/api/employer/internships/${internship.id}/applicants`, employer.token).expect(403);
  assert.equal(listRes.body.success, false);
  const detailRes = await authed.get(`/api/employer/internships/${internship.id}/applicants/${appRow.id}`, employer.token).expect(403);
  assert.equal(detailRes.body.success, false);
  const cvRes = await authed.get(`/api/employer/internships/${internship.id}/applicants/${appRow.id}/cv`, employer.token).expect(403);
  assert.equal(cvRes.body.success, false);
  const statusRes = await authed.patch(`/api/employer/internships/${internship.id}/applicants/${appRow.id}/status`, employer.token).send({ status: "SELECTED" }).expect(403);
  assert.equal(statusRes.body.success, false);

  // existing student history remains accessible to owner
  const myApps = await authed.get(`/api/applications`, student.token).expect(200);
  assert.equal(myApps.body.success, true);
  const mine = myApps.body.applications || myApps.body.items || []; assert.equal(mine.some((a) => a.id === appRow.id), true);

  // DB row intact
  const dbRow = await prisma.application.findUnique({ where: { id: appRow.id }, select: { status: true, cvStorageKey: true, cvOriginalName: true } });
  assert.equal(dbRow.status, "SUBMITTED");
  assert.equal(dbRow.cvStorageKey, "missing-but-not-read.pdf");

  await authed.patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token).send({ reason: "resume" }).expect(200);
  const listAfter = await authed.get(`/api/employer/internships/${internship.id}/applicants`, employer.token).expect(200);
  assert.equal(listAfter.body.success, true);
  assert.equal(listAfter.body.items.length, 1);
});

test("EMP-H3: deactivation/reactivation lifecycle preserves listings/history and gates visibility; moderation logs filter supports new actions", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Lifecycle Co");
  const student = await createUser(ctx);

  const approved = await createInternship(ctx, { employerId: employer.employerId, companyName: employer.companyName, status: "APPROVED", sourceUrl: null, title: "Public Role", location: "Yangon", workType: "REMOTE", description: "d", requirements: "r", deadline: new Date(Date.now() + 86400000) });
  const closed = await createInternship(ctx, { employerId: employer.employerId, companyName: employer.companyName, status: "CLOSED", sourceUrl: null, title: "Closed Role", location: "Yangon", workType: "REMOTE", description: "d", requirements: "r", deadline: new Date(Date.now() + 86400000) });
  const pending = await createInternship(ctx, { employerId: employer.employerId, companyName: employer.companyName, status: "PENDING", sourceUrl: null, title: "Pending Role", location: "Yangon", workType: "REMOTE", description: "d", requirements: "r", deadline: new Date(Date.now() + 86400000) });
  const expired = await createInternship(ctx, { employerId: employer.employerId, companyName: employer.companyName, status: "APPROVED", sourceUrl: null, title: "Expired Role", location: "Yangon", workType: "REMOTE", description: "d", requirements: "r", deadline: new Date(Date.now() - 86400000) });

  const before = await authed.get(`/api/internships/${approved.id}`, student.token).expect(200);
  assert.equal(before.body.item.id, approved.id);

  await authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "pause" }).expect(200);

  // public discovery/detail excludes deactivated employer listing
  await authed.get(`/api/internships/${approved.id}`, student.token).expect(404);
  const search = await authed.get(`/api/internships?search=Public`, student.token).expect(200);
  assert.equal(search.body.items.some((i) => i.id === approved.id), false);

  // new application rejected
  await authed.post(`/api/applications`, student.token).send({ internshipId: approved.id }).expect(404);

  // listings preserved in DB
  const rows = await prisma.internship.findMany({ where: { id: { in: [approved.id, closed.id, pending.id, expired.id] } }, select: { id: true, status: true }, orderBy: { id: "asc" } });
  assert.deepEqual(rows.map(r => [r.id, r.status]), [[approved.id, "APPROVED"], [closed.id, "CLOSED"], [pending.id, "PENDING"], [expired.id, "APPROVED"]].sort((a,b)=>a[0]-b[0]));

  await authed.patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token).send({ reason: "resume" }).expect(200);

  const approvedAfter = await authed.get(`/api/internships/${approved.id}`, student.token).expect(200);
  assert.equal(approvedAfter.body.item.available, true);
  const closedAfter = await authed.get(`/api/internships/${closed.id}`, student.token).expect(200);
  assert.equal(closedAfter.body.item.available, false);
  await authed.get(`/api/internships/${pending.id}`, student.token).expect(404);
  const expiredAfter = await authed.get(`/api/internships/${expired.id}`, student.token).expect(200);
  assert.equal(expiredAfter.body.item.available, false);

  // moderation logs filter supports new action types and contain sanitized fields
  const logs = await authed.get(`/api/admin/moderation-logs?actionType=DEACTIVATE_EMPLOYER&targetType=EMPLOYER`, admin.token).expect(200);
  assert.equal(logs.body.success, true);
  assert.ok(logs.body.items.some((l) => l.targetId === employer.id && l.actionType === "DEACTIVATE_EMPLOYER" && l.previousStatus === "APPROVED" && l.newStatus === "DEACTIVATED" && l.reason === "pause"));
  const reLogs = await authed.get(`/api/admin/moderation-logs?actionType=REACTIVATE_EMPLOYER&targetType=EMPLOYER`, admin.token).expect(200);
  assert.ok(reLogs.body.items.some((l) => l.targetId === employer.id && l.actionType === "REACTIVATE_EMPLOYER"));
});
