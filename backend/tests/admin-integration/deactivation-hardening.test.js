const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { PDFDocument } = require("pdf-lib");
const { resolveSnapshotPath } = require("../../src/services/cvSnapshot.service");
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

  const paused = await createEmployer(ctx, "DEACTIVATED");
  const unsupported = [await createEmployer(ctx, "PENDING"), await createEmployer(ctx, "REJECTED")];
  const profiles = () => prisma.employerProfile.findMany({
    where: { userId: { in: ctx.users } }, orderBy: { id: "asc" },
  });
  const before = await profiles();
  for (const [action, target] of [["deactivate", employer], ["reactivate", paused]]) {
    const endpoint = id => `/api/admin/employers/${id}/${action}`;
    const url = endpoint(target.id);
    const valid = { reason: "x" };
    const failures = [
      [request(app).patch(url), 401],
      [authed.patch(url, student.token), 403],
      [authed.patch(url, target.token), 403],
      ...["abc", 0, -1, "1.1", 2147483648].map(id => [authed.patch(endpoint(id), admin.token), 400]),
      ...[999999, student.id, admin.id].map(id => [authed.patch(endpoint(id), admin.token), 404]),
      ...unsupported.map(row => [authed.patch(endpoint(row.id), admin.token), 409]),
    ];
    for (const [req, status] of failures) {
      const { body } = await req.send(valid).expect(status);
      assert.equal(body.success, false);
      if (status === 409) assert.equal(body.code, action === "deactivate"
        ? "DEACTIVATION_NOT_ALLOWED" : "REACTIVATION_NOT_ALLOWED");
    }
    for (const reason of [undefined, null, "", "   ", 123, [], {}, "a".repeat(1001)]) {
      const { body } = await authed.patch(url, admin.token).send({ reason }).expect(400);
      assert.equal(body.success, false);
      assert.equal(body.code, "VALIDATION_ERROR");
    }
  }
  assert.deepEqual(await profiles(), before);
  const logs = await prisma.moderationLog.count({ where: { adminId: { in: ctx.users } } });
  const audits = await prisma.companyAuditLog.count({ where: { employerId: { in: before.map(p => p.id) } } });
  assert.equal(logs, 0);
  assert.equal(audits, 0);
});

