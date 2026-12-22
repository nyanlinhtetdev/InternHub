const prisma = require("../config/prisma");
const {
  WORK_TYPES,
  PRIVATE_DRAFT_ACCESS_BLOCKED,
  evaluateEmployerApproval,
  validateModerationRequest,
  requestsFee,
} = require("./adminInternshipPolicy");

const VERIFICATION_STATUSES = ["PENDING", "APPROVED", "REJECTED", "DEACTIVATED"];
const INTERNSHIP_STATUSES = [
  "PENDING",
  "APPROVED",
  "CLOSED",
  "REMOVED",
  "REJECTED",
  "DRAFT",
];
// DEACTIVATED has no ordinary approve/reject transition.
const DEACTIVATED_TRANSITION_BLOCKED = "DEACTIVATED_TRANSITION_BLOCKED";

const INTERNSHIP_SELECT = {
  id: true,
  title: true,
  companyName: true,
  location: true,
  workType: true,
  noExperienceRequired: true,
  description: true,
  requirements: true,
  sourceUrl: true,
  applicationLinkOrContact: true,
  curatedById: true,
  deadline: true,
  status: true,
  version: true,
  employerId: true,
  createdAt: true,
  updatedAt: true,
};

const REVIEW_SELECT = {
  ...INTERNSHIP_SELECT,
  curatedBy: { select: { role: true, isActive: true } },
  employer: {
    select: {
      id: true, companyName: true, verificationStatus: true,
      user: { select: { role: true, isActive: true } },
    },
  },
};

// Mirrors discovery.routes.js: null employerId keeps curated/legacy listings visible,
// while employer-owned listings require an approved employer. Null does not prove provenance.
function activeInternshipWhere(now) {
  return {
    status: "APPROVED",
    deadline: { gt: now },
    OR: [
      { employerId: null },
      { employer: { is: { verificationStatus: "APPROVED" } } },
    ],
  };
}

async function getDashboardStats(now = new Date()) {
  const [
    totalUsers,
    usersByRole,
    totalEmployers,
    employersByStatus,
    totalInternships,
    internshipsByStatus,
    activeInternships,
    totalBookmarks,
    totalReports,
    reportsByStatus,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({
      by: ["role"],
      _count: { _all: true },
    }),
    prisma.employerProfile.count(),
    prisma.employerProfile.groupBy({
      by: ["verificationStatus"],
      _count: { _all: true },
    }),
    prisma.internship.count(),
    prisma.internship.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.internship.count({
      where: activeInternshipWhere(now),
    }),
    prisma.bookmark.count(),
    prisma.report.count(),
    prisma.report.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const roleCounts = { USER: 0, EMPLOYER: 0, ADMIN: 0 };
  for (const row of usersByRole) {
    roleCounts[row.role] = row._count._all;
  }

  const employerCounts = { PENDING: 0, APPROVED: 0, REJECTED: 0, DEACTIVATED: 0 };
  for (const row of employersByStatus) {
    employerCounts[row.verificationStatus] = row._count._all;
  }

  const internshipCounts = {
    PENDING: 0,
    APPROVED: 0,
    CLOSED: 0,
    REMOVED: 0,
    REJECTED: 0,
    DRAFT: 0,
  };
  for (const row of internshipsByStatus) {
    internshipCounts[row.status] = row._count._all;
  }

  const reportCounts = {
    OPEN: 0,
    UNDER_REVIEW: 0,
    RESOLVED: 0,
    DISMISSED: 0,
  };
  for (const row of reportsByStatus) {
    reportCounts[row.status] = row._count._all;
  }

  return {
    users: {
      total: totalUsers,
      byRole: roleCounts,
    },
    employers: {
      total: totalEmployers,
      byVerificationStatus: employerCounts,
    },
    internships: {
      total: totalInternships,
      active: activeInternships,
      byStatus: internshipCounts,
    },
    bookmarks: {
      total: totalBookmarks,
    },
    reports: {
      total: totalReports,
      byStatus: reportCounts,
    },
  };
}

async function listEmployers({ verificationStatus } = {}) {
  return prisma.employerProfile.findMany({
    where: verificationStatus ? { verificationStatus } : undefined,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      userId: true,
      companyName: true,
      companyAddress: true,
      companyWebsite: true,
      registrationNumber: true,
      verificationStatus: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      },
    },
  });
}

