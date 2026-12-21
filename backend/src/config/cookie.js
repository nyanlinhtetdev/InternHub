const SESSION_COOKIE_NAME = "internhub_session";

const sessionCookieOptions = Object.freeze({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/auth",
});

module.exports = { SESSION_COOKIE_NAME, sessionCookieOptions };
