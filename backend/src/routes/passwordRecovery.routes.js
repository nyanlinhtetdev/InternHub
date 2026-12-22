const express = require("express");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const prisma = require("../config/prisma");

const {
  PASSWORD_REQUIREMENTS,
  meetsPasswordRequirements,
} = require("../config/password");

const {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} = require("../config/cookie");

const router = express.Router();

const hashToken = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

const TTL = 30 * 60 * 1000;
const COOLDOWN = 60 * 1000;

const genericMessage =
  "If an account exists with this email, you will receive a password reset link.";

const invalidMessage =
  "This password reset link is invalid or has expired. Request a new link.";

function createLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({
        success: false,
        message: "Too many requests. Please try again later.",
      }),
  });
}

const forgotLimiter = createLimiter(5);
const resetLimiter = createLimiter(10);

function getMailConfig() {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const from = process.env.PASSWORD_RESET_FROM?.trim();

  const frontend = (
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === "production"
      ? ""
      : "http://localhost:5173")
  )
    .split(",")
    .map((value) => value.trim())
    .find(Boolean);

  if (!apiKey || !from || !frontend) return null;

  try {
    const url = new URL("/reset-password", frontend);

    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (process.env.NODE_ENV === "production" &&
        url.protocol !== "https:")
    ) {
      return null;
    }

    return {
      apiKey,
      from,
      resetUrl: url.href,
    };
  } catch {
    return null;
  }
}

async function sendEmail(config, to, subject, text, html) {
  const response = await fetch(
    "https://api.brevo.com/v3/smtp/email",
    {
      method: "POST",
      headers: {
        "api-key": config.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: "InternHub",
          email: config.from,
        },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    throw new Error("Email delivery failed");
  }
}

async function issueReset(email, config) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      isActive: true,
    },
  });

  if (!user?.isActive) return;

  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();

  const data = {
    tokenHash: hashToken(token),
    createdAt: now,
    expiresAt: new Date(now.getTime() + TTL),
    usedAt: null,
  };

  const existing = await prisma.passwordResetToken.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });

  if (existing) {
    const updated = await prisma.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        createdAt: {
          lte: new Date(now.getTime() - COOLDOWN),
        },
      },
      data,
    });

    if (updated.count !== 1) return;
  } else {
    try {
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          ...data,
        },
      });
    } catch (error) {
      if (error.code === "P2002") return;
      throw error;
    }
  }

  const url = new URL(config.resetUrl);
  url.searchParams.set("token", token);

  const link = url.href;
  const safeLink = link
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");

  await sendEmail(
    config,
    user.email,
    "Reset your InternHub password",
    "Reset your password: " + link +
      "\n\nThis link expires in 30 minutes. Ignore this email if you did not request it.",
    '<p>Reset your InternHub password.</p>' +
      '<p><a href="' + safeLink + '">Reset password</a></p>' +
      '<p>This link expires in 30 minutes and can only be used once.</p>'
  );
}

router.post(
  "/forgot-password",
  forgotLimiter,
  (req, res) => {
    res.set("Cache-Control", "no-store");

    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address.",
      });
    }

    const config = getMailConfig();

    if (!config) {
      return res.status(503).json({
        success: false,
        message: "Password recovery is temporarily unavailable.",
      });
    }

    res.status(200).json({
      success: true,
      message: genericMessage,
    });

    setImmediate(() => {
      issueReset(email, config).catch((error) => {
        console.error(
          "Password recovery delivery error:",
          error.code || error.name
        );
      });
    });
  }
);

class InvalidReset extends Error {}

router.post(
  "/reset-password",
  resetLimiter,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    const { token, password } = req.body || {};

    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      return res.status(400).json({
        success: false,
        message: invalidMessage,
      });
    }

    if (!meetsPasswordRequirements(password)) {
      return res.status(400).json({
        success: false,
        message: PASSWORD_REQUIREMENTS,
      });
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must not exceed 72 bytes.",
      });
    }

    try {
      const tokenHash = hashToken(token);

      const record =
        await prisma.passwordResetToken.findUnique({
          where: { tokenHash },
          select: {
            userId: true,
            expiresAt: true,
            usedAt: true,
            user: {
              select: {
                email: true,
                isActive: true,
                passwordHash: true,
              },
            },
          },
        });

      if (
        !record ||
        record.usedAt ||
        record.expiresAt <= new Date() ||
        !record.user.isActive
      ) {
        throw new InvalidReset();
      }

      const passwordHash = await bcrypt.hash(password, 12);

      await prisma.$transaction(async (tx) => {
        const updated = await tx.user.updateMany({
          where: {
            id: record.userId,
            isActive: true,
            passwordHash: record.user.passwordHash,
          },
          data: { passwordHash },
        });

        if (updated.count !== 1) {
          throw new InvalidReset();
        }

        const now = new Date();

        const consumed =
          await tx.passwordResetToken.updateMany({
            where: {
              userId: record.userId,
              tokenHash,
              usedAt: null,
              expiresAt: { gt: now },
            },
            data: { usedAt: now },
          });

        if (consumed.count !== 1) {
          throw new InvalidReset();
        }

        await tx.session.updateMany({
          where: {
            userId: record.userId,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
      });

      res.clearCookie(
        SESSION_COOKIE_NAME,
        sessionCookieOptions
      );

      res.status(200).json({
        success: true,
        message: "Password reset successfully. Please sign in again.",
      });

      const config = getMailConfig();

      if (config) {
        const message =
          "Your InternHub password has been reset. Contact support if you did not make this change.";

        setImmediate(() => {
          sendEmail(
            config,
            record.user.email,
            "Your InternHub password was reset",
            message,
            "<p>" + message + "</p>"
          ).catch((error) => {
            console.error(
              "Password reset notification error:",
              error.name
            );
          });
        });
      }
    } catch (error) {
      if (error instanceof InvalidReset) {
        return res.status(400).json({
          success: false,
          message: invalidMessage,
        });
      }

      console.error(
        "Password reset error:",
        error.code || error.name
      );

      return res.status(500).json({
        success: false,
        message: "Unable to reset your password.",
      });
    }
  }
);

module.exports = router;
