const path = require("node:path");
const { randomBytes } = require("node:crypto");

function testDatabaseUrl(explicit, local) {
  const error = new Error("Expected a local PostgreSQL TEST_DATABASE_URL for internhub_test.");
  let url;
  try {
    url = new URL(explicit ?? local);
  } catch {
    throw error;
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.pathname !== (explicit == null ? "/internhub_db" : "/internhub_test") ||
      !["", "?schema=public"].includes(url.search) || url.hash) {
    throw error;
  }
  url.pathname = "/internhub_test";
  url.search = "?schema=public";
  return url.href;
}

function configureTestEnvironment() {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), quiet: true });
  process.env.DATABASE_URL = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  process.env.JWT_EXPIRES_IN = "1h";
  process.env.FRONTEND_URL = "http://localhost:5173";
}

module.exports = { testDatabaseUrl, configureTestEnvironment };
