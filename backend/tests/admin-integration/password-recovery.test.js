const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request, prisma, createContext, createUser, createAdmin } = require("./harness");
const { generateResetToken, hashResetToken } = require("../../src/services/passwordReset.service");

test("reset requires a live single-use token and active non-admin account; concurrent resets revoke sessions once", async t => {
  // Notification delivery stays in-process even if the developer has mail configured.
  t.mock.method(global, "fetch", async () => new Response(null, { status: 204 }));
  const ctx = createContext(t);
  const student = await createUser(ctx);
  const admin = await createAdmin(ctx);
  const password = generateResetToken() + "A9!";
  const reset = token => request(app).post("/api/auth/reset-password").send({ token, password });
  async function seed(user, ttl) {
    const token = generateResetToken();
    const data = { tokenHash: hashResetToken(token), expiresAt: new Date(Date.now() + ttl) };
    await prisma.passwordResetToken.upsert({
      where: { userId: user.id }, create: { userId: user.id, ...data }, update: data,
    });
    return token;
  }
  await reset(await seed(admin, 60000)).expect(400);
  await reset(await seed(student, -1000)).expect(400);
  const token = await seed(student, 60000);
  await prisma.user.update({ where: { id: student.id }, data: { isActive: false } });
  await reset(token).expect(400);
  await prisma.user.update({ where: { id: student.id }, data: { isActive: true } });
  const responses = await Promise.all([reset(token), reset(token)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
  await reset(token).expect(400);
  await request(app).get("/api/auth/me").auth(student.token, { type: "bearer" }).expect(401);
  await request(app).post("/api/auth/login").send({ email: student.email, password }).expect(200);
});
