const prisma = require("../config/prisma");

class ListingError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function content(body, editing = false) {
  const allowed = ["title", "location", "description", "requirements", "workType", "deadline", "noExperienceRequired"];
  if (editing) allowed.push("version");
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw new ListingError(400, "Invalid internship fields.");
  }
  const data = {};
  const fields = {};
  for (const key of ["title", "location", "description", "requirements"]) {
    if (!(key in body)) continue;
    if (body[key] != null && typeof body[key] !== "string") fields[key] = "Enter text.";
    else data[key] = body[key]?.trim() || null;
  }
  if ((!editing || "title" in body) && !data.title) fields.title = "Enter a title.";
  if ("workType" in body) {
    if (![null, "REMOTE", "ONSITE"].includes(body.workType)) fields.workType = "Select Remote or Onsite.";
    else data.workType = body.workType;
  }
  // Accept older clients' booleans, but never let them override the internship policy.
  if ("noExperienceRequired" in body && typeof body.noExperienceRequired !== "boolean") {
    fields.noExperienceRequired = "Use true or false.";
  }
  if ("deadline" in body) {
    const value = body.deadline;
    if (value === null) data.deadline = null;
    else if (typeof value === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value.slice(0, 10)).toISOString().startsWith(value.slice(0, 10))) {
      data.deadline = new Date(value);
    } else fields.deadline = "Enter a valid date and time with a time zone.";
  }
  if (Object.keys(fields).length) throw new ListingError(400, "Check the internship fields.", fields);
  return data;
}

async function company(db, userId) {
  const profile = await db.employerProfile.findUnique({
    where: { userId }, select: { id: true, companyName: true, verificationStatus: true },
  });
  if (!profile) throw new ListingError(404, "Company profile not found.");
  return profile;
}

async function create(userId, body) {
  const data = content(body);
  const owner = await company(prisma, userId);
  const internship = await prisma.internship.create({
    data: { ...data, noExperienceRequired: true, employerId: owner.id, companyName: owner.companyName, status: "DRAFT" },
  });
  return { internship: present(internship, owner) };
}

function present(row, owner, now = new Date()) {
  const approved = owner.verificationStatus === "APPROVED";
  const expired = row.status === "APPROVED" && row.deadline <= now;
  const displayStatus = expired ? "EXPIRED" : row.status;
  const actions = {
    DRAFT: approved ? ["edit", "submit", "delete"] : ["edit", "delete"],
    PENDING: ["withdraw"],
    REJECTED: ["revise"],
    APPROVED: approved ? ["close"] : [],
  };
  const { _count, ...listing } = row;
  const reviewable = approved && ["APPROVED", "CLOSED"].includes(row.status);
  return { ...listing, ...(reviewable && _count && { applicantCount: _count.applications }),
    displayStatus, actions: actions[displayStatus] ?? [] };
}

const newestFirst = [{ createdAt: "desc" }, { id: "desc" }];

async function dashboard(userId) {
  // Read verification, counts and recent posts from one consistent snapshot.
  return prisma.$transaction(async db => {
    const owner = await company(db, userId);
    const where = { employerId: owner.id };
    const now = new Date();
    const groups = await db.internship.groupBy({
      by: ["status"], where, _count: { _all: true },
    });
    const totals = Object.fromEntries(groups.map(group => [group.status, group._count._all]));
    const expired = await db.internship.count({
      where: { ...where, status: "APPROVED", deadline: { lte: now } },
    });
    const recent = await db.internship.findMany({
      where, orderBy: newestFirst, take: 5,
      select: { id: true, title: true, status: true, version: true, deadline: true, createdAt: true },
    });
    const canSubmit = owner.verificationStatus === "APPROVED";
    const applications = {};
    if (canSubmit) {
      const visible = { internship: { ...where, status: { in: ["APPROVED", "CLOSED"] } } };
      applications.total = await db.application.count({ where: visible });
      applications.awaiting = await db.application.count({ where: { ...visible, status: "SUBMITTED" } });
      applications.recent = await db.application.findMany({
        where: visible, orderBy: newestFirst, take: 5,
        select: { id: true, applicantName: true, createdAt: true, status: true,
          internship: { select: { id: true, title: true } } },
      });
    }
    return {
      ...(canSubmit && { applications }),
      companyName: owner.companyName,
      verificationStatus: owner.verificationStatus,
      canCreateDraft: true,
      canSubmit,
      counts: {
        active: canSubmit ? (totals.APPROVED ?? 0) - expired : 0,
        pending: totals.PENDING ?? 0,
        drafts: totals.DRAFT ?? 0,
        closed: totals.CLOSED ?? 0,
        expired,
      },
      recent: recent.map(row => present(row, owner, now)),
    };
  }, { isolationLevel: "RepeatableRead" });
}

