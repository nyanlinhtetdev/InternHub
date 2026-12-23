const test = require("node:test");
const assert = require("node:assert/strict");
const fake = require("../fakeR2");
require("../../src/config/r2").send = fake.send;
const { randomUUID } = require("node:crypto");
const { PDFDocument, StandardFonts } = require("pdf-lib");

// Uses the shared isolated internhub_test harness — never touches internhub_db.
const { app, request, prisma, createEmployer } = require("../employer/harness");
const { registerUser } = require("../../src/services/auth.service");
const {
  removeCvSnapshot,
} = require("../../src/services/cvSnapshot.service");

async function makePdf(label) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 200]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(label, { x: 20, y: 100, size: 12, font });
  return Buffer.from(await doc.save());
}

async function createStudent(t, profileData = {}) {
  const email = `student-${randomUUID()}@example.test`;
  const password = randomUUID() + "A1!";
  const user = await registerUser({
    name: profileData.name || "Test Applicant",
    email,
    password,
    role: "USER",
  });

  if (Object.keys(profileData).length > 0) {
    await prisma.studentProfile.update({
      where: { userId: user.id },
      data: {
        ...(profileData.phone !== undefined && { phone: profileData.phone }),
        ...(profileData.university !== undefined && { university: profileData.university }),
        ...(profileData.major !== undefined && { major: profileData.major }),
        ...(profileData.bio !== undefined && { bio: profileData.bio }),
        ...(profileData.skills !== undefined && { skills: profileData.skills }),
      },
    });
  }

  t.after(async () => {
    const apps = await prisma.application.findMany({
      where: { userId: user.id },
      select: { cvStorageKey: true },
    });
    for (const row of apps) {
      await removeCvSnapshot(row.cvStorageKey);
    }
    await prisma.application.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  });

  const { body } = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return { userId: user.id, email, token: body.token };
}

async function uploadProfileCv(token, pdfBuffer) {
  await request(app)
    .put("/api/profile/cv")
    .auth(token, { type: "bearer" })
    .set("Content-Type", "application/pdf")
    .send(pdfBuffer)
    .expect(200);
}

async function createInternship(t, employerId, overrides = {}) {
  const row = await prisma.internship.create({
    data: {
      title: "Backend Intern",
      companyName: "Test Company",
      location: "Yangon",
      workType: "REMOTE",
      noExperienceRequired: true,
      description: "Build APIs",
      requirements: "Node.js",
      deadline: new Date("2099-06-01T00:00:00.000Z"),
      status: "APPROVED",
      employerId,
      ...overrides,
    },
  });

  t.after(async () => {
    const apps = await prisma.application.findMany({
      where: { internshipId: row.id },
      select: { cvStorageKey: true },
    });
    for (const appRow of apps) {
      await removeCvSnapshot(appRow.cvStorageKey);
    }
    await prisma.application.deleteMany({ where: { internshipId: row.id } });
    await prisma.internship.delete({ where: { id: row.id } }).catch(() => {});
  });

  return row;
}

async function listSnapshotFiles() {
  return [...fake.objects.keys()].filter(key => key.startsWith("applications/"));
}

test("submission requires an uploaded profile CV", async (t) => {
  const employer = await createEmployer(t, "APPROVED");
  const student = await createStudent(t);
  const internship = await createInternship(t, employer.employerId);

  const res = await request(app)
    .post("/api/applications")
    .auth(student.token, { type: "bearer" })
    .send({ internshipId: internship.id })
    .expect(400);

  assert.equal(res.body.success, false);
  assert.match(res.body.message, /upload a PDF CV/i);
});

