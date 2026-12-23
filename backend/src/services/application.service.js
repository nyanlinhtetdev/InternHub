const prisma = require("../config/prisma");
const {
  createCvSnapshot,
  removeCvSnapshot,
  readCvSnapshot,
  sanitizeDownloadName,
} = require("./cvSnapshot.service");

const MAX_INT = 2147483647;
const PAGE_SIZE = 10;
const MAX_COVER_NOTE_LENGTH = 2000;

const APPLICATION_STATUSES = Object.freeze(["SUBMITTED", "SELECTED", "REJECTED"]);
const DECISION_STATUSES = Object.freeze(["SELECTED", "REJECTED"]);
const ALLOWED_TRANSITIONS = Object.freeze({
  SUBMITTED: Object.freeze(["SELECTED", "REJECTED"]),
  SELECTED: Object.freeze([]),
  REJECTED: Object.freeze([]),
});

class ApplicationError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function parseParamId(raw, label = "ID") {
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw) || Number(raw) > MAX_INT) {
    throw new ApplicationError(400, `Invalid ${label}.`);
  }
  return Number(raw);
}

function parseBodyId(raw, label = "internshipId") {
  if (!Number.isInteger(raw) || raw < 1 || raw > MAX_INT) {
    throw new ApplicationError(400, `Invalid ${label}.`, { [label]: "Select a valid internship." });
  }
  return raw;
}

function parsePage(raw) {
  if (raw === undefined || raw === "") return 1;
  if (typeof raw !== "string" || !/^[1-9]\d{0,5}$/.test(raw)) {
    throw new ApplicationError(400, "Invalid page number.");
  }
  return Number(raw);
}

function parseStatusFilter(raw) {
  if (raw === undefined || raw === "") return "";
  if (typeof raw !== "string" || !APPLICATION_STATUSES.includes(raw)) {
    throw new ApplicationError(400, "Invalid status filter.");
  }
  return raw;
}

function normalizeOptionalText(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function isValidStatusTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

function buildApplicantSnapshot(user) {
  const profile = user.studentProfile || null;
  const skills = Array.isArray(profile?.skills)
    ? profile.skills.map((skill) => (typeof skill === "string" ? skill.trim() : "")).filter(Boolean)
    : [];

  return {
    applicantName: user.name.trim(),
    applicantEmail: user.email,
    applicantPhone: normalizeOptionalText(profile?.phone),
    applicantUniversity: normalizeOptionalText(profile?.university),
    applicantMajor: normalizeOptionalText(profile?.major),
    applicantBio: normalizeOptionalText(profile?.bio),
    applicantSkills: skills,
    applicantResumeUrl: null,
  };
}

function checkInternshipEligibility(internship, now = new Date()) {
  if (!internship || internship.status === "DRAFT" || internship.status === "REMOVED") {
    return { ok: false, status: 404, message: "Internship unavailable." };
  }
  if (internship.employerId === null || internship.sourceUrl !== null) {
    return {
      ok: false,
      status: 400,
      message: "External internships must be applied to using their original application link.",
    };
  }
  if (!internship.employer || internship.employer.verificationStatus !== "APPROVED") {
    return { ok: false, status: 404, message: "Internship unavailable." };
  }
  if (internship.status !== "APPROVED") {
    return { ok: false, status: 409, message: "Applications are not open for this internship." };
  }
  if (!internship.deadline || internship.deadline <= now) {
    return { ok: false, status: 409, message: "The application deadline for this internship has passed." };
  }
  return { ok: true };
}

function presentInternshipSummary(internship, now = new Date()) {
  const displayStatus =
    internship.status === "APPROVED" && internship.deadline && internship.deadline <= now
      ? "EXPIRED"
      : internship.status;
  return {
    id: internship.id,
    title: internship.title,
    companyName: internship.companyName,
    location: internship.location,
    workType: internship.workType,
    deadline: internship.deadline,
    status: internship.status,
    displayStatus,
  };
}

const applicationSnapshotSelect = {
  id: true,
  internshipId: true,
  status: true,
  coverNote: true,
  applicantName: true,
  applicantEmail: true,
  applicantPhone: true,
  applicantUniversity: true,
  applicantMajor: true,
  applicantBio: true,
  applicantSkills: true,
  applicantResumeUrl: true,
  cvOriginalName: true,
  decidedAt: true,
  createdAt: true,
  updatedAt: true,
};

const internshipSummarySelect = {
  id: true,
  title: true,
  companyName: true,
  location: true,
  workType: true,
  deadline: true,
  status: true,
};

function presentUserApplication(row, now = new Date()) {
  return {
    id: row.id,
    internshipId: row.internshipId,
    status: row.status,
    coverNote: row.coverNote,
    applicantName: row.applicantName,
    applicantEmail: row.applicantEmail,
    applicantPhone: row.applicantPhone,
    applicantUniversity: row.applicantUniversity,
    applicantMajor: row.applicantMajor,
    applicantBio: row.applicantBio,
    applicantSkills: row.applicantSkills,
    applicantResumeUrl: row.applicantResumeUrl,
    cvOriginalName: row.cvOriginalName,
    decidedAt: row.decidedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row.internship && { internship: presentInternshipSummary(row.internship, now) }),
  };
}

