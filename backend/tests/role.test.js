const { test } = require("node:test");
const assert = require("node:assert/strict");

require("dotenv").config();

const {
  authorizeRoles,
} = require("../src/middleware/role.middleware");

const authController = require(
  "../src/controllers/auth.controller"
);

const authService = require(
  "../src/services/auth.service"
);

// Mock Express response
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

// Role authorization tests
test("User can access user-only routes", () => {
  const req = { user: { role: "USER" } };
  const res = createResponse();

  let allowed = false;

  authorizeRoles("USER")(req, res, () => {
    allowed = true;
  });

  assert.equal(allowed, true);
});

for (const role of ["EMPLOYER", "ADMIN"]) {
  test(`${role} cannot access user-only routes`, () => {
    const req = { user: { role } };
    const res = createResponse();

    let allowed = false;

    authorizeRoles("USER")(req, res, () => {
      allowed = true;
    });

    assert.equal(allowed, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
  });
}

test("Guest cannot access protected roles", () => {
  const req = {};
  const res = createResponse();

  authorizeRoles("USER")(req, res, () => {
    assert.fail("Guest access should be rejected");
  });

  assert.equal(res.statusCode, 401);
});

// Registration validation tests
const registrationTests = [
  {
    name: "Public admin registration is rejected",
    data: {
      role: "ADMIN",
    },
  },
  {
    name: "Unknown registration role is rejected",
    data: {
      role: "UNKNOWN",
    },
  },
  {
    name: "Missing employer information is rejected",
    data: {
      role: "EMPLOYER",
    },
  },
  {
    name: "Invalid company website is rejected",
    data: {
      role: "EMPLOYER",
      companyName: "Test Company",
      companyAddress: "Yangon",
      companyWebsite: "invalid-url",
    },
  },
];

for (const item of registrationTests) {
  test(item.name, async (t) => {
    const registerMock = t.mock.method(
      authService,
      "registerUser",
      async () => {
        throw new Error("Unexpected registration");
      }
    );

    const req = {
      body: {
        name: "Test Account",
        email: "validation@example.com",
        password: "ExampleTest2026!",
        ...item.data,
      },
    };

    const res = createResponse();

    await authController.register(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.equal(registerMock.mock.callCount(), 0);
  });
}
