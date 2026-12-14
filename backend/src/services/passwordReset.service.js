const crypto = require("node:crypto");
const prisma = require("../config/prisma");

// Reset links expire after 15 minutes
const RESET_TOKEN_TTL = 15 * 60 * 1000;

// Generate a cryptographically secure token
function generateResetToken() {
  return crypto.randomBytes(32).toString("hex");
}

// Hash the token before database storage
function hashResetToken(token) {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

// Create or replace a password reset token
async function createResetToken(userId, db = prisma) {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error("Invalid user ID");
  }

  const token = generateResetToken();

  const tokenHash = hashResetToken(token);

  const createdAt = new Date();

  const expiresAt = new Date(
    createdAt.getTime() + RESET_TOKEN_TTL
  );

  await db.passwordResetToken.upsert({
    where: {
      userId,
    },

    create: {
      userId,
      tokenHash,
      createdAt,
      expiresAt,
    },

    update: {
      tokenHash,
      createdAt,
      expiresAt,
      usedAt: null,
    },
  });

  // Only pass this token to the email service
  return {
    token,
    expiresAt,
  };
}

// Validate token format
function isValidTokenFormat(token) {
  return (
    typeof token === "string" &&
    /^[a-f0-9]{64}$/.test(token)
  );
}

// Find an unused and unexpired token
async function findResetToken(token, db = prisma) {
  if (!isValidTokenFormat(token)) {
    return null;
  }

  const tokenHash = hashResetToken(token);

  return db.passwordResetToken.findFirst({
    where: {
      tokenHash,
      usedAt: null,
      expiresAt: {
        gt: new Date(),
      },
      user: {
        isActive: true,
        role: {
          in: ["USER", "EMPLOYER"],
        },
      },
    },

    select: {
      id: true,
      userId: true,
      expiresAt: true,
    },
  });
}

// Call inside the password update transaction
async function consumeResetToken(tx, token) {
  if (!isValidTokenFormat(token)) {
    return false;
  }

  const result = await tx.passwordResetToken.updateMany({
    where: {
      tokenHash: hashResetToken(token),
      usedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },

    data: {
      usedAt: new Date(),
    },
  });

  return result.count === 1;
}

module.exports = {
  generateResetToken,
  hashResetToken,
  createResetToken,
  findResetToken,
  consumeResetToken,
  isValidTokenFormat,
  RESET_TOKEN_TTL,
};