function presentEmployerApplication(row) {
  return {
    id: row.id,
    internshipId: row.internshipId,
    status: row.status,
    coverNote: row.coverNote,
    applicantName: row.applicantName,
    applicantEmail: row.applicantEmail,
    applicantPhone: row.applicantPhone,
    applicantUniversity: row.applicantUniversity,
    applicantMajor: row.applicantMajor,
    applicantBio: row.applicantBio,
    applicantSkills: row.applicantSkills,
    applicantResumeUrl: row.applicantResumeUrl,
    cvOriginalName: row.cvOriginalName,
    decidedAt: row.decidedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const applicantUserSelect = {
  id: true,
  name: true,
  email: true,
  studentProfile: {
    select: {
      phone: true,
      university: true,
      major: true,
      bio: true,
      skills: true,
      cvStorageKey: true,
    },
  },
};

const internshipEligibilitySelect = {
  id: true,
  status: true,
  deadline: true,
  employerId: true,
  sourceUrl: true,
  employer: {
    select: {
      id: true,
      verificationStatus: true,
    },
  },
};

async function submitApplication(userId, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApplicationError(400, "Invalid application payload.");
  }

  const allowedKeys = new Set(["internshipId", "coverNote"]);
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    throw new ApplicationError(400, "Invalid application fields.");
  }

  const internshipId = parseBodyId(body.internshipId, "internshipId");

  let coverNote = null;
  if (body.coverNote !== undefined && body.coverNote !== null) {
    if (typeof body.coverNote !== "string") {
      throw new ApplicationError(400, "Cover note must be text.", { coverNote: "Enter text." });
    }
    const trimmed = body.coverNote.trim();
    if (trimmed.length > MAX_COVER_NOTE_LENGTH) {
      throw new ApplicationError(400, `Cover note must be ${MAX_COVER_NOTE_LENGTH} characters or fewer.`, {
        coverNote: `Maximum ${MAX_COVER_NOTE_LENGTH} characters.`,
      });
    }
    coverNote = trimmed || null;
  }

  // Fast pre-checks before copying the CV snapshot to R2.
  const precheckInternship = await prisma.internship.findUnique({
    where: { id: internshipId },
    select: internshipEligibilitySelect,
  });
  const precheck = checkInternshipEligibility(precheckInternship);
  if (!precheck.ok) {
    throw new ApplicationError(precheck.status, precheck.message);
  }

  const existing = await prisma.application.findUnique({
    where: { userId_internshipId: { userId, internshipId } },
    select: { id: true },
  });
  if (existing) {
    throw new ApplicationError(409, "You have already applied to this internship.");
  }

  const applicant = await prisma.user.findUnique({
    where: { id: userId },
    select: applicantUserSelect,
  });
  if (!applicant) {
    throw new ApplicationError(404, "Applicant account not found.");
  }

  const source = applicant.studentProfile?.cvStorageKey;
  const snapshot = await createCvSnapshot(userId, source);
  if (!snapshot) {
    throw new ApplicationError(400, "Please upload a PDF CV in your profile before applying.");
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      // Lock employer and internship rows to serialize against deactivation, removal, or closing.
      await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE id = ${precheckInternship.employerId} FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM "Internship" WHERE id = ${internshipId} FOR SHARE`;

      const internship = await tx.internship.findUnique({
        where: { id: internshipId },
        select: internshipEligibilitySelect,
      });
      const eligibility = checkInternshipEligibility(internship, new Date());
      if (!eligibility.ok) {
        throw new ApplicationError(eligibility.status, eligibility.message);
      }

      await tx.$queryRaw`SELECT id FROM "StudentProfile" WHERE "userId" = ${userId} FOR SHARE`;
      const freshApplicant = await tx.user.findUnique({
        where: { id: userId },
        select: applicantUserSelect,
      });
      if (!freshApplicant) {
        throw new ApplicationError(404, "Applicant account not found.");
      }

      if (freshApplicant.studentProfile?.cvStorageKey !== source) {
        throw new ApplicationError(409, "Your CV changed. Review it and try again.");
      }
      return tx.application.create({
        data: {
          userId,
          internshipId,
          status: "SUBMITTED",
          coverNote,
          ...buildApplicantSnapshot(freshApplicant),
          cvStorageKey: snapshot.cvStorageKey,
          cvOriginalName: snapshot.cvOriginalName,
        },
        select: {
          ...applicationSnapshotSelect,
          internship: { select: internshipSummarySelect },
        },
      });
    });

    return { application: presentUserApplication(created) };
  } catch (error) {
    await removeCvSnapshot(snapshot.cvStorageKey);
    if (error instanceof ApplicationError) throw error;
    if (error.code === "P2002") {
      throw new ApplicationError(409, "You have already applied to this internship.");
    }
    throw error;
  }
}

async function listUserApplications(userId, query = {}) {
  const status = parseStatusFilter(query.status);
  const page = parsePage(query.page);
  const where = {
    userId,
    ...(status && { status }),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.application.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        ...applicationSnapshotSelect,
        internship: { select: internshipSummarySelect },
      },
    }),
    prisma.application.count({ where }),
  ]);

  const now = new Date();
  return {
    items: rows.map((row) => presentUserApplication(row, now)),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

async function getUserApplication(userId, rawApplicationId) {
  const applicationId = parseParamId(rawApplicationId, "application ID");
  const row = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: {
      ...applicationSnapshotSelect,
      internship: { select: internshipSummarySelect },
    },
  });

  if (!row) {
    throw new ApplicationError(404, "Application not found.");
  }

  return { application: presentUserApplication(row) };
}

async function getUserApplicationCv(userId, rawApplicationId) {
  const applicationId = parseParamId(rawApplicationId, "application ID");
  const row = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: { cvStorageKey: true, cvOriginalName: true },
  });

  if (!row) {
    throw new ApplicationError(404, "CV unavailable.");
  }

  const pdf = await readCvSnapshot(row.cvStorageKey);
  if (!pdf) {
    throw new ApplicationError(404, "CV unavailable.");
  }

  return { pdf, filename: sanitizeDownloadName(row.cvOriginalName) };
}

async function findOwnedInternship(db, employerId, internshipId) {
  const internship = await db.internship.findFirst({
    where: { id: internshipId, employerId },
    select: internshipSummarySelect,
  });

  if (!internship || internship.status === "REMOVED") {
    throw new ApplicationError(404, "Internship not found.");
  }

  return internship;
}

async function requireApprovedEmployer(employerId) {
  const owner = await prisma.employerProfile.findUnique({
    where: { id: employerId },
    select: { verificationStatus: true },
  });
  if (!owner || owner.verificationStatus !== "APPROVED") {
    throw new ApplicationError(403, "Your company is not approved.");
  }
}

async function listInternshipApplicants(employerId, rawInternshipId, query = {}) {
  const internshipId = parseParamId(rawInternshipId, "internship ID");
  const status = parseStatusFilter(query.status);
  const page = parsePage(query.page);
  const search = query.search === undefined ? "" : query.search;

  if (typeof search !== "string") {
    throw new ApplicationError(400, "Invalid search query.");
  }

  await requireApprovedEmployer(employerId);
  const trimmedSearch = search.trim();
  const internship = await findOwnedInternship(prisma, employerId, internshipId);

  const where = {
    internshipId: internship.id,
    ...(status && { status }),
    ...(trimmedSearch && {
      applicantName: { contains: trimmedSearch, mode: "insensitive" },
    }),
  };

  const [rows, total, unfilteredTotal] = await prisma.$transaction([
    prisma.application.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        status: true,
        applicantName: true,
        applicantEmail: true,
        applicantUniversity: true,
        applicantSkills: true,
        cvOriginalName: true,
        decidedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.application.count({ where }),
    ...(status || trimmedSearch ? [prisma.application.count({ where: { internshipId } })] : []),
  ]);

  return {
    internship: presentInternshipSummary(internship),
    items: rows,
    applicantCount: unfilteredTotal ?? total,
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

async function getInternshipApplicant(employerId, rawInternshipId, rawApplicationId) {
  const internshipId = parseParamId(rawInternshipId, "internship ID");
  const applicationId = parseParamId(rawApplicationId, "application ID");
  await requireApprovedEmployer(employerId);
  const internship = await findOwnedInternship(prisma, employerId, internshipId);

  const row = await prisma.application.findFirst({
    where: { id: applicationId, internshipId: internship.id },
    select: applicationSnapshotSelect,
  });

  if (!row) {
    throw new ApplicationError(404, "Application not found.");
  }

  return {
    internship: presentInternshipSummary(internship),
    application: presentEmployerApplication(row),
  };
}

async function updateApplicationStatus(employerId, actorUserId, rawInternshipId, rawApplicationId, body) {
  const internshipId = parseParamId(rawInternshipId, "internship ID");
  const applicationId = parseParamId(rawApplicationId, "application ID");

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    typeof body.status !== "string" ||
    !DECISION_STATUSES.includes(body.status)
  ) {
    throw new ApplicationError(400, "Status must be SELECTED or REJECTED.", {
      status: "Choose SELECTED or REJECTED.",
    });
  }

  const nextStatus = body.status;

  return prisma.$transaction(async (tx) => {
    // Keep employer verification status stable through the decision transaction.
    await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE id = ${employerId} FOR SHARE`;
    const owner = await tx.employerProfile.findUnique({
      where: { id: employerId },
      select: { verificationStatus: true },
    });
    if (!owner || owner.verificationStatus !== "APPROVED") {
      throw new ApplicationError(403, "Your company is not approved.");
    }

    const internship = await findOwnedInternship(tx, employerId, internshipId);

    const existing = await tx.application.findFirst({
      where: { id: applicationId, internshipId: internship.id },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new ApplicationError(404, "Application not found.");
    }

    if (!isValidStatusTransition(existing.status, nextStatus)) {
      throw new ApplicationError(
        409,
        "Only submitted applications can be updated to SELECTED or REJECTED."
      );
    }

    const result = await tx.application.updateMany({
      where: {
        id: applicationId,
        internshipId: internship.id,
        status: existing.status,
      },
      data: {
        status: nextStatus,
        decidedById: actorUserId,
        decidedAt: new Date(),
      },
    });

    if (result.count !== 1) {
      throw new ApplicationError(
        409,
        "This application was already updated. Reload and try again."
      );
    }

    const updated = await tx.application.findFirst({
      where: { id: applicationId, internshipId: internship.id },
      select: applicationSnapshotSelect,
    });

    return {
      application: presentEmployerApplication(updated),
    };
  });
}

