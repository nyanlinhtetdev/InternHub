const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { needsEmailVerification } =
  require("./emailVerification.service");

const DAY = 24 * 60 * 60 * 1000;
const IDLE_LIMIT = 7 * DAY;
const ABSOLUTE_LIMIT = 30 * DAY;
const CONCURRENT_RESTORE_MS = 10_000;
const newToken = () => crypto.randomBytes(32).toString("hex");
const hashToken = value => crypto.createHash("sha256").update(value).digest("hex");

// Register User or Employer
const registerUser = async ({
  name,
  email,
  password,
  role = "USER",
  companyName,
  companyAddress,
  companyWebsite,
  registrationNumber,
}) => {
  if (!["USER", "EMPLOYER"].includes(role)) {
    throw new Error("Invalid registration role");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const data = {
    name,
    email,
    passwordHash,
    role,
  };

  // Create User Profile
  if (role === "USER") {
    data.studentProfile = {
      create: {},
    };
  }

  // Create Employer Profile
  if (role === "EMPLOYER") {
    data.employerProfile = {
      create: {
        companyName,
        companyAddress,
        companyWebsite,
        registrationNumber,
        verificationStatus: "PENDING",
      },
    };
  }

  const user = await prisma.user.create({
    data,

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      studentProfile: { omit: { cvStorageKey: true } },
      employerProfile: true,
    },
  });

  return user;
};

// Login User or Employer
const loginUser = async ({ email, password }) => {
  const user = await prisma.user.findUnique({
    where: { email },

    include: {
      employerProfile: {
        select: {
          companyName: true,
          verificationStatus: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  const isPasswordValid = await bcrypt.compare(
    password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    return null;
  }

  if (needsEmailVerification(user)) {
    return { emailNotVerified: true };
  }

  // Generate secure session credentials
  const sessionId = crypto.randomUUID();

  const sessionToken = newToken();
  const tokenHash = hashToken(sessionToken);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + IDLE_LIMIT);

  // Generate JWT access token
  const token = jwt.sign(
    {
      userId: user.id,
      role: user.role,
      sessionId,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "1h",
    }
  );

  // Store session in database
  await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      tokenHash,
      createdAt,
      expiresAt,
    },
  });

  return {
    token,
    sessionToken,
    expiresAt,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      employerProfile: user.employerProfile,
    },
  };
};


// Revoke the current login session
const logoutUser = async (userId, sessionId) => {
  if (
    !Number.isInteger(userId) ||
    typeof sessionId !== "string" ||
    !sessionId
  ) {
    throw new Error("Invalid session information");
  }

  const result = await prisma.session.updateMany({
    where: {
      id: sessionId,
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  return result.count;
};


// Restore an existing authenticated session
const restoreSession = async (sessionToken) => {
  if (
    typeof sessionToken !== "string" ||
    !/^[a-f0-9]{64}$/.test(sessionToken)
  ) {
    return null;
  }

  const tokenHash = hashToken(sessionToken);
  const session = await prisma.session.findFirst({
    where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          emailVerifiedAt: true,

          employerProfile: {
            select: {
              companyName: true,
              verificationStatus: true,
            },
          },
        },
      },
    },
  });

  if (!session) return handleUsedToken(tokenHash);
  if (
    !session.user.isActive ||
    needsEmailVerification(session.user)
  ) {
    return null;
  }

  const now = new Date();
  const expiresAt = new Date(Math.min(
    now.getTime() + IDLE_LIMIT,
    session.createdAt.getTime() + ABSOLUTE_LIMIT
  ));
  if (expiresAt <= now) return null;
  const replacement = newToken();

  // Sign before committing so a signing error cannot strand the browser.
  const token = jwt.sign(
    {
      userId: session.user.id,
      role: session.user.role,
      sessionId: session.id,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      jwtid: crypto.randomUUID(),
      expiresIn: process.env.JWT_EXPIRES_IN || "1h",
    }
  );

  // Only one request can consume this hash. Record it in the same commit.
  const rotated = await prisma.$transaction(async tx => {
    const result = await tx.session.updateMany({
      where: {
        id: session.id, tokenHash, revokedAt: null, expiresAt: { gt: new Date() },
      },
      data: { tokenHash: hashToken(replacement), expiresAt },
    });
    if (!result.count) return false;
    await tx.sessionRotation.create({
      data: { sessionId: session.id, tokenHash, rotatedAt: new Date() },
    });
    return true;
  });
  if (!rotated) return handleUsedToken(tokenHash);

  return {
    token,
    sessionToken: replacement,
    expiresAt,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      employerProfile: session.user.employerProfile,
    },
  };
};

async function handleUsedToken(tokenHash) {
  const used = await prisma.sessionRotation.findUnique({ where: { tokenHash } });
  if (!used) return null;

  // A second tab may still be awaiting the first response's Set-Cookie.
  // Never issue credentials for a consumed token, even during this window.
  const now = new Date();
  if (now.getTime() - used.rotatedAt.getTime() < CONCURRENT_RESTORE_MS) {
    return { concurrent: true };
  }
  await prisma.session.updateMany({
    where: { id: used.sessionId, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
  return null;
}

module.exports = {
  registerUser,
  loginUser,
  logoutUser,
  restoreSession,
};