test("storage outage preserves the profile CV and prevents partial application submission", async t => {
  const employer = await createEmployer(t, "APPROVED");
  const student = await createStudent(t);
  const internship = await createInternship(t, employer.employerId);
  const pdf = await makePdf("Current CV");
  await uploadProfileCv(student.token, pdf);
  const profile = () => prisma.studentProfile.findUniqueOrThrow({ where: { userId: student.userId } });
  const before = await profile();
  const snapshots = await listSnapshotFiles();
  t.mock.method(require("../../src/config/r2"), "send", async () => { throw new Error("Fixture outage"); });
  await request(app).put("/api/profile/cv").auth(student.token, { type: "bearer" })
    .type("application/pdf").send(pdf).expect(503);
  await request(app).post("/api/applications").auth(student.token, { type: "bearer" })
    .send({ internshipId: internship.id }).expect(500);
  assert.deepEqual(await profile(), before);
  assert.deepEqual(fake.objects.get(before.cvStorageKey), pdf);
  assert.deepEqual(await listSnapshotFiles(), snapshots);
  assert.equal(await prisma.application.count({ where: { internshipId: internship.id } }), 0);
});

test("external, curated, draft, removed, deactivated, and inactive listings reject applications", async (t) => {
  const approved = await createEmployer(t, "APPROVED");
  const deactivated = await createEmployer(t, "DEACTIVATED");
  const pendingEmployer = await createEmployer(t, "PENDING");
  const student = await createStudent(t);
  await uploadProfileCv(student.token, await makePdf("Eligibility CV"));

  const cases = [
    [await createInternship(t, approved.employerId, { sourceUrl: "https://external.example/apply" }), 400],
    [await createInternship(t, null, { sourceUrl: null }), 400],
    [await createInternship(t, approved.employerId, { status: "DRAFT" }), 404],
    [await createInternship(t, approved.employerId, { status: "REMOVED" }), 404],
    [await createInternship(t, deactivated.employerId, { status: "APPROVED" }), 404],
    [await createInternship(t, pendingEmployer.employerId, { status: "APPROVED" }), 404],
    [await createInternship(t, approved.employerId, { status: "CLOSED" }), 409],
    [await createInternship(t, approved.employerId, { status: "PENDING" }), 409],
    [await createInternship(t, approved.employerId, { status: "REJECTED" }), 409],
    [await createInternship(t, approved.employerId, { deadline: new Date("2020-01-01T00:00:00Z") }), 409],
  ];

  for (const [listing, expectedStatus] of cases) {
    await request(app)
      .post("/api/applications")
      .auth(student.token, { type: "bearer" })
      .send({ internshipId: listing.id })
      .expect(expectedStatus);
  }
});

test("duplicate submission (sequential & concurrent) returns 409 and leaves no orphan CV snapshots", async (t) => {
  const employer = await createEmployer(t, "APPROVED");
  const student = await createStudent(t);
  const internship = await createInternship(t, employer.employerId);
  await uploadProfileCv(student.token, await makePdf("Concurrent CV"));

  const beforeFiles = await listSnapshotFiles();
  const [r1, r2] = await Promise.all([
    request(app)
      .post("/api/applications")
      .auth(student.token, { type: "bearer" })
      .send({ internshipId: internship.id }),
    request(app)
      .post("/api/applications")
      .auth(student.token, { type: "bearer" })
      .send({ internshipId: internship.id }),
  ]);

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  // Repeat sequential attempt must also return 409
  await request(app)
    .post("/api/applications")
    .auth(student.token, { type: "bearer" })
    .send({ internshipId: internship.id })
    .expect(409);

  const count = await prisma.application.count({
    where: { userId: student.userId, internshipId: internship.id },
  });
  assert.equal(count, 1);

  const afterFiles = await listSnapshotFiles();
  assert.equal(afterFiles.length - beforeFiles.length, 1);
});

