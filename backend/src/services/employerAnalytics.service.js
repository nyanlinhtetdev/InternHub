const prisma = require("../config/prisma");
const { ListingError } = require("./employerInternships.service");

const offset = 390 * 60 * 1000; // Reporting days use Myanmar time (UTC+06:30).
const day = 86400000;

async function analytics(userId, query = {}) {
  if (Object.keys(query).some(key => !["days", "internshipId"].includes(key)) ||
      (query.days !== undefined && !["7", "30"].includes(query.days)) ||
      (query.internshipId !== undefined && (typeof query.internshipId !== "string" || !/^[1-9]\d*$/.test(query.internshipId) || !Number.isSafeInteger(Number(query.internshipId)) || Number(query.internshipId) > 2147483647))) {
    throw new ListingError(400, "Choose a valid date range and internship.");
  }
  const days = Number(query.days ?? 30);
  const selectedId = query.internshipId === undefined ? null : Number(query.internshipId);
  return prisma.$transaction(async db => {
    const owner = await db.employerProfile.findUnique({ where: { userId }, select: { id: true, verificationStatus: true } });
    if (!owner) throw new ListingError(404, "Company profile not found.");
    const now = new Date();
    const today = new Date(now.getTime() + offset).toISOString().slice(0, 10);
    const start = new Date(Date.parse(today + "T00:00:00Z") - offset - (days - 1) * day);
    const listings = await db.internship.findMany({
      where: { employerId: owner.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, title: true, status: true, deadline: true, location: true, workType: true },
    });
    if (selectedId !== null && !listings.some(row => row.id === selectedId)) throw new ListingError(404, "Internship not found.");
    const approved = owner.verificationStatus === "APPROVED";
    const visible = { internship: { employerId: owner.id, status: { in: ["APPROVED", "CLOSED"] } }, createdAt: { gte: start, lte: now }, ...(selectedId !== null && { internshipId: selectedId }) };
    const groups = approved ? await db.application.groupBy({ by: ["internshipId", "status"], where: visible, _count: { _all: true } }) : [];
    const daily = approved ? await db.$queryRaw`
      SELECT to_char(a."createdAt" + interval '6 hours 30 minutes', 'YYYY-MM-DD') AS date, count(*)::int AS count
      FROM "Application" a JOIN "Internship" i ON i.id = a."internshipId"
      WHERE i."employerId" = ${owner.id} AND i.status IN ('APPROVED', 'CLOSED')
        AND a."createdAt" >= ${start.toISOString()}::timestamp AND a."createdAt" <= ${now.toISOString()}::timestamp
        AND (${selectedId}::integer IS NULL OR i.id = ${selectedId})
      GROUP BY 1 ORDER BY 1
    ` : [];
    const counts = new Map();
    for (const group of groups) {
      const row = counts.get(group.internshipId) ?? { total: 0, awaiting: 0, selected: 0, rejected: 0 };
      const count = group._count._all;
      row.total += count;
      row[{ SUBMITTED: "awaiting", SELECTED: "selected", REJECTED: "rejected" }[group.status]] += count;
      counts.set(group.internshipId, row);
    }
    const rows = listings.filter(row => selectedId === null || row.id === selectedId).map(row => ({
      ...row,
      displayStatus: row.status === "APPROVED" && row.deadline && row.deadline <= now ? "EXPIRED" : row.status,
      active: approved && row.status === "APPROVED" && row.deadline > now,
      canReview: approved && ["APPROVED", "CLOSED"].includes(row.status),
      ...(counts.get(row.id) ?? { total: 0, awaiting: 0, selected: 0, rejected: 0 }),
    }));
    const summary = rows.reduce((total, row) => ({ total: total.total + row.total, awaiting: total.awaiting + row.awaiting, selected: total.selected + row.selected, rejected: total.rejected + row.rejected, active: total.active + Number(row.active) }), { total: 0, awaiting: 0, selected: 0, rejected: 0, active: 0 });
    const dailyCounts = new Map(daily.map(row => [row.date, Number(row.count)]));
    return {
      generatedAt: now.toISOString(), start: start.toISOString(), end: now.toISOString(), timeZone: "Asia/Yangon", days,
      applicationDataAvailable: approved,
      internships: listings.map(({ id, title }) => ({ id, title })),
      summary, rows,
      trend: Array.from({ length: days }, (_, i) => {
        const date = new Date(start.getTime() + offset + i * day).toISOString().slice(0, 10);
        return { date, count: dailyCounts.get(date) ?? 0 };
      }),
    };
  }, { isolationLevel: "RepeatableRead" });
}

module.exports = { analytics };