const COMPANY_HISTORY_FIELDS = [
  "companyName", "companyAddress", "companyWebsite", "contactName", "registrationNumber", "verificationStatus",
];

function safeHistoryValue(field, value) {
  if (typeof value !== "string" || !value.trim() || value.length > 500) return false;
  switch (field) {
    case "verificationStatus":
      return VERIFICATION_STATUSES.includes(value);
    case "companyWebsite": {
      // Paths, credentials, query parameters and fragments can contain private links.
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) &&
        (value === url.origin || value === url.origin + "/");
    }
    case "companyName":
    case "companyAddress":
      return /^[\p{L}\p{M}\p{N}\p{Zs}.,'’()&/#-]+$/u.test(value) &&
        !/\b(?:bearer|password|token|secret)\b|\.pdf\b|[a-z0-9]{32,}/i.test(value);
    default:
      // Contact names and registration identifiers are change indicators only.
      return false;
  }
}

function companyHistoryChanges(changes) {
  const result = [];
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return result;
  for (const field of COMPANY_HISTORY_FIELDS) {
    const change = changes[field];
    if (!change || typeof change !== "object" || Array.isArray(change) ||
        !Object.hasOwn(change, "from") || !Object.hasOwn(change, "to")) continue;
    const { from, to } = change;
    if (safeHistoryValue(field, from) && safeHistoryValue(field, to)) {
      result.push({ field, from, to });
    } else {
      result.push({ field, redacted: true });
    }
  }
  return result;
}

async function listCompanyHistory(userId, page, pageSize) {
  // The URL identifies the account. The relation scopes both queries to EmployerProfile.id.
  const profile = await prisma.employerProfile.findUnique({
    where: { userId },
    select: {
      _count: { select: { auditLog: true } },
      auditLog: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, actorId: true, createdAt: true, changes: true },
      },
    },
  });
  if (!profile) return null;
  return {
    page,
    pageSize,
    total: profile._count.auditLog,
    items: profile.auditLog.map(({ id, actorId, createdAt, changes }) => ({
      id, actorId, createdAt, changes: companyHistoryChanges(changes),
    })),
  };
}

const EMPLOYER_SELECT = {
  id: true,
  userId: true,
  companyName: true,
  companyAddress: true,
  companyWebsite: true,
  registrationNumber: true,
  verificationStatus: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  },
};