test("CV snapshot is independent of later profile CV updates/deletions and sends security headers", async (t) => {
  const employer = await createEmployer(t, "APPROVED");
  const student = await createStudent(t, {
    university: "UCSY",
    major: "CS",
    skills: ["Node.js", "PostgreSQL"],
    phone: "   ",
  });
  const internship = await createInternship(t, employer.employerId);

  const pdfV1 = await makePdf("Version 1 Submitted CV");
  const pdfV2 = await makePdf("Version 2 Updated CV");
  await uploadProfileCv(student.token, pdfV1);

  const current = await prisma.studentProfile.findUnique({ where: { userId: student.userId } });
  assert.ok(current.cvStorageKey.startsWith("cvs/" + student.userId + "/"));
  const profileResponse = await request(app).get("/api/profile")
    .auth(student.token, { type: "bearer" }).expect(200);
  assert.equal("cvStorageKey" in profileResponse.body.profile.studentProfile, false);
  const createRes = await request(app)
    .post("/api/applications")
    .auth(student.token, { type: "bearer" })
    .send({ internshipId: internship.id, coverNote: "  Excited to apply  " })
    .expect(201);

  const appId = createRes.body.application.id;
  assert.equal(createRes.body.application.status, "SUBMITTED");
  assert.equal(createRes.body.application.applicantPhone, null);
  assert.equal(createRes.body.application.coverNote, "Excited to apply");
  assert.equal("cvStorageKey" in createRes.body.application, false);

  const stored = await prisma.application.findUnique({ where: { id: appId } });
  assert.match(stored.cvStorageKey, /^applications\/[a-f0-9-]{36}\.pdf$/);
  const dashboard = await request(app).get("/api/employer/dashboard")
    .auth(employer.token, { type: "bearer" }).expect(200);
  assert.equal(dashboard.body.applications.total, 1);
  assert.equal(dashboard.body.applications.awaiting, 1);
  assert.equal(dashboard.body.applications.recent[0].id, appId);
  const listings = await request(app).get("/api/employer/internships")
    .auth(employer.token, { type: "bearer" }).expect(200);
  assert.equal(listings.body.items.find(row => row.id === internship.id).applicantCount, 1);

  // Replace then delete profile CV
  await uploadProfileCv(student.token, pdfV2);
  await request(app).delete("/api/profile/cv").auth(student.token, { type: "bearer" }).expect(200);

  const studentDownload = await request(app)
    .get(`/api/applications/${appId}/cv`)
    .auth(student.token, { type: "bearer" })
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    })
    .expect(200)
    .expect("Cache-Control", "no-store")
    .expect("X-Content-Type-Options", "nosniff");
  assert.deepEqual(studentDownload.body, pdfV1);

  await prisma.internship.update({ where: { id: internship.id }, data: { status: "CLOSED" } });
  const employerDownload = await request(app)
    .get(`/api/employer/internships/${internship.id}/applicants/${appId}/cv`)
    .auth(employer.token, { type: "bearer" })
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    })
    .expect(200)
    .expect("Cache-Control", "no-store")
    .expect("X-Content-Type-Options", "nosniff");
  assert.deepEqual(employerDownload.body, pdfV1);
  await request(app)
    .patch(`/api/employer/internships/${internship.id}/applicants/${appId}/status`)
    .auth(employer.token, { type: "bearer" }).send({ status: "SELECTED" }).expect(200);
  const reviewed = await request(app).get("/api/employer/dashboard")
    .auth(employer.token, { type: "bearer" }).expect(200);
  assert.equal(reviewed.body.applications.awaiting, 0);
  assert.equal(reviewed.body.applications.total, 1);
});

