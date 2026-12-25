const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { app, request, prisma, createContext, createUser, authed } = require("./harness");

const day = 86400000;
const restore = cookie => request(app).post("/api/auth/restore").set("Cookie", cookie);
const hash = cookie => createHash("sha256").update(cookie.split("=")[1]).digest("hex");

test("only one restore wins, then replay of an older generation revokes the session", async t => {
  const user = await createUser(createContext(t));
  const cookie = user.sessionCookie;
  const responses = await Promise.all([restore(cookie), restore(cookie)]);
  const [winner, loser] = responses.sort((a, b) => a.status - b.status);
  assert.equal(winner.status, 200);
  assert.equal(loser.status, 409);
  assert.equal(loser.body.code, "SESSION_ROTATED");
  assert.equal(loser.headers["set-cookie"], undefined);
  assert.equal(loser.body.token, undefined);
  assert.equal(winner.body.sessionToken, undefined);
  const next = winner.headers["set-cookie"][0].split(";")[0];
  assert.notEqual(next, cookie);
  const again = await restore(next).expect(200);
  assert.notEqual(again.body.token, winner.body.token);
  const latest = again.headers["set-cookie"][0].split(";")[0];
  assert.notEqual(latest, next);
  await authed.get("/api/auth/me", again.body.token).expect(200);
  await prisma.sessionRotation.update({
    where: { tokenHash: hash(cookie) },
    data: { rotatedAt: new Date(Date.now() - 11000) },
  });
  const replay = await restore(cookie).expect(401);
  assert.equal(replay.headers["set-cookie"], undefined);
  await restore(latest).expect(401);
  await authed.get("/api/auth/me", again.body.token).expect(401);
});

test("database and cookie slide together for seven days but stop at day 30", async t => {
  const user = await createUser(createContext(t));
  const where = { userId: user.id };
  let cookie = user.sessionCookie;
  for (const age of [3, 29, 31]) {
    const start = Date.now();
    await prisma.session.updateMany({
      where,
      data: { createdAt: new Date(start - age * day), expiresAt: new Date(start + day / 2) },
    });
    if (age === 31) {
      await restore(cookie).expect(401);
      break;
    }
    const response = await restore(cookie).expect(200);
    const header = response.headers["set-cookie"][0];
    assert.match(header, /HttpOnly/);
    cookie = header.split(";")[0];
    const row = await prisma.session.findUniqueOrThrow({ where: { tokenHash: hash(cookie) } });
    assert.ok(header.includes("Expires=" + row.expiresAt.toUTCString()));
    if (age === 29) assert.equal(row.expiresAt.getTime(), start + day);
    else assert.ok(row.expiresAt >= start + 7 * day && row.expiresAt <= Date.now() + 7 * day);
  }
});
