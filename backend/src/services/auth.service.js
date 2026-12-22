const crypto = require("node:crypto");
const prisma = require("../config/prisma");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { needsEmailVerification } =
  require("./emailVerification.service");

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

  const sessionToken = crypto
    .randomBytes(32)
    .toString("hex");

  const tokenHash = crypto
    .createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // Session validity: 7 days
  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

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

  // Hash the session token before database lookup
  const tokenHash = crypto
    .createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // Retrieve the active session
  const session = await prisma.session.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },

    select: {
      id: true,
      expiresAt: true,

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

  // Reject invalid or inactive sessions
  if (
    !session ||
    !session.user.isActive ||
    needsEmailVerification(session.user)
  ) {
    return null;
  }

  // Issue a new access token
  const token = jwt.sign(
    {
      userId: session.user.id,
      role: session.user.role,
      sessionId: session.id,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "1h",
    }
  );

  return {
    token,

    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      employerProfile: session.user.employerProfile,
    },
  };
};

module.exports = {
  registerUser,
  loginUser,
  logoutUser,
  restoreSession,
};