const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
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
  getProfileCvPath,
  getApplicationsCvDir,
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
      resumeUrl: "  ",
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

test("cvSnapshot service handles UPLOAD_DIR, atomic snapshots, independence, cleanup, and path traversal", async () => {
  const originalUploadDir = process.env.UPLOAD_DIR;
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "internhub-cv-test-"));
  process.env.UPLOAD_DIR = tempRoot;

  try {
    // Missing profile CV returns null
    assert.equal(await createCvSnapshot(99), null);

    // Seed profile CV
    const profileCvPath = getProfileCvPath(99);
    await fs.mkdir(path.dirname(profileCvPath), { recursive: true });
    const originalContent = Buffer.from("%PDF-1.4\nOriginal CV content\n%%EOF\n");
    await fs.writeFile(profileCvPath, originalContent);

    // Create independent snapshot
    const snapshot = await createCvSnapshot(99);
    assert.ok(snapshot);
    assert.match(snapshot.cvStorageKey, /^[0-9a-f-]{36}\.pdf$/i);
    assert.equal(snapshot.cvOriginalName, "CV.pdf");

    const snapshotPath = resolveSnapshotPath(snapshot.cvStorageKey);
    assert.ok(snapshotPath);
    assert.ok(snapshotPath.startsWith(path.resolve(getApplicationsCvDir()) + path.sep));
    assert.deepEqual(await fs.readFile(snapshotPath), originalContent);

    // Updating and deleting profile CV does not affect existing snapshot
    await fs.writeFile(profileCvPath, Buffer.from("%PDF-1.4\nUpdated CV content\n%%EOF\n"));
    assert.deepEqual(await fs.readFile(snapshotPath), originalContent);
    await fs.unlink(profileCvPath);
    assert.deepEqual(await fs.readFile(snapshotPath), originalContent);

    // Cleanup removes snapshot and ignores repeat calls
    await removeCvSnapshot(snapshot.cvStorageKey);
    await assert.rejects(() => fs.access(snapshotPath));
    await removeCvSnapshot(snapshot.cvStorageKey);

    // Invalid PDF rejected cleanly
    await fs.writeFile(profileCvPath, Buffer.from("not a pdf file"));
    await assert.rejects(
      () => createCvSnapshot(99),
      (error) => error.code === "INVALID_CV_PDF"
    );

    // Path traversal & non-UUID keys rejected
    const sampleUuid = `${randomUUID()}.pdf`;
    assert.ok(resolveSnapshotPath(sampleUuid));
    assert.equal(resolveSnapshotPath(`../cv/${sampleUuid}`), null);
    assert.equal(resolveSnapshotPath(`..\\cv\\${sampleUuid}`), null);
    assert.equal(resolveSnapshotPath(path.join(tempRoot, "cv", "99.pdf")), null);
    assert.equal(resolveSnapshotPath("99.pdf"), null);
    assert.equal(resolveSnapshotPath("cv/99.pdf"), null);
    assert.equal(resolveSnapshotPath("../secret.txt"), null);
    assert.equal(resolveSnapshotPath(""), null);

    // Filename sanitization
    assert.equal(sanitizeDownloadName("CV.pdf"), "CV.pdf");
    assert.equal(sanitizeDownloadName("../../evil\r\n.pdf"), "evil__.pdf");
    assert.equal(sanitizeDownloadName("resume"), "resume.pdf");
  } finally {
    if (originalUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploadDir;
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