async function setEmployerVerification({
  userId,
  verificationStatus,
  adminId,
  reason,
}) {
  return prisma.$transaction(async (tx) => {
    // Lock employer profile row to serialize with profile edits and employer-gated actions.
    await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE "userId" = ${userId} FOR UPDATE`;
    const existing = await tx.employerProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
      },
    });

    if (!existing) {
      return { ok: false, code: "NOT_FOUND" };
    }

    // DEACTIVATED is intentionally outside the ordinary verification workflow.
    if (
      existing.verificationStatus === "DEACTIVATED" ||
      verificationStatus === "DEACTIVATED"
    ) {
      return {
        ok: false,
        code: DEACTIVATED_TRANSITION_BLOCKED,
        message:
          "Deactivated employers cannot be reactivated or changed through ordinary approve/reject actions.",
      };
    }

    // Approved employers must be explicitly deactivated; ordinary rejection is not a bypass.
    if (
      existing.verificationStatus === "APPROVED" &&
      verificationStatus === "REJECTED"
    ) {
      return {
        ok: false,
        code: "DEACTIVATION_REQUIRED",
        message:
          "Approved employers must be deactivated explicitly. Use the deactivation action instead of rejection.",
      };
    }

    if (existing.verificationStatus === verificationStatus) {
      const employer = await tx.employerProfile.findUnique({
        where: { userId },
        select: EMPLOYER_SELECT,
      });
      return { ok: true, employer, changed: false };
    }

    const updatedCount = await tx.employerProfile.updateMany({
      where: { userId, verificationStatus: existing.verificationStatus },
      data: { verificationStatus },
    });

    if (updatedCount.count !== 1) {
      const current = await tx.employerProfile.findUnique({
        where: { userId },
        select: EMPLOYER_SELECT,
      });

      if (!current) {
        return { ok: false, code: "NOT_FOUND" };
      }

      // Another admin changed status concurrently.
      if (current.verificationStatus !== verificationStatus) {
        return {
          ok: false,
          code: "CONFLICT",
          message: "Employer verification status changed concurrently. Please refresh and retry.",
          employer: current,
        };
      }

      // Already in requested status (idempotent concurrent request).
      return {
        ok: true,
        employer: current,
        changed: false,
      };
    }

    const employer = await tx.employerProfile.findUnique({
      where: { userId },
      select: EMPLOYER_SELECT,
    });

    await tx.moderationLog.create({
      data: {
        adminId,
        actionType:
          verificationStatus === "APPROVED"
            ? "APPROVE_EMPLOYER"
            : "REJECT_EMPLOYER",
        targetType: "EMPLOYER",
        // targetId semantics: employer account userId (the endpoint identifier).
        // EmployerProfile.id exists separately; shared contract should confirm canonical target.
        targetId: userId,
        previousStatus: existing.verificationStatus,
        newStatus: verificationStatus,
        reason: reason || null,
      },
    });

    return { ok: true, employer, changed: true };
  });
}

const EMPLOYER_VERIFICATION_TRANSITIONS = {
  deactivate: {
    from: "APPROVED",
    to: "DEACTIVATED",
    actionType: "DEACTIVATE_EMPLOYER",
    successMessage: "Employer deactivated successfully",
    blockedCode: "DEACTIVATION_NOT_ALLOWED",
    blockedMessage:
      "Only an APPROVED employer can be deactivated through this endpoint.",
  },
  reactivate: {
    from: "DEACTIVATED",
    to: "APPROVED",
    actionType: "REACTIVATE_EMPLOYER",
    successMessage: "Employer reactivated successfully",
    blockedCode: "REACTIVATION_NOT_ALLOWED",
    blockedMessage:
      "Only a DEACTIVATED employer can be reactivated through this endpoint.",
  },
};

async function transitionEmployerVerification({
  userId,
  action,
  adminId,
  reason,
}) {
  const config = EMPLOYER_VERIFICATION_TRANSITIONS[action];
  if (!config) {
    return { ok: false, code: "INVALID_ACTION" };
  }

  return prisma.$transaction(async (tx) => {
    // Lock employer profile row to serialize with profile edits and employer-gated actions.
    await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE "userId" = ${userId} FOR UPDATE`;
    const existing = await tx.employerProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
      },
    });

    if (!existing) {
      return { ok: false, code: "NOT_FOUND" };
    }

    // Idempotent no-op: repeated identical request does not create audit/moderation logs.
    if (existing.verificationStatus === config.to) {
      const employer = await tx.employerProfile.findUnique({
        where: { userId },
        select: EMPLOYER_SELECT,
      });
      return { ok: true, employer, changed: false };
    }

    if (existing.verificationStatus !== config.from) {
      return {
        ok: false,
        code: config.blockedCode,
        message: config.blockedMessage,
        employer: await tx.employerProfile.findUnique({
          where: { userId },
          select: EMPLOYER_SELECT,
        }),
      };
    }

    // Concurrency-safe conditional update: only one concurrent request wins.
    const updatedCount = await tx.employerProfile.updateMany({
      where: { userId, verificationStatus: config.from },
      data: { verificationStatus: config.to },
    });

    if (updatedCount.count !== 1) {
      const current = await tx.employerProfile.findUnique({
        where: { userId },
        select: EMPLOYER_SELECT,
      });

      if (!current) {
        return { ok: false, code: "NOT_FOUND" };
      }

      // Concurrent winner may have already completed the same transition.
      if (current.verificationStatus === config.to) {
        return { ok: true, employer: current, changed: false };
      }

      return {
        ok: false,
        code: "CONFLICT",
        message:
          "Employer verification status changed concurrently. Please refresh and retry.",
        employer: current,
      };
    }

    await tx.companyAuditLog.create({
      data: {
        employerId: existing.id,
        actorId: adminId,
        changes: {
          verificationStatus: {
            from: config.from,
            to: config.to,
          },
        },
      },
    });

    await tx.moderationLog.create({
      data: {
        adminId,
        actionType: config.actionType,
        targetType: "EMPLOYER",
        targetId: userId, // employer account userId (existing convention)
        previousStatus: config.from,
        newStatus: config.to,
        reason,
      },
    });

    const employer = await tx.employerProfile.findUnique({
      where: { userId },
      select: EMPLOYER_SELECT,
    });

    return { ok: true, employer, changed: true };
  });
}

