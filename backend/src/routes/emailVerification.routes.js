const express = require("express");
const { rateLimit } = require("express-rate-limit");
const verification = require("../services/emailVerification.service");

const router = express.Router();

function limiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({
      success: false,
      message: "Too many requests. Please try again later.",
    }),
  });
}

router.post("/resend-verification", limiter(5), (req, res) => {
  res.set("Cache-Control", "no-store");

  const email = typeof req.body?.email === "string"
    ? req.body.email.trim().toLowerCase()
    : "";

  if (!email || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid email address.",
    });
  }

  if (
    !verification.verificationRequired() ||
    !verification.queueVerification(email)
  ) {
    return res.status(503).json({
      success: false,
      message: "Email verification is temporarily unavailable.",
    });
  }

  return res.json({
    success: true,
    message:
      "If an eligible account exists, a verification email will be sent.",
  });
});

router.post("/verify-email", limiter(10), async (req, res) => {
  res.set("Cache-Control", "no-store");

  const { token, password } = req.body || {};

  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token) ||
    typeof password !== "string" ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid verification details.",
    });
  }

  try {
    const verified = await verification.verifyEmail(token, password);

    if (!verified) {
      return res.status(400).json({
        success: false,
        message: "Invalid password or expired verification link.",
      });
    }

    return res.json({
      success: true,
      message: "Email verified successfully. Please sign in.",
    });
  } catch (error) {
    console.error("Email verification error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Unable to verify email. Please try again.",
    });
  }
});

module.exports = router;
