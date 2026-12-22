const prisma = require("../config/prisma");

const MODERATION_ACTION_TYPES = [
  "APPROVE_EMPLOYER",
  "REJECT_EMPLOYER",
  "DEACTIVATE_EMPLOYER",
  "REACTIVATE_EMPLOYER",
  "APPROVE_INTERNSHIP",
  "REJECT_INTERNSHIP",
  "CLOSE_INTERNSHIP",
  "CREATE_INTERNSHIP",
  "RESOLVE_REPORT",
  "DISMISS_REPORT",
];

const MODERATION_TARGET_TYPES = ["EMPLOYER", "INTERNSHIP", "REPORT"];

async function listModerationLogs({
  actionType,
  targetType,
  page = 1,
  pageSize = 10,
}) {
  const where = {
    ...(actionType ? { actionType } : {}),
    ...(targetType ? { targetType } : {}),
  };
  const skip = (page - 1) * pageSize;

  const [items, total] = await prisma.$transaction([
    prisma.moderationLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      select: {
        id: true,
        adminId: true,
        actionType: true,
        targetType: true,
        targetId: true,
        previousStatus: true,
        newStatus: true,
        reason: true,
        createdAt: true,
        admin: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    }),
    prisma.moderationLog.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

module.exports = {
  MODERATION_ACTION_TYPES,
  MODERATION_TARGET_TYPES,
  listModerationLogs,
};
