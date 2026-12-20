const test = require("node:test");
const assert = require("node:assert/strict");
const { testDatabaseUrl } = require("./database");

test("Local development credentials target a separate test database", () => {
  const url = testDatabaseUrl(undefined, "postgresql://dev:p%40ss@localhost:5432/internhub_db?schema=public");
  assert.equal(url, "postgresql://dev:p%40ss@localhost:5432/internhub_test?schema=public");
});

test("An explicit test URL takes priority and keeps the local port", () => {
  const url = testDatabaseUrl("postgres://tester@127.0.0.1:5433/internhub_test");
  assert.equal(new URL(url).port, "5433");
});

test("Unsafe targets fail closed without printing credentials", () => {
  for (const value of [
    "", "invalid", "postgresql://localhost/internhub_db",
    "postgresql://localhost/postgres", "postgresql://dev:secret@example.neon.tech/internhub_test",
    "postgresql://localhost/internhub_test?host=other",
    "postgresql://localhost/internhub_test?schema=private",
  ]) {
    assert.throws(() => testDatabaseUrl(value, "postgresql://localhost/internhub_db"),
      { message: "Expected a local PostgreSQL TEST_DATABASE_URL for internhub_test." });
  }
  assert.throws(() => testDatabaseUrl(undefined, "postgresql://remote/internhub_db"));
});
