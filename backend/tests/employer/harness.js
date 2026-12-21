const { configureTestEnvironment } = require("./database");
// Configure before loading Express or any module that imports Prisma.
configureTestEnvironment();

const { before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const request = require("supertest");
const app = require("../../src/server");
const prisma = require("../../src/config/prisma");
const { registerUser } = require("../../src/services/auth.service");

before(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS db`;
  assert.equal(row.db, "internhub_test");
});

after(async () => prisma.$disconnect());

async function createEmployer(t, verificationStatus = "PENDING") {
  const email = `employer-${randomUUID()}@example.test`;
  const password = randomUUID() + "A1!";
  const user = await registerUser({
    name: "Test Recruiter", email, password, role: "EMPLOYER",
    companyName: "Test Company", companyAddress: "Yangon",
    companyWebsite: "https://example.test", registrationNumber: null,
  });
  t.after(async () => {
    // Delete applications before internships (Application.internship uses onDelete: Restrict),
    // and delete internships before user/profile (deleting a profile sets employerId to null).
    await prisma.$transaction([
      prisma.application.deleteMany({ where: { internship: { employerId: user.employerProfile.id } } }),
      prisma.internship.deleteMany({ where: { employerId: user.employerProfile.id } }),
      prisma.user.delete({ where: { id: user.id } }),
    ]);
  });
  if (verificationStatus !== "PENDING") {
    await prisma.employerProfile.update({
      where: { userId: user.id }, data: { verificationStatus },
    });
  }
  const { body } = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return { userId: user.id, employerId: user.employerProfile.id, token: body.token };
}

module.exports = { app, request, prisma, createEmployer };
