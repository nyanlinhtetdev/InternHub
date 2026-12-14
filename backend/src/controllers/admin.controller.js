const adminService = require("../services/admin.service");

function parseUserId(req) {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return null;
  }
  return userId;
}

function parseInternshipId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    return null;
  }
  return id;
}

const getDashboardStats = async (req, res) => {
  try {
    const stats = await adminService.getDashboardStats();

    return res.status(200).json({
      success: true,
      message: "Admin dashboard statistics retrieved successfully",
      stats,
    });
  } catch (error) {
    console.error("Admin stats error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const listEmployers = async (req, res) => {
  try {
    const { status } = req.query;

    if (
      status !== undefined &&
      (typeof status !== "string" ||
        !adminService.VERIFICATION_STATUSES.includes(status))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid verification status filter",
      });
    }

    const employers = await adminService.listEmployers({
      verificationStatus: status,
    });

    return res.status(200).json({
      success: true,
      message: "Employers retrieved successfully",
      employers,
    });
  } catch (error) {
    console.error("Admin list employers error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const approveEmployer = async (req, res) => {
  try {
    const userId = parseUserId(req);

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "Invalid employer user ID",
      });
    }

    const employer = await adminService.setEmployerVerification(
      userId,
      "APPROVED"
    );

    if (!employer) {
      return res.status(404).json({
        success: false,
        message: "Employer profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employer approved successfully",
      employer,
    });
  } catch (error) {
    console.error("Admin approve employer error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const rejectEmployer = async (req, res) => {
  try {
    const userId = parseUserId(req);

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "Invalid employer user ID",
      });
    }

    const employer = await adminService.setEmployerVerification(
      userId,
      "REJECTED"
    );

    if (!employer) {
      return res.status(404).json({
        success: false,
        message: "Employer profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employer rejected successfully",
      employer,
    });
  } catch (error) {
    console.error("Admin reject employer error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const listInternships = async (req, res) => {
  try {
    const { status } = req.query;

    if (
      status !== undefined &&
      (typeof status !== "string" ||
        !adminService.INTERNSHIP_STATUSES.includes(status))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid internship status filter",
      });
    }

    const internships = await adminService.listInternships({ status });

    return res.status(200).json({
      success: true,
      message: "Internships retrieved successfully",
      internships,
    });
  } catch (error) {
    console.error("Admin list internships error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const moderateInternship = (action, successMessage) => async (req, res) => {
  try {
    const id = parseInternshipId(req);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Invalid internship ID",
      });
    }

    const result = await adminService.moderateInternship(id, action);

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Internship not found",
        });
      }

      if (result.code === "EXPIRED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          internship: result.internship,
        });
      }

      if (result.code === "INVALID_TRANSITION") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          internship: result.internship,
        });
      }

      if (result.code === "PUBLICATION_BLOCKED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          internship: result.internship,
        });
      }

      return res.status(400).json({
        success: false,
        code: result.code,
        message: result.message || "Invalid moderation request",
      });
    }

    return res.status(200).json({
      success: true,
      message: successMessage,
      internship: result.internship,
    });
  } catch (error) {
    console.error(`Admin ${action.toLowerCase()} internship error:`, error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const approveInternship = moderateInternship(
  "APPROVE",
  "Internship approved successfully"
);
const rejectInternship = moderateInternship(
  "REJECT",
  "Internship rejected successfully"
);
const closeInternship = moderateInternship(
  "CLOSE",
  "Internship closed successfully"
);

const createCuratedInternship = async (req, res) => {
  try {
    const result = await adminService.createCuratedInternship(req.body);

    if (!result.ok) {
      if (result.code === "VALIDATION_ERROR") {
        return res.status(400).json({
          success: false,
          code: result.code,
          message: result.message,
        });
      }

      if (result.code === "DUPLICATE") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          internship: result.internship,
        });
      }

      if (result.code === "SCHEMA_BLOCKED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
        });
      }

      return res.status(400).json({
        success: false,
        code: result.code,
        message: result.message || "Unable to create internship",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Curated internship created successfully",
      internship: result.internship,
    });
  } catch (error) {
    console.error("Admin create curated internship error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  getDashboardStats,
  listEmployers,
  approveEmployer,
  rejectEmployer,
  listInternships,
  approveInternship,
  rejectInternship,
  closeInternship,
  createCuratedInternship,
};
