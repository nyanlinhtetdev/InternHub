const { randomBytes } = require("node:crypto");

const DATABASE_NAME = "internhub_test";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const POSTGRES_PROTOCOLS = ["postgres:", "postgresql:"];
const INVALID_URL =
  "TEST_DATABASE_URL must be an explicit local PostgreSQL URL for internhub_test.";

function testDatabaseUrl() {
  const explicit = process.env.TEST_DATABASE_URL;
  if (!explicit) throw new Error(INVALID_URL);

  let url;
  try {
    url = new URL(explicit);
  } catch {
    throw new Error(INVALID_URL);
  }

  if (
    !POSTGRES_PROTOCOLS.includes(url.protocol) ||
    !LOCAL_HOSTS.includes(url.hostname) ||
    url.pathname !== `/${DATABASE_NAME}` ||
    (url.search && url.search !== "?schema=public") ||
    url.hash
  ) {
    throw new Error(INVALID_URL);
  }

  url.search = "?schema=public";
  return url.href;
}

function configureTestEnvironment() {
  const url = testDatabaseUrl();
  // Override rather than fall back: the development DATABASE_URL is never read.
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  process.env.JWT_EXPIRES_IN = "1h";
  process.env.FRONTEND_URL = "http://localhost:5173";
  return url;
}

module.exports = { DATABASE_NAME, configureTestEnvironment, testDatabaseUrl };
