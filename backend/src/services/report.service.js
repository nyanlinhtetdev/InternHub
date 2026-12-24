const prisma = require("../config/prisma");

const REPORT_STATUSES = ["OPEN", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];
const UNRESOLVED_REPORT_STATUSES = ["OPEN", "UNDER_REVIEW"];
const PRIVATE_DRAFT_ACCESS_BLOCKED = "PRIVATE_DRAFT_ACCESS_BLOCKED";

function normalizeReason(reason) {
  return reason.trim().replace(/\s+/g, " ");
}

async function createReport({ internshipId, reporterId, reason }) {
  const internship = await prisma.internship.findUnique({
    where: { id: internshipId },
    select: { id: true, status: true },
  });

  if (!internship) {
    return { ok: false, code: "INTERNSHIP_NOT_FOUND" };
  }

  // Private drafts are not reportable; reports would expose draft details to admins.
  if (internship.status === "DRAFT") {
    return { ok: false, code: PRIVATE_DRAFT_ACCESS_BLOCKED };
  }

  const existing = await prisma.report.findFirst({
    where: {
      internshipId,
      reporterId,
      status: { in: UNRESOLVED_REPORT_STATUSES },
    },
    select: { id: true, status: true },
  });

  if (existing) {
    return {
      ok: false,
      code: "DUPLICATE_REPORT",
      report: existing,
    };
  }

  try {
    const report = await prisma.report.create({
      data: {
        internshipId,
        reporterId,
        reason: normalizeReason(reason),
        status: "OPEN",
      },
      select: {
        id: true,
        internshipId: true,
        reporterId: true,
        reason: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        updatedAt: true,
        resolvedAt: true,
        resolvedByAdminId: true,
      },
    });

    return { ok: true, report };
  } catch (error) {
    // DB-enforced guard (when partial unique index exists): prevent race-condition duplicates.
    if (error && error.code === "P2002") {
      const conflicting = await prisma.report.findFirst({
        where: {
          internshipId,
          reporterId,
          status: { in: UNRESOLVED_REPORT_STATUSES },
        },
        select: { id: true, status: true },
      });
      return { ok: false, code: "DUPLICATE_REPORT", report: conflicting || null };
    }
    throw error;
  }
}

// A reported submission can later be withdrawn or revised into a private draft.
// Keep the historical report and its internshipId, but not the draft's live fields.
function redactDraft(report) {
  return report?.internship?.status === "DRAFT" ? { ...report, internship: null } : report;
}

async function listReports({ status, page = 1, pageSize = 10 }) {
  const where = status ? { status } : undefined;
  const skip = (page - 1) * pageSize;

  const [items, total] = await prisma.$transaction([
    prisma.report.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      select: {
        id: true,
        internshipId: true,
        reporterId: true,
        reason: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        updatedAt: true,
        resolvedAt: true,
        resolvedByAdminId: true,
        internship: {
          select: {
            id: true,
            title: true,
            companyName: true,
            status: true,
            deadline: true,
            isAutoDeadline: true,
            sourceUrl: true,
          },
        },
        reporter: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        resolvedByAdmin: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    }),
    prisma.report.count({ where }),
  ]);

  return { items: items.map(redactDraft), total, page, pageSize };
}

async function getReportById(id) {
  const report = await prisma.report.findUnique({
    where: { id },
    select: {
      id: true,
      internshipId: true,
      reporterId: true,
      reason: true,
      status: true,
      resolutionNote: true,
      createdAt: true,
      updatedAt: true,
      resolvedAt: true,
      resolvedByAdminId: true,
      internship: {
        select: {
          id: true,
          title: true,
          companyName: true,
          location: true,
          workType: true,
          status: true,
          deadline: true,
          isAutoDeadline: true,
          sourceUrl: true,
        },
      },
      reporter: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      },
      resolvedByAdmin: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      },
    },
  });
  return redactDraft(report);
}

async function resolveReport({ reportId, adminId, resolutionNote }) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.report.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        status: true,
      },
    });

    if (!report) {
      return { ok: false, code: "NOT_FOUND" };
    }

    if (report.status === "RESOLVED" || report.status === "DISMISSED") {
      return {
        ok: false,
        code: "INVALID_TRANSITION",
        report,
      };
    }

    const now = new Date();
    const normalizedNote = normalizeReason(resolutionNote);
    const updatedCount = await tx.report.updateMany({
      where: { id: reportId, status: { in: UNRESOLVED_REPORT_STATUSES } },
      data: {
        status: "RESOLVED",
        resolutionNote: normalizedNote,
        resolvedAt: now,
        resolvedByAdminId: adminId,
      },
    });

    if (updatedCount.count !== 1) {
      const current = await tx.report.findUnique({
        where: { id: reportId },
        select: { id: true, status: true, resolutionNote: true, resolvedAt: true, resolvedByAdminId: true },
      });
      return { ok: false, code: "INVALID_TRANSITION", report: current || report };
    }

    const updated = await tx.report.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        internshipId: true,
        reporterId: true,
        reason: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        updatedAt: true,
        resolvedAt: true,
        resolvedByAdminId: true,
        internship: {
          select: {
            id: true,
            title: true,
            companyName: true,
            status: true,
            deadline: true,
            isAutoDeadline: true,
            sourceUrl: true,
          },
        },
        reporter: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        resolvedByAdmin: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    await tx.moderationLog.create({
      data: {
        adminId,
        actionType: "RESOLVE_REPORT",
        targetType: "REPORT",
        targetId: reportId,
        previousStatus: report.status,
        newStatus: "RESOLVED",
        reason: normalizeReason(resolutionNote),
      },
    });

    return { ok: true, report: redactDraft(updated) };
  });
}

module.exports = {
  REPORT_STATUSES,
  UNRESOLVED_REPORT_STATUSES,
  PRIVATE_DRAFT_ACCESS_BLOCKED,
  createReport,
  listReports,
  getReportById,
  resolveReport,
};
