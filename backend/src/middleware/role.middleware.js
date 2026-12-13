const prisma = require("../config/prisma");

// Role-Based Access Control
const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    next();
  };
};

// Employer Approval Middleware
const requireApprovedEmployer = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (req.user.role !== "EMPLOYER") {
      return res.status(403).json({
        success: false,
        message: "Employer access only",
      });
    }

    const employer = await prisma.employerProfile.findUnique({
      where: {
        userId: req.user.id,
      },
      select: {
        id: true,
        companyName: true,
        verificationStatus: true,
      },
    });

    if (!employer) {
      return res.status(403).json({
        success: false,
        message: "Employer profile not found",
      });
    }

    if (employer.verificationStatus === "PENDING") {
      return res.status(403).json({
        success: false,
        message: "Your company is awaiting admin approval",
      });
    }

    if (employer.verificationStatus !== "APPROVED") {
      return res.status(403).json({
        success: false,
        message: "Your company is not approved",
      });
    }

    req.employer = employer;

    next();

  } catch (error) {
    console.error("Employer verification error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  authorizeRoles,
  requireApprovedEmployer,
};