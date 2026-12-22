const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

// Stub generated Prisma client so pure unit tests run without node_modules or a live DB.
const prismaModulePath = require.resolve("../../src/config/prisma");
require.cache[prismaModulePath] = {
  id: prismaModulePath,
  filename: prismaModulePath,
  loaded: true,
  exports: {},
};

const {
  APPLICATION_STATUSES,
  ALLOWED_TRANSITIONS,
  parseParamId,
  parseBodyId,
  parsePage,
  parseStatusFilter,
  normalizeOptionalText,
  isValidStatusTransition,
  buildApplicantSnapshot,
  checkInternshipEligibility,
  ApplicationError,
} = require("../../src/services/application.service");

const {
  readCvSnapshot,
  resolveSnapshotPath,
  sanitizeDownloadName,
  createCvSnapshot,
  removeCvSnapshot,
} = require("../../src/services/cvSnapshot.service");

test("status constants and transitions strictly enforce SUBMITTED -> SELECTED | REJECTED", () => {
  assert.deepEqual(APPLICATION_STATUSES, ["SUBMITTED", "SELECTED", "REJECTED"]);
  assert.deepEqual(ALLOWED_TRANSITIONS, {
    SUBMITTED: ["SELECTED", "REJECTED"],
    SELECTED: [],
    REJECTED: [],
  });

  assert.equal(isValidStatusTransition("SUBMITTED", "SELECTED"), true);
  assert.equal(isValidStatusTransition("SUBMITTED", "REJECTED"), true);
  assert.equal(isValidStatusTransition("SUBMITTED", "SUBMITTED"), false);
  assert.equal(isValidStatusTransition("SELECTED", "REJECTED"), false);
  assert.equal(isValidStatusTransition("SELECTED", "SUBMITTED"), false);
  assert.equal(isValidStatusTransition("REJECTED", "SELECTED"), false);
  assert.equal(isValidStatusTransition("REJECTED", "SUBMITTED"), false);
  assert.equal(isValidStatusTransition("UNKNOWN", "SELECTED"), false);
});

test("checkInternshipEligibility enforces active internal approved-company rules", () => {
  const now = new Date("2026-12-21T00:00:00Z");
  const future = new Date("2027-01-21T00:00:00Z");
  const past = new Date("2026-12-01T00:00:00Z");
  const base = {
    id: 1,
    status: "APPROVED",
    deadline: future,
    employerId: 10,
    sourceUrl: null,
    employer: { id: 10, verificationStatus: "APPROVED" },
  };

  assert.deepEqual(checkInternshipEligibility(base, now), { ok: true });

  // Missing / draft / removed -> 404
  assert.equal(checkInternshipEligibility(null, now).status, 404);
  assert.equal(checkInternshipEligibility({ ...base, status: "DRAFT" }, now).status, 404);
  assert.equal(checkInternshipEligibility({ ...base, status: "REMOVED" }, now).status, 404);

  // External / curated -> 400
  assert.equal(checkInternshipEligibility({ ...base, employerId: null }, now).status, 400);
  assert.equal(
    checkInternshipEligibility({ ...base, sourceUrl: "https://example.com/apply" }, now).status,
    400
  );

  // Unapproved or deactivated company -> 404
  for (const verificationStatus of ["PENDING", "REJECTED", "DEACTIVATED"]) {
    assert.equal(
      checkInternshipEligibility({ ...base, employer: { id: 10, verificationStatus } }, now).status,
      404
    );
  }
  assert.equal(checkInternshipEligibility({ ...base, employer: null }, now).status, 404);

  // Closed / pending / rejected / expired -> 409
  for (const status of ["CLOSED", "PENDING", "REJECTED"]) {
    assert.equal(checkInternshipEligibility({ ...base, status }, now).status, 409);
  }
  assert.equal(checkInternshipEligibility({ ...base, deadline: past }, now).status, 409);
  assert.equal(checkInternshipEligibility({ ...base, deadline: now }, now).status, 409);
  assert.equal(checkInternshipEligibility({ ...base, deadline: null }, now).status, 409);
});

