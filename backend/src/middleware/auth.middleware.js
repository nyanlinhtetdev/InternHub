const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const { needsEmailVerification } =
  require("../services/emailVerification.service");

// Protect authenticated routes
const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    // Check authorization header
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
    }

    // Verify JWT access token
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ["HS256"],
      }
    );

    // Validate token payload
    if (
      !Number.isInteger(decoded.userId) ||
      typeof decoded.sessionId !== "string" ||
      !decoded.sessionId ||
      !Number.isInteger(decoded.exp)
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session is no longer valid. Please sign in again.",
      });
    }

    // Find an active session belonging to this user
    const session = await prisma.session.findFirst({
      where: {
        id: decoded.sessionId,
        userId: decoded.userId,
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

    // Reject expired or revoked sessions
    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
    }

    // Reject inactive accounts
    if (!session.user.isActive) {
      return res.status(401).json({
        success: false,
        message: "Your account is currently unavailable.",
      });
    }

    if (needsEmailVerification(session.user)) {
      return res.status(401).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before continuing.",
      });
    }

    // Attach authenticated user and session
    req.user = session.user;
    req.sessionId = session.id;

    return next();

  } catch (error) {

    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        code: "ACCESS_TOKEN_EXPIRED",
        message: "Your session needs to be renewed.",
      });
    }

    if (
      error.name === "JsonWebTokenError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Please sign in again to continue.",
      });
    }

    console.error("Authentication error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Unable to verify your session. Please try again.",
    });
  }
};

module.exports = { protect };