async function list(userId, { title = "", status = "", page = "1" }) {
  const statuses = ["", "DRAFT", "PENDING", "REJECTED", "APPROVED", "CLOSED", "REMOVED", "EXPIRED"];
  if (typeof title !== "string" || !statuses.includes(status) ||
      typeof page !== "string" || !/^[1-9]\d{0,6}$/.test(page)) {
    throw new ListingError(400, "Invalid title, status or page.");
  }
  const owner = await company(prisma, userId);
  const now = new Date();
  const where = { employerId: owner.id };
  if (title.trim()) where.title = { contains: title.trim(), mode: "insensitive" };
  if (status) where.status = status === "EXPIRED" ? "APPROVED" : status;
  if (status === "EXPIRED") where.deadline = { lte: now };
  if (status === "APPROVED") where.deadline = { gt: now };
  const pageSize = 10;
  const [rows, total] = await prisma.$transaction([
    prisma.internship.findMany({
      where, orderBy: newestFirst,
      skip: (Number(page) - 1) * pageSize, take: pageSize,
      select: { id: true, title: true, location: true, workType: true, deadline: true,
        _count: { select: { applications: true } },
        status: true, version: true, createdAt: true },
    }),
    prisma.internship.count({ where }),
  ]);
  return { items: rows.map(row => present(row, owner, now)), total, page: Number(page), pageSize };
}

async function owned(db, owner, id) {
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) {
    throw new ListingError(400, "Invalid internship ID.");
  }
  const row = await db.internship.findFirst({ where: { id: Number(id), employerId: owner.id } });
  if (!row) throw new ListingError(404, "Internship not found.");
  return row;
}

async function detail(userId, id) {
  const owner = await company(prisma, userId);
  const row = await owned(prisma, owner, id);
  if (owner.verificationStatus === "APPROVED") {
    row._count = { applications: await prisma.application.count({ where: { internshipId: row.id } }) };
  }
  return { internship: present(row, owner) };
}

function validateSubmission(listing) {
  const fields = {};
  for (const key of ["title", "location", "description", "requirements"]) {
    if (!listing[key]?.trim()) fields[key] = "Required for submission.";
  }
  if (!listing.workType) fields.workType = "Select Remote or Onsite.";
  if (!listing.deadline || listing.deadline <= new Date()) fields.deadline = "Choose a future deadline.";
  if (Object.keys(fields).length) throw new ListingError(400, "Complete the listing before submission.", fields);
}

async function change(userId, id, action, body) {
  const version = body?.version;
  if (!Number.isInteger(version) || version < 1 || version > 2147483647) {
    throw new ListingError(400, "Include the current internship version.");
  }
  const requiresApproval = action === "submit" || action === "close";
  const acceptsContent = action === "edit" || action === "submit";
  const data = acceptsContent ? content(body, true) : {};
  if ((action === "edit" && !Object.keys(data).length) ||
      (!acceptsContent && Object.keys(body).length !== 1)) {
    throw new ListingError(400, "Invalid fields for this action.");
  }
  return prisma.$transaction(async db => {
    // Keep verification stable through publication or closure, even during admin moderation.
    if (requiresApproval) {
      await db.$queryRaw`SELECT id FROM "EmployerProfile" WHERE "userId" = ${userId} FOR SHARE`;
    }
    const owner = await company(db, userId);
    const row = await owned(db, owner, id);
    if (requiresApproval && owner.verificationStatus !== "APPROVED") {
      throw new ListingError(403, "Company approval is required for this action.");
    }
    const conflict = new ListingError(409, "The listing changed or this action is unavailable. Reload it before continuing.");
    if (row.version !== version || !present(row, owner).actions.includes(action)) throw conflict;
    const where = { id: row.id, employerId: owner.id, version, status: row.status };
    if (action === "delete") {
      const result = await db.internship.deleteMany({ where });
      if (!result.count) throw conflict;
      return { deleted: true };
    }
    if (acceptsContent) data.noExperienceRequired = true;
    if (action === "submit") {
      validateSubmission({ ...row, ...data });
      data.companyName = owner.companyName;
      data.status = "PENDING";
    } else if (action === "withdraw" || action === "revise") {
      data.status = "DRAFT";
    } else if (action === "close") {
      where.deadline = { gt: new Date() };
      data.status = "CLOSED";
    }
    const [updated] = await db.internship.updateManyAndReturn({
      where, data: { ...data, version: { increment: 1 } },
    });
    if (!updated) throw conflict;
    return { internship: present(updated, owner) };
  });
}

module.exports = { ListingError, create, list, detail, change, dashboard };
