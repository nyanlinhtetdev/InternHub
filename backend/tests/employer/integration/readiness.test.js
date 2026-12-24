const test = require("node:test");
const assert = require("node:assert/strict");
const { app, request } = require("../harness");

test("readiness verifies PostgreSQL and never exposes database errors", async t => {
  const ready = await request(app).get("/api/ready").expect(200).expect("Cache-Control", "no-store");
  assert.equal(ready.body.status, "ready");
  assert.equal(ready.body.commit, process.env.RENDER_GIT_COMMIT ?? null);
  const client = require.cache[require.resolve("../../../src/config/prisma")];
  const original = client.exports;
  t.after(() => { client.exports = original; });
  client.exports = { $queryRaw: async () => { throw new Error("sensitive database error"); } };
  const failed = await request(app).get("/api/ready").expect(503);
  assert.deepEqual(failed.body, { status: "unavailable" });
});