test("buildApplicantSnapshot normalizes blanks, omits profileImage and sensitive fields", () => {
  const snapshot = buildApplicantSnapshot({
    id: 5,
    name: "  Aung Aung  ",
    email: "aung@example.test",
    passwordHash: "secret-hash",
    role: "USER",
    isActive: true,
    studentProfile: {
      phone: "   ",
      university: "UCSY",
      major: "",
      bio: "  Aspiring developer  ",
      skills: ["JavaScript", "  ", "SQL"],
      cvStorageKey: "cvs/5/private.pdf",
      profileImage: "https://example.test/photo.png",
    },
  });

  assert.deepEqual(snapshot, {
    applicantName: "Aung Aung",
    applicantEmail: "aung@example.test",
    applicantPhone: null,
    applicantUniversity: "UCSY",
    applicantMajor: null,
    applicantBio: "Aspiring developer",
    applicantSkills: ["JavaScript", "SQL"],
    applicantResumeUrl: null,
  });
  assert.equal("passwordHash" in snapshot, false);
  assert.equal("profileImage" in snapshot, false);
  assert.equal("applicantProfileImage" in snapshot, false);
  assert.equal("role" in snapshot, false);
  assert.equal("isActive" in snapshot, false);

  const withoutProfile = buildApplicantSnapshot({
    id: 6,
    name: "Su Su",
    email: "su@example.test",
    studentProfile: null,
  });
  assert.deepEqual(withoutProfile, {
    applicantName: "Su Su",
    applicantEmail: "su@example.test",
    applicantPhone: null,
    applicantUniversity: null,
    applicantMajor: null,
    applicantBio: null,
    applicantSkills: [],
    applicantResumeUrl: null,
  });
});

test("legacy application UUIDs resolve only inside the configured private snapshot directory", async t => {
  const fs = require("node:fs/promises");
  const path = require("node:path");
  const root = await fs.mkdtemp(path.join(require("node:os").tmpdir(), "ih-legacy-"));
  const previous = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previous;
    await fs.rm(root, { recursive: true, force: true });
  });
  const key = randomUUID() + ".pdf";
  const content = Buffer.from("synthetic legacy snapshot");
  await fs.mkdir(path.join(root, "applications"));
  await fs.writeFile(path.join(root, "applications", key), content);
  assert.deepEqual(await readCvSnapshot(key), content);
  assert.equal(await readCvSnapshot("../" + key), null);
});

test("validators handle IDs, pages, status filters, and text normalization", () => {
  assert.equal(parseParamId("42"), 42);
  assert.throws(() => parseParamId("0"), ApplicationError);
  assert.throws(() => parseParamId("-1"), ApplicationError);
  assert.throws(() => parseParamId("12abc"), ApplicationError);
  assert.throws(() => parseParamId("999999999999"), ApplicationError);

  assert.equal(parseBodyId(7), 7);
  assert.throws(() => parseBodyId("7"), ApplicationError);
  assert.throws(() => parseBodyId(0), ApplicationError);
  assert.throws(() => parseBodyId(1.5), ApplicationError);

  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage("3"), 3);
  assert.throws(() => parsePage("0"), ApplicationError);

  assert.equal(parseStatusFilter(undefined), "");
  assert.equal(parseStatusFilter("SUBMITTED"), "SUBMITTED");
  assert.throws(() => parseStatusFilter("REVIEWING"), ApplicationError);

  assert.equal(normalizeOptionalText("  hello  "), "hello");
  assert.equal(normalizeOptionalText("   "), null);
  assert.equal(normalizeOptionalText(null), null);
});

test("R2 snapshots preserve content, restrict keys and support cleanup", async () => {
  const fake = require("../fakeR2");
  require("../../src/config/r2").send = fake.send;
  const source = "cvs/99/" + randomUUID() + ".pdf";
  assert.equal(await createCvSnapshot(99, null), null);
  assert.equal(await createCvSnapshot(99, source), null);
  await assert.rejects(createCvSnapshot(1, source));
  const content = Buffer.from("%PDF-1.4\nOriginal CV content\n%%EOF");
  fake.objects.set(source, content);
  const snapshot = await createCvSnapshot(99, source);
  assert.match(snapshot.cvStorageKey, /^applications\/[0-9a-f-]{36}\.pdf$/);
  assert.equal(snapshot.cvOriginalName, "CV.pdf");
  fake.objects.delete(source);
  assert.deepEqual(await readCvSnapshot(snapshot.cvStorageKey), content);
  await removeCvSnapshot(snapshot.cvStorageKey);
  assert.equal(fake.objects.size, 0);
  assert.equal(await readCvSnapshot("applications/../" + source), null);
  assert.equal(await readCvSnapshot(source), null);
  assert.ok(resolveSnapshotPath(randomUUID() + ".pdf"));
  assert.equal(resolveSnapshotPath("../cv/99.pdf"), null);
  assert.equal(sanitizeDownloadName("../../evil\r\n.pdf"), "evil__.pdf");
});
