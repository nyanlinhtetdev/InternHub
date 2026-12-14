const { test } = require("node:test");
const assert = require("node:assert/strict");

const { before, after } = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");

require("dotenv").config();

const healthRoutes = require("../src/routes/health.routes");
const authRoutes = require("../src/routes/auth.routes");
const profileRoutes = require("../src/routes/profile.routes");

const app = express();

app.use(cookieParser());
app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);

let server;
let base;

before(async () => {
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", () => {
      const port = server.address().port;

      base = `http://127.0.0.1:${port}/api`;

      resolve();
    });

    server.once("error", reject);
  });
});

after(async () => {
  if (!server?.listening) return;

  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
});

// Health check
test("Backend API is running", async () => {
  const response = await fetch(base + "/health");

  assert.equal(response.status, 200);
});

// Protected endpoints
const protectedRoutes = [
  ["Current user", "GET", "/auth/me"],
  ["View profile", "GET", "/profile"],
  ["Update profile", "PUT", "/profile"],
  ["CV status", "GET", "/profile/cv/status"],
  ["Download CV", "GET", "/profile/cv"],
  ["Upload CV", "PUT", "/profile/cv"],
  ["Delete CV", "DELETE", "/profile/cv"],
  ["Change password", "PATCH", "/profile/password"],
  ["Logout", "POST", "/auth/logout"],
  ["Restore session", "POST", "/auth/restore"],
];

for (const [name, method, path] of protectedRoutes) {
  test(`${name} requires authentication`, async () => {
    const response = await fetch(base + path, {
      method,
      signal: AbortSignal.timeout(10000),
    });

    assert.equal(response.status, 401);

    const data = await response.json();

    assert.equal(data.success, false);
  });
}

// Registration field validation
test("Registration rejects empty fields", async () => {
  const response = await fetch(base + "/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  assert.equal(response.status, 400);

  const data = await response.json();

  assert.equal(data.success, false);
});

// Invalid email validation
test("Registration rejects invalid email", async () => {
  const response = await fetch(base + "/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Test User",
      email: "invalid-email",
      password: "ExampleTest2026!",
      role: "USER",
    }),
  });

  assert.equal(response.status, 400);
});

// Password validation
test("Registration rejects short passwords", async () => {
  const response = await fetch(base + "/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Test User",
      email: "validation@example.com",
      password: "123",
      role: "USER",
    }),
  });

  assert.equal(response.status, 400);
});