async function deactivateEmployer({ userId, adminId, reason }) {
  return transitionEmployerVerification({
    userId,
    action: "deactivate",
    adminId,
    reason,
  });
}

async function reactivateEmployer({ userId, adminId, reason }) {
  return transitionEmployerVerification({
    userId,
    action: "reactivate",
    adminId,
    reason,
  });
}

async function listInternships({ status } = {}) {
  // Defense in depth: private drafts never enter the default admin moderation queue.
  if (status === "DRAFT") return [];

  const rows = await prisma.internship.findMany({
    where: status ? { status } : { status: { not: "DRAFT" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: REVIEW_SELECT,
  });

  const now = new Date();
  return rows.map(row => {
    const { employer, curatedBy, ...listing } = row;
    const approvalEligibility = publicationEligibility(row, row.version, now);
    return {
      ...listing,
      employer: employer ? {
        id: employer.id,
        companyName: employer.companyName,
        verificationStatus: employer.verificationStatus,
        accountActive: employer.user?.isActive === true,
      } : null,
      // Preview this specific snapshot only. No moderation request is involved.
      approvalEligibility,
      publicationAvailable: approvalEligibility.eligible,
    };
  });
}

function isValidHttpUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\/[^\s\\]+$/i.test(value.trim())) return false;
  try {
    const url = new URL(value.trim());
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

function normalizeText(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function hasFeeIndicators(payload) {
  const feeKeys = [
    "applicationFee",
    "recruitmentFee",
    "fee",
    "feeAmount",
    "fees",
    "chargesFee",
    "isPaidToApply",
    "paymentRequired",
  ];

  for (const key of feeKeys) {
    if (Object.prototype.hasOwnProperty.call(payload, key)) {
      const value = payload[key];
      const enabled =
        value === true ||
        (typeof value === "number" && value > 0) ||
        (typeof value === "string" && value.trim() && value.trim() !== "0");
      if (enabled) return true;
    }
  }
  return false;
}

function validateCuratedInternshipPayload(payload, now = new Date()) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, message: "Invalid request body" };
  }

  if (hasFeeIndicators(payload)) {
    return {
      ok: false,
      message: "Recruitment or application fees are not allowed",
    };
  }

  const requiredStrings = [
    "title",
    "companyName",
    "location",
    "description",
    "requirements",
    "sourceUrl",
    "applicationLinkOrContact",
    "deadline",
  ];
  const allowed = [...requiredStrings, "workType", "noExperienceRequired"];
  if (Object.keys(payload).some(key => !allowed.includes(key))) {
    return { ok: false, message: "Unexpected internship fields" };
  }

  for (const field of requiredStrings) {
    if (typeof payload[field] !== "string" || !payload[field].trim()) {
      return { ok: false, message: `${field} is required` };
    }
    if (payload[field].includes("\0") || payload[field].length > 10000) {
      return { ok: false, message: `Invalid ${field}` };
    }
  }

  if (requestsFee(payload)) return { ok: false, message: "Recruitment or application fees are not allowed" };
  // Bound the combined UTF-8 size of the three indexed values.
  if (Buffer.byteLength(normalizeText(payload.title) + normalizeText(payload.companyName) + payload.sourceUrl.trim()) > 2400) {
    return { ok: false, message: "Shorten the title, company name or source URL" };
  }

  if (!WORK_TYPES.includes(payload.workType)) {
    return { ok: false, message: "workType must be REMOTE or ONSITE" };
  }

  if (typeof payload.noExperienceRequired !== "boolean") {
    return {
      ok: false,
      message: "noExperienceRequired must be a boolean",
    };
  }

  if (!isValidHttpUrl(payload.sourceUrl)) {
    return { ok: false, message: "sourceUrl must be a valid http(s) URL" };
  }

  const applicationLinkOrContact = payload.applicationLinkOrContact.trim();
  const looksLikeUrlScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(applicationLinkOrContact);
  const isHttpUrl = isValidHttpUrl(applicationLinkOrContact);
  const isEmail = /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(applicationLinkOrContact);
  const isPhone = /^\+?[0-9() -]{7,24}$/.test(applicationLinkOrContact) &&
    /^\d{7,15}$/.test(applicationLinkOrContact.replace(/\D/g, ""));
  const isPlainContact =
    !looksLikeUrlScheme &&
    (isEmail || isPhone || (/^[\p{L}\p{N} .,'()+-]{5,200}$/u.test(applicationLinkOrContact) && /\p{L}/u.test(applicationLinkOrContact)));

  if (looksLikeUrlScheme) {
    if (!isHttpUrl) {
      return {
        ok: false,
        message:
          "applicationLinkOrContact must be a safe http(s) URL or valid contact information",
      };
    }
  } else if (!isPlainContact) {
    return {
      ok: false,
      message:
        "applicationLinkOrContact must be a safe http(s) URL or valid contact information",
    };
  }

  const deadline = new Date(payload.deadline);
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(payload.deadline) ||
      Number.isNaN(deadline.getTime()) ||
      !new Date(payload.deadline.slice(0, 10)).toISOString().startsWith(payload.deadline.slice(0, 10))) {
    return { ok: false, message: "deadline must be a valid date" };
  }
  if (deadline <= now) {
    return { ok: false, message: "deadline must be in the future" };
  }

  return {
    ok: true,
    data: {
      title: payload.title.trim(),
      companyName: payload.companyName.trim(),
      location: payload.location.trim(),
      workType: payload.workType,
      noExperienceRequired: payload.noExperienceRequired,
      description: payload.description.trim(),
      requirements: payload.requirements.trim(),
      sourceUrl: payload.sourceUrl.trim(),
      applicationLinkOrContact,
      deadline,
    },
  };
}

function matchesCuratedDuplicate(data, item) {
  const title = normalizeText(data.title);
  const companyName = normalizeText(data.companyName);
  return (
    normalizeText(item.title) === title &&
    normalizeText(item.companyName) === companyName &&
    item.sourceUrl === data.sourceUrl
  );
}

async function findDuplicateCuratedInternship(data, db = prisma) {
  const candidates = await db.internship.findMany({
    where: {
      sourceUrl: data.sourceUrl,
      status: { not: "DRAFT" },
    },
    select: { id: true, title: true, companyName: true, sourceUrl: true },
  });

  return candidates.find((item) => matchesCuratedDuplicate(data, item)) || null;
}

async function lockActiveAdmin(tx, adminId) {
  const [actor] = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${adminId}
    AND role = 'ADMIN' AND "isActive" FOR SHARE`;
  return Boolean(actor);
}

async function createCuratedInternship(payload, adminId) {
  const now = new Date();
  const validation = validateCuratedInternshipPayload(payload, now);
  if (!validation.ok) {
    return { ok: false, code: "VALIDATION_ERROR", message: validation.message };
  }

  const duplicate = { ok: false, code: "DUPLICATE", message: "A duplicate internship listing already exists" };
  try {
    return await prisma.$transaction(async tx => {
      if (!await lockActiveAdmin(tx, adminId)) return { ok: false, code: "FORBIDDEN" };
      const data = validation.data;
      // Serialize checks for this source even if JS and PostgreSQL normalize
      // Unicode case/whitespace differently. The unique index also protects inserts.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.sourceUrl}, 0))`;
      const match = await findDuplicateCuratedInternship(data, tx);
      if (match) return { ...duplicate, internship: { id: match.id } };
      if (data.deadline <= new Date()) return { ok: false, code: "VALIDATION_ERROR", message: "Deadline has passed" };
      const internship = await tx.internship.create({
        data: { ...data, curatedById: adminId, status: "PENDING" }, select: INTERNSHIP_SELECT,
      });
      await tx.moderationLog.create({ data: {
        adminId, targetId: internship.id, targetType: "INTERNSHIP",
        actionType: "CREATE_INTERNSHIP", newStatus: "PENDING",
      } });
      return { ok: true, internship };
    });
  } catch (error) {
    if (error.code === "P2002" && error.meta?.modelName === "Internship") return duplicate;
    if (["P2022", "P2021"].includes(error.code)) {
      return { ok: false, code: "SCHEMA_BLOCKED", message: "Curated storage migration is required before creation." };
    }
    throw error;
  }
}

