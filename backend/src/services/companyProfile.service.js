const prisma = require("../config/prisma");

class CompanyProfileError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

async function readCompany(where, query = {}) {
  const page = query.page ?? "1";
  if (typeof page !== "string" || !/^[1-9]\d*$/.test(page) || Number(page) > 100000 || Object.keys(query).some(key => key !== "page")) {
    throw new CompanyProfileError("Invalid company or page.");
  }
  return prisma.$transaction(async db => {
    const company = await db.employerProfile.findFirst({
      where: { ...where, user: { isActive: true, role: "EMPLOYER" } },
      select: { id: true, companyName: true, companyAddress: true, companyWebsite: true, verificationStatus: true },
    });
    if (!company) return null;
    const publiclyVisible = company.verificationStatus === "APPROVED";
    const listingWhere = { employerId: company.id, status: "APPROVED", deadline: { gt: new Date() } };
    const internships = publiclyVisible ? await db.internship.findMany({
      where: listingWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (Number(page) - 1) * 9, take: 9,
      select: { id: true, title: true, location: true, workType: true, description: true, deadline: true },
    }) : [];
    const total = publiclyVisible ? await db.internship.count({ where: listingWhere }) : 0;
    return { company, internships, total, page: Number(page), pageSize: 9, publiclyVisible };
  }, { isolationLevel: "RepeatableRead" });
}

function publicCompany(id, query) {
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) throw new CompanyProfileError("Invalid company or page.");
  return readCompany({ id: Number(id), verificationStatus: "APPROVED" }, query);
}
// Never accept a company ID for the employer preview: derive it from the session.
const previewCompany = (userId, query) => readCompany({ userId }, query);
module.exports = { CompanyProfileError, publicCompany, previewCompany };
