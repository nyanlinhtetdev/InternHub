const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request, createEmployer } = require("../harness");

test("API-01: the real Express auth middleware rejects anonymous requests", async () => {
  await request(app).get("/api/auth/me").expect(401);
});

for (const status of ["PENDING", "APPROVED", "REJECTED"]) {
  test(`Employer session reads ${status} verification from PostgreSQL`, async (t) => {
    const employer = await createEmployer(t, status);
    const { body } = await request(app).get("/api/auth/me")
      .set("Authorization", `Bearer ${employer.token}`).expect(200);
    assert.equal(body.user.id, employer.userId);
    assert.equal(body.user.role, "EMPLOYER");
    assert.equal(body.user.employerProfile.verificationStatus, status);
  });
}