function publicationEligibility(row, version, now) {
  if (row.curatedById == null) return evaluateEmployerApproval(row, version, now);
  if (row.employerId !== null || row.curatedBy?.role !== "ADMIN" || !row.curatedBy.isActive ||
      row.status !== "PENDING" || row.version !== version || !(row.deadline instanceof Date) ||
      !Number.isFinite(row.deadline.getTime())) return { eligible: false, code: "PUBLICATION_BLOCKED" };
  if (row.deadline <= now) return { eligible: false, code: "EXPIRED" };
  const result = validateCuratedInternshipPayload({
    title: row.title, companyName: row.companyName, location: row.location, workType: row.workType,
    noExperienceRequired: row.noExperienceRequired, description: row.description, requirements: row.requirements,
    sourceUrl: row.sourceUrl, applicationLinkOrContact: row.applicationLinkOrContact, deadline: row.deadline.toISOString(),
  }, now);
  return { eligible: result.ok, code: result.ok ? null : "POSTING_POLICY_VIOLATION" };
}

function evaluateInternshipModeration(internship, action, now = new Date(), review) {
  if (!internship) {
    return { ok: false, code: "NOT_FOUND" };
  }

  // Never echo private draft contents through an admin moderation response.
  if (internship.status === "DRAFT") {
    return {
      ok: false,
      code: PRIVATE_DRAFT_ACCESS_BLOCKED,
      message: "Private drafts are excluded from admin moderation.",
    };
  }

  if (action === "APPROVE") {
    if (internship.status !== "PENDING") {
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        message: "Only pending internships can be approved",
        internship,
      };
    }

    if (new Date(internship.deadline) <= now) {
      return {
        ok: false,
        code: "EXPIRED",
        message: "Expired internships cannot be approved",
        internship,
      };
    }

    const blocked = {
      ok: false,
      code: "PUBLICATION_BLOCKED",
      message: "Verified ownership and a current review are required for publication.",
      internship: { status: internship.status },
    };
    const owner = review?.owner;
    if (!owner || owner.employerId !== internship.employerId || owner.curatedById !== internship.curatedById ||
        (owner.employerId == null && owner.curatedById == null)) return blocked;
    if (!review.request.ok) return review.request;
    if (review.request.version !== internship.version) return versionConflict();
    const check = publicationEligibility(internship, review.request.version, now);
    if (!check.eligible) {
      return { ...blocked, code: check.code, message: "Listing no longer meets publication requirements." };
    }
    return { ok: true, nextStatus: "APPROVED" };
  }

  if (action === "REJECT") {
    if (internship.status !== "PENDING") {
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        message: "Only pending internships can be rejected",
        internship,
      };
    }

    return { ok: true, nextStatus: "REJECTED" };
  }

  if (action === "CLOSE") {
    if (internship.status !== "APPROVED") {
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        message: "Only approved internships can be closed",
        internship,
      };
    }

    return { ok: true, nextStatus: "CLOSED" };
  }

  if (action === "REMOVE") {
    if (!["PENDING", "APPROVED", "REJECTED", "CLOSED"].includes(internship.status)) {
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        message: "Only reviewable or published internships can be removed",
        internship,
      };
    }

    return { ok: true, nextStatus: "REMOVED" };
  }

  return {
    ok: false,
    code: "INVALID_ACTION",
    message: "Invalid moderation action",
    internship,
  };
}

