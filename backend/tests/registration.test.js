const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

require("dotenv").config();

// Isolated database mock for registration tests
let createdData;
let selectedFields;
let duplicate = false;

const mockPrisma = {
  user: {
    create: async ({ data, select }) => {
      createdData = data;
      selectedFields = select;

      if (duplicate) {
        const error = new Error("Duplicate email");
        error.code = "P2002";
        throw error;
      }

      const result = {
        id: 100,
        name: data.name,
        email: data.email,
        role: data.role,
        createdAt: new Date(),
        studentProfile: data.studentProfile?.create ?? null,
        employerProfile: data.employerProfile?.create ?? null,
      };

      if (!select || select.passwordHash) {
        result.passwordHash = data.passwordHash;
      }

      return result;
    },
  },
};

const prismaPath = require.resolve("../src/config/prisma");

require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: mockPrisma,
};

const authController = require(
  "../src/controllers/auth.controller"
);

function createResponse() {
  return {
    statusCode: 200,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(data) {
      this.body = data;
      return this;
    },
  };
}

const userData = {
  name: "Test User",
  email: "student@example.com",
  password: "ExampleTest2026!",
  role: "USER",
};

const employerData = {
  name: "Test Employer",
  email: "employer@example.com",
  password: "ExampleTest2026!",
  role: "EMPLOYER",
  companyName: "Future Tech Myanmar",
  companyAddress: "Yangon, Myanmar",
  companyWebsite: "https://example.com",
};

async function register(data, isDuplicate = false) {
  createdData = undefined;
  selectedFields = undefined;
  duplicate = isDuplicate;

  const req = { body: { ...data } };
  const res = createResponse();

  await authController.register(req, res);

  return res;
}

test("User registration succeeds", async () => {
  const res = await register(userData);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.user.role, "USER");
  assert.ok(createdData.studentProfile);
  assert.equal(createdData.employerProfile, undefined);
});

test("Employer registration succeeds", async () => {
  const res = await register(employerData);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.user.role, "EMPLOYER");
  assert.ok(createdData.employerProfile);
});

test("Employer registration starts as pending", async () => {
  const res = await register(employerData);

  assert.equal(res.statusCode, 201);

  assert.equal(
    createdData.employerProfile.create.verificationStatus,
    "PENDING"
  );
});

test("Email is normalized before registration", async () => {
  const res = await register({
    ...userData,
    email: "  STUDENT@Example.COM  ",
  });

  assert.equal(res.statusCode, 201);
  assert.equal(createdData.email, "student@example.com");
});

test("Duplicate email returns conflict", async () => {
  const res = await register(userData, true);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
});

test("Password is hashed and excluded from response", async () => {
  const res = await register(userData);

  assert.equal(res.statusCode, 201);

  assert.notEqual(
    createdData.passwordHash,
    userData.password
  );

  const valid = await bcrypt.compare(
    userData.password,
    createdData.passwordHash
  );

  assert.equal(valid, true);
  assert.ok(selectedFields);
  assert.ok(!selectedFields.passwordHash);
  assert.equal(res.body.user.passwordHash, undefined);
  assert.equal(res.body.user.password, undefined);
});

test("Company registration number is optional", async () => {
  const res = await register(employerData);

  assert.equal(res.statusCode, 201);

  assert.equal(
    createdData.employerProfile.create.registrationNumber,
    null
  );
});
