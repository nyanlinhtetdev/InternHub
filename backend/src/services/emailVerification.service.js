const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");

const TTL = 60 * 60 * 1000;
const COOLDOWN = 60 * 1000;

const hash = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

function verificationRequired() {
  return process.env.EMAIL_VERIFICATION_REQUIRED === "true";
}

function needsEmailVerification(user) {
  return (
    verificationRequired() &&
    user.role !== "ADMIN" &&
    !user.emailVerifiedAt
  );
}

function getMailConfig() {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const from = process.env.PASSWORD_RESET_FROM?.trim();

  const frontend = (
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === "production"
      ? ""
      : "http://localhost:5173")
  ).split(",").map(v => v.trim()).find(Boolean);

  if (!apiKey || !from || !frontend) return null;

  try {
    const url = new URL("/verify-email", frontend);

    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (process.env.NODE_ENV === "production" &&
        url.protocol !== "https:")
    ) return null;

    return { apiKey, from, url: url.href };
  } catch {
    return null;
  }
}

async function sendVerification(email, config) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      emailVerifiedAt: true,
    },
  });

  if (
    !user ||
    !user.isActive ||
    user.role === "ADMIN" ||
    user.emailVerifiedAt
  ) return;

  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();

  const data = {
    email: user.email,
    tokenHash: hash(token),
    createdAt: now,
    expiresAt: new Date(now.getTime() + TTL),
    usedAt: null,
  };

  const existing = await prisma.emailVerificationToken.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });

  if (existing) {
    const result = await prisma.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        createdAt: {
          lte: new Date(now.getTime() - COOLDOWN),
        },
      },
      data,
    });

    if (result.count !== 1) return;
  } else {
    try {
      await prisma.emailVerificationToken.create({
        data: { userId: user.id, ...data },
      });
    } catch (error) {
      if (error.code === "P2002") return;
      throw error;
    }
  }

  const url = new URL(config.url);
  url.searchParams.set("token", token);

  const link = url.href;
  const safeLink = link.replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");

  const response = await fetch(
    "https://api.brevo.com/v3/smtp/email",
    {
      method: "POST",
      headers: {
        "api-key": config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: "InternHub",
          email: config.from,
        },
        to: [{ email: user.email }],
        subject: "Verify your InternHub email",
        textContent:
          "Verify your email: " + link +
          "\n\nThis link expires in 60 minutes. Ignore this message if you did not create an account.",
        htmlContent:
          '<p>Verify your InternHub account.</p>' +
          '<p><a href="' + safeLink + '">Verify email</a></p>' +
          '<p>This link expires in 60 minutes.</p>',
      }),
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    throw new Error("Verification email delivery failed");
  }
}

function queueVerification(email) {
  const config = getMailConfig();
  if (!config) return false;

  setImmediate(() => {
    sendVerification(email, config).catch(error => {
      console.error(
        "Verification email error:",
        error.code || error.name
      );
    });
  });

  return true;
}

class InvalidVerification extends Error {}

async function verifyEmail(token, password) {
  const tokenHash = hash(token);

  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          email: true,
          passwordHash: true,
          role: true,
          isActive: true,
          emailVerifiedAt: true,
        },
      },
    },
  });

  if (
    !record ||
    record.usedAt ||
    record.expiresAt <= new Date() ||
    record.email !== record.user.email ||
    !record.user.isActive ||
    record.user.role === "ADMIN" ||
    record.user.emailVerifiedAt
  ) return false;

  const valid = await bcrypt.compare(
    password,
    record.user.passwordHash
  );

  if (!valid) return false;

  try {
    return await prisma.$transaction(async tx => {
      const now = new Date();

      const userUpdated = await tx.user.updateMany({
        where: {
          id: record.userId,
          email: record.email,
          passwordHash: record.user.passwordHash,
          emailVerifiedAt: null,
          isActive: true,
          role: { not: "ADMIN" },
        },
        data: { emailVerifiedAt: now },
      });

      if (userUpdated.count !== 1) {
        throw new InvalidVerification();
      }

      const consumed = await tx.emailVerificationToken.updateMany({
        where: {
          tokenHash,
          userId: record.userId,
          email: record.email,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new InvalidVerification();
      }

      await tx.session.updateMany({
        where: {
          userId: record.userId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      return true;
    });
  } catch (error) {
    if (error instanceof InvalidVerification) return false;
    throw error;
  }
}

module.exports = {
  verificationRequired,
  needsEmailVerification,
  getMailConfig,
  queueVerification,
  verifyEmail,
};