function versionConflict() {
  return { ok: false, code: "VERSION_CONFLICT", message: "The listing has changed. Review the new version." };
}

async function moderateInternship(id, action, { adminId, body }) {
  const request = validateModerationRequest(body ?? {});
  return prisma.$transaction(async (tx) => {
    // Lock in the same order as employer submission and application creation.
    // A concurrent withdrawal/resubmission must be observed AFTER any lock wait.
    let owner;
    if (action === "APPROVE") {
      [owner] = await tx.$queryRaw`SELECT "employerId", "curatedById" FROM "Internship" WHERE id = ${id}`;
      if (owner?.employerId != null) {
        await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE id = ${owner.employerId} FOR SHARE`;
        await tx.$queryRaw`SELECT id FROM "User" WHERE id =
          (SELECT "userId" FROM "EmployerProfile" WHERE id = ${owner.employerId}) FOR SHARE`;
      } else if (owner?.curatedById != null) {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${owner.curatedById} FOR SHARE`;
      }
      await tx.$queryRaw`SELECT id FROM "Internship" WHERE id = ${id} FOR UPDATE`;
    }
    const internship = await tx.internship.findUnique({
      where: { id },
      select: action === "APPROVE" ? REVIEW_SELECT : INTERNSHIP_SELECT,
    });
    const decision = evaluateInternshipModeration(internship, action, new Date(), { owner, request });
    if (!decision.ok) return decision;
    if (!request.ok) return request;
    const { version, reason } = request;
    if (internship.version !== version) return versionConflict();
    if (action === "APPROVE" && !await lockActiveAdmin(tx, adminId)) {
      return { ok: false, code: "FORBIDDEN", message: "Administrator access required" };
    }

    const updatedCount = await tx.internship.updateMany({
      where: {
        id, version, status: internship.status,
        employerId: internship.employerId, curatedById: internship.curatedById,
        ...(action === "APPROVE" ? { deadline: { gt: new Date() } } : {}),
      },
      data: { status: decision.nextStatus, version: { increment: 1 } },
    });

    if (updatedCount.count !== 1) {
      const current = await tx.internship.findUnique({
        where: { id },
        select: { status: true },
      });
      if (current?.status === "DRAFT") {
        return { ok: false, code: PRIVATE_DRAFT_ACCESS_BLOCKED, message: "Private drafts are excluded from admin moderation." };
      }
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        message: "Internship status changed concurrently. Refresh and review the listing again.",
      };
    }

    const updated = await tx.internship.findUnique({
      where: { id },
      select: INTERNSHIP_SELECT,
    });

    const actionTypeByAction = {
      REJECT: "REJECT_INTERNSHIP",
      CLOSE: "CLOSE_INTERNSHIP",
      REMOVE: "REMOVE_INTERNSHIP",
      APPROVE: "APPROVE_INTERNSHIP",
    };

    await tx.moderationLog.create({
      data: {
        adminId,
        actionType: actionTypeByAction[action],
        targetType: "INTERNSHIP",
        targetId: id,
        previousStatus: internship.status,
        newStatus: decision.nextStatus,
        reason,
      },
    });

    return { ok: true, internship: updated };
  });
}

module.exports = {
  VERIFICATION_STATUSES,
  INTERNSHIP_STATUSES,
  WORK_TYPES,
  PRIVATE_DRAFT_ACCESS_BLOCKED,
  DEACTIVATED_TRANSITION_BLOCKED,
  getDashboardStats,
  listEmployers,
  listCompanyHistory,
  setEmployerVerification,
  deactivateEmployer,
  reactivateEmployer,
  listInternships,
  evaluateInternshipModeration,
  moderateInternship,
  validateCuratedInternshipPayload,
  matchesCuratedDuplicate,
  findDuplicateCuratedInternship,
  createCuratedInternship,
};
