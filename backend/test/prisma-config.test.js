const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { resolve } = require("node:path");

function datasource(url) {
  // Load the real configuration in isolation, without connecting to a database.
  const script = 'console.log(JSON.stringify(require("./prisma.config.ts").default.datasource))';
  return JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "-e", script], {
    cwd: resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: url, DOTENV_CONFIG_QUIET: "true" },
    encoding: "utf8",
  }));
}

test("Neon migrations bypass pooling while the app retains its pooled URL", () => {
  const url = "postgresql://user:p%40ss@ep-demo-pooler.c-5.ap-southeast-1.aws.neon.tech/db?sslmode=require&pgbouncer=true&schema=public";
  const config = datasource(url);
  assert.equal(config.url, url);
  assert.equal(config.directUrl, "postgresql://user:p%40ss@ep-demo.c-5.ap-southeast-1.aws.neon.tech/db?sslmode=require&schema=public");
});

test("local PostgreSQL keeps its original connection", () => {
  const url = "postgresql://postgres@localhost:5432/internhub_test?schema=public";
  assert.equal(datasource(url).directUrl, url);
});
