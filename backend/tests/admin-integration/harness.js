const { after, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { configureTestEnvironment, DATABASE_NAME } = require("./database");

configureTestEnvironment();

const request = require("supertest");
// Isolated in-memory R2 mock: tests never contact a real bucket.
const fake = require("../fakeR2");
require("../../src/config/r2").send = fake.send;
beforeEach(() => fake.objects.clear());
const app = require("../../src/server");
const prisma = require("../../src/config/prisma");
const { registerUser } = require("../../src/services/auth.service");

before(async () => {
  const [row] = await prisma.$queryRaw`SELECT current_database() AS db`;
  assert.equal(row.db, DATABASE_NAME);
});

after(async () => prisma.$disconnect());

function createContext(t) {
  const state = { users: [], internships: [] };
  t.after(async () => {
    await prisma.$transaction([
      prisma.application.deleteMany({
        where: {
          OR: [
            { userId: { in: state.users } },
            { internshipId: { in: state.internships } },
            { decidedById: { in: state.users } },
          ],
        },
      }),
      prisma.report.deleteMany({
        where: {
          OR: [
            { reporterId: { in: state.users } },
            { internshipId: { in: state.internships } },
            { resolvedByAdminId: { in: state.users } },
          ],
        },
      }),
      prisma.moderationLog.deleteMany({
        where: { adminId: { in: state.users } },
      }),
      prisma.companyAuditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: state.users } },
            { employer: { userId: { in: state.users } } },
          ],
        },
      }),
      prisma.internship.deleteMany({
        where: { OR: [{ id: { in: state.internships } }, { postedByAdminId: { in: state.users } }] },
      }),
      prisma.user.deleteMany({
        where: { id: { in: state.users } },
      }),
    ]);
  });
  return state;
}

async function register(ctx, role, verificationStatus = "PENDING", companyName) {
  const registrationRole = role === "ADMIN" ? "USER" : role;
  const email = `${role.toLowerCase()}-${randomUUID()}@example.test`;
  const password = randomUUID() + "A1!";
  const data = {
    name: `P5 ${role}`,
    email,
    password,
    role: registrationRole,
  };

  if (role === "EMPLOYER") {
    Object.assign(data, {
      companyName: companyName || `P5 Company ${randomUUID()}`,
      companyAddress: "Yangon",
      companyWebsite: "https://example.test",
      registrationNumber: null,
    });
  }

  const user = await registerUser(data);
  ctx.users.push(user.id);

  if (role === "EMPLOYER" && verificationStatus !== "PENDING") {
    await prisma.employerProfile.update({
      where: { userId: user.id },
      data: { verificationStatus },
    });
  }

  if (role === "ADMIN") {
    await prisma.user.update({
      where: { id: user.id },
      data: { role: "ADMIN" },
    });
  }

  const { body, headers } = await request(app)
    .post("/api/auth/login")
    .send({ email, password })
    .expect(200);

  return {
    id: user.id,
    role,
    token: body.token,
    sessionCookie: headers["set-cookie"][0].split(";")[0],
    employerId: user.employerProfile?.id ?? null,
    companyName: user.employerProfile?.companyName ?? null,
    email,
  };
}

function createUser(ctx) {
  return register(ctx, "USER");
}

function createEmployer(ctx, verificationStatus = "PENDING", companyName) {
  return register(ctx, "EMPLOYER", verificationStatus, companyName);
}

function createAdmin(ctx) {
  return register(ctx, "ADMIN");
}

async function createInternship(ctx, overrides = {}) {
  const suffix = randomUUID();
  const base = {
    title: `P5 role ${suffix}`,
    companyName: "P5 Test Company",
    location: "Yangon",
    workType: "REMOTE",
    description: "Test description",
    requirements: "Test requirements",
    sourceUrl: `https://source.example.test/${suffix}`,
    deadline: new Date("2099-01-01T00:00:00Z"),
    status: "PENDING",
    ...overrides,
  };

  const data =
    base.status === "DRAFT"
      ? {
          title: base.title,
          companyName: base.companyName,
          employerId: base.employerId ?? null,
          status: "DRAFT",
        }
      : base;

  const internship = await prisma.internship.create({ data });
  ctx.internships.push(internship.id);
  return internship;
}

function submitReport(token, internshipId, reason = "Please review this listing") {
  return request(app)
    .post("/api/reports")
    .auth(token, { type: "bearer" })
    .send({ internshipId, reason });
}

const authed = {
  get: (path, token) => request(app).get(path).auth(token, { type: "bearer" }),
  post: (path, token) => request(app).post(path).auth(token, { type: "bearer" }),
  patch: (path, token) => request(app).patch(path).auth(token, { type: "bearer" }),
  put: (path, token) => request(app).put(path).auth(token, { type: "bearer" }),
  delete: (path, token) => request(app).delete(path).auth(token, { type: "bearer" }),
};

module.exports = {
  app,
  request,
  prisma,
  createContext,
  createUser,
  createEmployer,
  createAdmin,
  createInternship,
  submitReport,
  authed,
};