test("authorization isolates students and employers, includes university/skills, and enforces final status transitions", async (t) => {
  const employerA = await createEmployer(t, "APPROVED");
  const employerB = await createEmployer(t, "APPROVED");
  const unapprovedEmployer = await createEmployer(t, "PENDING");
  const studentA = await createStudent(t, {
    name: "Aung Aung",
    university: "UCSY",
    skills: ["React", "TypeScript"],
  });
  const studentB = await createStudent(t, { name: "Su Su" });
  const internshipA = await createInternship(t, employerA.employerId);
  const internshipA2 = await createInternship(t, employerA.employerId, { title: "QA Intern" });

  await uploadProfileCv(studentA.token, await makePdf("Student A CV"));
  const { body: created } = await request(app)
    .post("/api/applications")
    .auth(studentA.token, { type: "bearer" })
    .send({ internshipId: internshipA.id })
    .expect(201);
  const appId = created.application.id;

  // Unauthenticated & wrong-role checks
  await request(app).get("/api/applications").expect(401);
  await request(app).get(`/api/employer/internships/${internshipA.id}/applicants`).expect(401);
  await request(app).get("/api/applications").auth(employerA.token, { type: "bearer" }).expect(403);
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants`)
    .auth(studentA.token, { type: "bearer" })
    .expect(403);
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants`)
    .auth(unapprovedEmployer.token, { type: "bearer" })
    .expect(403);

  // Cross-user isolation
  await request(app)
    .get(`/api/applications/${appId}`)
    .auth(studentB.token, { type: "bearer" })
    .expect(404);
  await request(app)
    .get(`/api/applications/${appId}/cv`)
    .auth(studentB.token, { type: "bearer" })
    .expect(404);

  // Cross-employer and mismatched-internship isolation
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants`)
    .auth(employerB.token, { type: "bearer" })
    .expect(404);
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants/${appId}`)
    .auth(employerB.token, { type: "bearer" })
    .expect(404);
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants/${appId}/cv`)
    .auth(employerB.token, { type: "bearer" })
    .expect(404);
  await request(app)
    .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
    .auth(employerB.token, { type: "bearer" })
    .send({ status: "SELECTED" })
    .expect(404);
  await request(app)
    .get(`/api/employer/internships/${internshipA2.id}/applicants/${appId}`)
    .auth(employerA.token, { type: "bearer" })
    .expect(404);

  // Employer A list includes applicantUniversity and applicantSkills
  const listRes = await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants?search=Aung&status=SUBMITTED`)
    .auth(employerA.token, { type: "bearer" })
    .expect(200);
  assert.equal(listRes.body.total, 1);
  assert.equal(listRes.body.items[0].applicantUniversity, "UCSY");
  assert.deepEqual(listRes.body.items[0].applicantSkills, ["React", "TypeScript"]);

  // Invalid status enum -> 400
  await request(app)
    .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
    .auth(employerA.token, { type: "bearer" })
    .send({ status: "REVIEWING" })
    .expect(400);

  // Concurrent status decisions: exactly one wins (200) and one gets 409
  const [d1, d2] = await Promise.all([
    request(app)
      .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
      .auth(employerA.token, { type: "bearer" })
      .send({ status: "SELECTED" }),
    request(app)
      .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
      .auth(employerA.token, { type: "bearer" })
      .send({ status: "REJECTED" }),
  ]);
  assert.deepEqual([d1.status, d2.status].sort(), [200, 409]);

  // Further transitions from final state rejected with 409
  await request(app)
    .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
    .auth(employerA.token, { type: "bearer" })
    .send({ status: "SELECTED" })
    .expect(409);
  await request(app)
    .patch(`/api/employer/internships/${internshipA.id}/applicants/${appId}/status`)
    .auth(employerA.token, { type: "bearer" })
    .send({ status: "REJECTED" })
    .expect(409);

  // Student sees updated final status and employer keeps access after closing internship
  const winningStatus = d1.status === 200 ? "SELECTED" : "REJECTED";
  const studentView = await request(app)
    .get(`/api/applications/${appId}`)
    .auth(studentA.token, { type: "bearer" })
    .expect(200);
  assert.equal(studentView.body.application.status, winningStatus);
  assert.ok(studentView.body.application.decidedAt);

  await prisma.internship.update({
    where: { id: internshipA.id },
    data: { status: "CLOSED" },
  });
  await request(app)
    .get(`/api/employer/internships/${internshipA.id}/applicants/${appId}`)
    .auth(employerA.token, { type: "bearer" })
    .expect(200);
});
