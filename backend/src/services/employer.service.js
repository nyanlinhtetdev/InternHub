const prisma = require("../config/prisma");

const select = {
  companyName: true,
  companyAddress: true,
  companyWebsite: true,
  registrationNumber: true,
  verificationStatus: true,
  createdAt: true,
  user: { select: { name: true, email: true } },
};

function present(row) {
  if (!row) return null;
  const { user, ...company } = row;
  return { ...company, contactName: user.name, email: user.email };
}

exports.getProfile = async (userId) =>
  present(await prisma.employerProfile.findUnique({ where: { userId }, select }));

class ProfileConflict extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
exports.ProfileConflict = ProfileConflict;

// Lock the profile before reading the values to audit. Concurrent admin changes
// take the same row lock and a profile save never writes verificationStatus.
exports.updateProfile = (userId, company, contactName) =>
  prisma.$transaction(async tx => {
    const [locked] = await tx.$queryRaw`
      SELECT id FROM "EmployerProfile" WHERE "userId" = ${userId} FOR UPDATE
    `;
    if (!locked) return null;
    const where = { id: locked.id };
    const current = present(await tx.employerProfile.findUnique({ where, select }));
    const changes = {};
    for (const [field, to] of Object.entries({ ...company, contactName })) {
      if (current[field] !== to) changes[field] = { from: current[field], to };
    }
    if (!Object.keys(changes).length) return current;
    const row = await tx.employerProfile.update({
      where, select,
      data: {
        ...company,
        ...(changes.contactName && { user: { update: { name: contactName } } }),
        auditLog: { create: { actorId: userId, changes } },
      },
    });
    return present(row);
  });

exports.resubmit = async userId => {
  const where = { userId };
  const from = "REJECTED";
  const to = "PENDING";
  return prisma.$transaction(async tx => {
    const result = await tx.employerProfile.updateMany({
      where: { ...where, verificationStatus: from },
      data: { verificationStatus: to },
    });
    const row = await tx.employerProfile.findUnique({ where, select: { ...select, id: true } });
    if (!row) return null;
    if (!result.count) {
      throw new ProfileConflict("STATUS_CONFLICT", "Company status does not allow this action. Refresh and try again.");
    }
    const { id, ...profile } = row;
    await tx.companyAuditLog.create({
      data: { employerId: id, actorId: userId, changes: { verificationStatus: { from, to } } },
    });
    return present(profile);
  });
};