test("EMP-H2: deactivated employer is blocked from applicant HTTP access; owner history preserved; reactivation restores access", async (t) => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const employer = await createEmployer(ctx, "APPROVED", "Access Co");
  const student = await createUser(ctx);
  const originalUploads = process.env.UPLOAD_DIR;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ih-cv-"));
  process.env.UPLOAD_DIR = dir;
  t.after(async () => {
    if (originalUploads === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploads;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Synthetic CV");
  const pdf = Buffer.from(await doc.save());
  await authed.put("/api/profile/cv", student.token).type("application/pdf").send(pdf).expect(200);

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

  const submitted = await authed.post("/api/applications", student.token).send({ internshipId: internship.id }).expect(201);
  const appRow = submitted.body.application;
  const saved = () => prisma.application.findUniqueOrThrow({ where: { id: appRow.id } });
  const original = await saved();
  assert.equal(original.status, "SUBMITTED");
  const detailUrl = `/api/employer/internships/${internship.id}/applicants/${appRow.id}`;
  async function download(url, token) {
    const res = await authed.get(url, token).buffer(true).parse((stream, done) => {
      const chunks = [];
      stream.on("data", chunk => chunks.push(chunk));
      stream.on("end", () => done(null, Buffer.concat(chunks)));
    }).expect(200).expect("Cache-Control", "no-store").expect("X-Content-Type-Options", "nosniff");
    assert.deepEqual(res.body, pdf);
  }
  await download(detailUrl + "/cv", employer.token);

  await authed.patch(`/api/admin/employers/${employer.id}/deactivate`, admin.token).send({ reason: "pause" }).expect(200);

  const listRes = await authed.get(`/api/employer/internships/${internship.id}/applicants`, employer.token).expect(403);
  assert.equal(listRes.body.success, false);
  const detailRes = await authed.get(`/api/employer/internships/${internship.id}/applicants/${appRow.id}`, employer.token).expect(403);
  assert.equal(detailRes.body.success, false);
  const cvRes = await authed.get(`/api/employer/internships/${internship.id}/applicants/${appRow.id}/cv`, employer.token).expect(403);
  assert.equal(cvRes.body.success, false);
  const statusRes = await authed.patch(`/api/employer/internships/${internship.id}/applicants/${appRow.id}/status`, employer.token).send({ status: "SELECTED" }).expect(403);
  assert.equal(statusRes.body.success, false);
  for (const res of [listRes, detailRes, cvRes, statusRes]) {
    assert.deepEqual(res.body, { success: false, message: "Your company is not approved" });
    assert.equal(res.headers["content-disposition"], undefined);
  }

  // existing student history remains accessible to owner
  const myApps = await authed.get(`/api/applications`, student.token).expect(200);
  assert.equal(myApps.body.success, true);
  const mine = myApps.body.applications || myApps.body.items || []; assert.equal(mine.some((a) => a.id === appRow.id), true);

  await authed.get(`/api/applications/${appRow.id}`, student.token).expect(200);
  await download(`/api/applications/${appRow.id}/cv`, student.token);
  assert.deepEqual(await saved(), original);
  assert.deepEqual(await fs.readFile(resolveSnapshotPath(original.cvStorageKey)), pdf);

  await authed.patch(`/api/admin/employers/${employer.id}/reactivate`, admin.token).send({ reason: "resume" }).expect(200);
  const listAfter = await authed.get(`/api/employer/internships/${internship.id}/applicants`, employer.token).expect(200);
  assert.equal(listAfter.body.success, true);
  assert.equal(listAfter.body.items.length, 1);
  const restored = await authed.get(detailUrl, employer.token).expect(200);
  assert.equal(restored.body.application.id, appRow.id);
  assert.equal("cvStorageKey" in restored.body.application, false);
  await download(detailUrl + "/cv", employer.token);
  assert.deepEqual(await saved(), original);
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
  const hidden = [];
  for (const status of ["REJECTED", "REMOVED", "DRAFT"]) {
    hidden.push(await createInternship(ctx, { status, employerId: employer.employerId, sourceUrl: null }));
  }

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
  for (const listing of hidden) {
    await authed.get(`/api/internships/${listing.id}`, student.token).expect(404);
    assert.deepEqual(await prisma.internship.findUnique({ where: { id: listing.id } }), listing);
  }

  // moderation logs filter supports new action types and contain sanitized fields
  const logs = await authed.get(`/api/admin/moderation-logs?actionType=DEACTIVATE_EMPLOYER&targetType=EMPLOYER`, admin.token).expect(200);
  assert.equal(logs.body.success, true);
  assert.ok(logs.body.items.some((l) => l.targetId === employer.id && l.actionType === "DEACTIVATE_EMPLOYER" && l.previousStatus === "APPROVED" && l.newStatus === "DEACTIVATED" && l.reason === "pause"));
  const reLogs = await authed.get(`/api/admin/moderation-logs?actionType=REACTIVATE_EMPLOYER&targetType=EMPLOYER`, admin.token).expect(200);
  assert.ok(reLogs.body.items.some((l) => l.targetId === employer.id && l.actionType === "REACTIVATE_EMPLOYER"));
});

test("EMP-H4: company history redacts unsafe fields and separates audit changes from moderation reasons", async t => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const owner = await createEmployer(ctx, "APPROVED");
  const url = `/api/admin/employers/${owner.id}`;
  await prisma.companyAuditLog.create({ data: {
    employerId: owner.employerId, actorId: owner.id, changes: {
      companyName: { from: "Old Co", to: "New Co" },
      companyWebsite: { from: "https://example.test", to: "https://example.test/?token=private" },
      contactName: { from: "Old Name", to: "Private Name" },
      registrationNumber: { from: null, to: "private" },
      passwordHash: { from: "private", to: "private" },
    },
  } });
  for (const action of ["deactivate", "reactivate"]) {
    await authed.patch(`${url}/${action}`, admin.token).send({ reason: "  private moderator note  " }).expect(200);
  }
  await authed.get(url + "/history", owner.token).expect(403);
  const { body } = await authed.get(url + "/history", admin.token).expect(200);
  assert.equal(body.total, 3);
  assert.deepEqual(body.items.map(row => row.actorId), [admin.id, admin.id, owner.id]);
  assert.deepEqual(body.items.map(row => row.changes), [
    [{ field: "verificationStatus", from: "DEACTIVATED", to: "APPROVED" }],
    [{ field: "verificationStatus", from: "APPROVED", to: "DEACTIVATED" }],
    [
      { field: "companyName", from: "Old Co", to: "New Co" },
      { field: "companyWebsite", redacted: true },
      { field: "contactName", redacted: true },
      { field: "registrationNumber", redacted: true },
    ],
  ]);
  assert.doesNotMatch(JSON.stringify(body), /private|token=|passwordHash/i);
  const logs = await prisma.moderationLog.findMany({ where: { adminId: admin.id } });
  assert.deepEqual(logs.map(row => row.reason), ["private moderator note", "private moderator note"]);
});

test("EMP-H5: unsafe and fee-bearing posts fail validation; valid creation cannot auto-publish", async t => {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const payload = {
    title: "Curated example", companyName: "Sample", location: "Yangon", workType: "REMOTE",
    description: "Build apps", requirements: "JS", deadline: "2099-01-01T00:00:00Z",
    sourceUrl: `https://example.test/${admin.id}`, applicationLinkOrContact: "jobs@example.test",
    noExperienceRequired: true,
  };
  const send = changes => authed.post("/api/admin/internships", admin.token).send({ ...payload, ...changes });
  for (const invalid of [
    { sourceUrl: "javascript:alert(1)" }, { applicationLinkOrContact: "data:text/plain,test" },
    { recruitmentFee: 1 }, { applicationFee: true },
  ]) {
    const result = await send(invalid).expect(400);
    assert.equal(result.body.code, "VALIDATION_ERROR");
  }
  assert.equal(await prisma.internship.count({ where: { sourceUrl: payload.sourceUrl } }), 0);
  assert.equal(await prisma.moderationLog.count({ where: { adminId: admin.id } }), 0);
  const { body } = await send({}).expect(201);
  assert.equal(body.internship.status, "PENDING");
  assert.equal(await prisma.internship.count({ where: { sourceUrl: payload.sourceUrl, status: "APPROVED" } }), 0);
});