async function getInternshipApplicantCv(employerId, rawInternshipId, rawApplicationId) {
  const internshipId = parseParamId(rawInternshipId, "internship ID");
  const applicationId = parseParamId(rawApplicationId, "application ID");
  await requireApprovedEmployer(employerId);
  const internship = await findOwnedInternship(prisma, employerId, internshipId);

  const row = await prisma.application.findFirst({
    where: { id: applicationId, internshipId: internship.id },
    select: { cvStorageKey: true, cvOriginalName: true },
  });

  if (!row) {
    throw new ApplicationError(404, "CV unavailable.");
  }

  const pdf = await readCvSnapshot(row.cvStorageKey);
  if (!pdf) {
    throw new ApplicationError(404, "CV unavailable.");
  }

  return { pdf, filename: sanitizeDownloadName(row.cvOriginalName) };
}

module.exports = {
  APPLICATION_STATUSES,
  DECISION_STATUSES,
  ALLOWED_TRANSITIONS,
  PAGE_SIZE,
  MAX_COVER_NOTE_LENGTH,
  ApplicationError,
  parseParamId,
  parseBodyId,
  parsePage,
  parseStatusFilter,
  normalizeOptionalText,
  isValidStatusTransition,
  buildApplicantSnapshot,
  checkInternshipEligibility,
  submitApplication,
  listUserApplications,
  getUserApplication,
  getUserApplicationCv,
  listInternshipApplicants,
  getInternshipApplicant,
  updateApplicationStatus,
  getInternshipApplicantCv,
};
