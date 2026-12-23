const adminService = require("../services/admin.service");
const { validateReason, validateRequiredReason } = require("../services/adminInternshipPolicy");
const reportService = require("../services/report.service");
const moderationLogService = require("../services/moderationLog.service");

function parsePositiveIntParam(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
    return null;
  }
  return n;
}

function parseUserId(req) {
  return parsePositiveIntParam(req.params.userId);
}

function parseInternshipId(req) {
  return parsePositiveIntParam(req.params.id);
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

const listCompanyHistory = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const userId = parseUserId(req);
  if (!userId) {
    return res.status(400).json({ success: false, message: "Invalid employer user ID" });
  }
  const { page = "1", pageSize = "10", ...other } = req.query;
  const number = parsePositiveIntParam(page);
  const size = parsePositiveIntParam(pageSize);
  if (!number || number > 100000 || !size || size > 50 || Object.keys(other).length) {
    return res.status(400).json({ success: false, message: "Invalid history pagination" });
  }

  try {
    const history = await adminService.listCompanyHistory(userId, number, size);
    if (!history) {
      return res.status(404).json({ success: false, message: "Employer profile not found" });
    }
    return res.status(200).json({ success: true, ...history });
  } catch (error) {
    console.error("Admin company history error:", error.name);
    return res.status(500).json({ success: false, message: "Unable to load company history." });
  }
};

function parseOptionalReason(req, res) {
  const result = validateReason(req.body?.reason);
  if (!result.ok) res.status(400).json({ success: false, message: result.message });
  return result;
}

const setEmployerVerificationHandler = (verificationStatus, successMessage) => async (req, res) => {
  try {
    const userId = parseUserId(req);

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "Invalid employer user ID",
      });
    }

    const reasonResult = parseOptionalReason(req, res);
    if (!reasonResult.ok) return;

    const result = await adminService.setEmployerVerification({
      userId,
      verificationStatus,
      adminId: req.user.id,
      reason: reasonResult.reason,
    });

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Employer profile not found",
        });
      }

      if (result.code === "CONFLICT") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          employer: result.employer,
        });
      }

      if (result.code === adminService.DEACTIVATED_TRANSITION_BLOCKED) {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
        });
      }

      if (result.code === "DEACTIVATION_REQUIRED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
        });
      }

      return res.status(400).json({
        success: false,
        message: "Unable to update employer verification",
      });
    }

    return res.status(200).json({
      success: true,
      message: result.changed
        ? successMessage
        : `Employer is already ${verificationStatus.toLowerCase()}`,
      employer: result.employer,
      changed: result.changed,
    });
  } catch (error) {
    console.error("Admin employer verification error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const approveEmployer = setEmployerVerificationHandler(
  "APPROVED",
  "Employer approved successfully"
);

const rejectEmployer = setEmployerVerificationHandler(
  "REJECTED",
  "Employer rejected successfully"
);

function parseRequiredReason(req, res) {
  const result = validateRequiredReason(req.body?.reason);
  if (!result.ok) res.status(400).json({ success: false, message: result.message, code: result.code });
  return result;
}

const transitionEmployerVerificationHandler = (action, successMessage) => async (req, res) => {
  try {
    const userId = parseUserId(req);
    if (!userId) {
      return res.status(400).json({ success: false, message: "Invalid employer user ID" });
    }

    const reasonResult = parseRequiredReason(req, res);
    if (!reasonResult.ok) return;

    const result =
      action === "deactivate"
        ? await adminService.deactivateEmployer({ userId, adminId: req.user.id, reason: reasonResult.reason })
        : await adminService.reactivateEmployer({ userId, adminId: req.user.id, reason: reasonResult.reason });

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return res.status(404).json({ success: false, message: "Employer profile not found" });
      }
      if (result.code === "CONFLICT") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          employer: result.employer,
        });
      }
      if (result.code === "DEACTIVATION_NOT_ALLOWED" || result.code === "REACTIVATION_NOT_ALLOWED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          employer: result.employer,
        });
      }
      return res.status(400).json({
        success: false,
        code: result.code,
        message: result.message || "Unable to update employer verification",
      });
    }

    return res.status(200).json({
      success: true,
      message: result.changed ? successMessage : (action === "deactivate"
        ? "Employer is already deactivated"
        : "Employer is already approved"),
      employer: result.employer,
      changed: result.changed,
    });
  } catch (error) {
    console.error(`Admin ${action} employer error:`, error.name);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const deactivateEmployer = transitionEmployerVerificationHandler(
  "deactivate",
  "Employer deactivated successfully"
);

const reactivateEmployer = transitionEmployerVerificationHandler(
  "reactivate",
  "Employer reactivated successfully"
);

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

    // DRAFT is recognized but not readable without an approved access policy.
    if (status === "DRAFT") {
      return res.status(403).json({
        success: false,
        code: adminService.PRIVATE_DRAFT_ACCESS_BLOCKED,
        message: "Private drafts are excluded from the admin moderation queue.",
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

    const result = await adminService.moderateInternship(id, action, {
      adminId: req.user.id,
      body: req.body,
    });

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Internship not found",
        });
      }

      if (["EXPIRED", "INVALID_TRANSITION", "VERSION_CONFLICT", "EMPLOYER_NOT_APPROVED",
        "EMPLOYER_INACTIVE", "POSTING_POLICY_VIOLATION", "INCOMPLETE_LISTING"].includes(result.code)) {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
        });
      }

      if (result.code === "PUBLICATION_BLOCKED") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: result.message,
          internship: { status: result.internship.status },
        });
      }

      if (result.code === adminService.PRIVATE_DRAFT_ACCESS_BLOCKED || result.code === "FORBIDDEN") {
        return res.status(403).json({
          success: false,
          code: result.code,
          message: result.message,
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
const removeInternship = moderateInternship(
  "REMOVE",
  "Internship removed successfully"
);

const createCuratedInternship = async (req, res) => {
  try {
    const result = await adminService.createCuratedInternship(req.body, req.user.id);

    if (!result.ok) {
      if (result.code === "FORBIDDEN") {
        return res.status(403).json({ success: false, message: "Administrator access required" });
      }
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

function parseReportId(req) {
  return parsePositiveIntParam(req.params.id);
}

const listReports = async (req, res) => {
  try {
    const { status, page = "1", pageSize = "10" } = req.query;

    if (
      status !== undefined &&
      (typeof status !== "string" || !reportService.REPORT_STATUSES.includes(status))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid report status filter",
      });
    }

    if (
      typeof page !== "string" ||
      !/^\d+$/.test(page) ||
      Number(page) < 1 ||
      Number(page) > 100000
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page number",
      });
    }

    if (
      typeof pageSize !== "string" ||
      !/^\d+$/.test(pageSize) ||
      Number(pageSize) < 1 ||
      Number(pageSize) > 50
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page size",
      });
    }

    const result = await reportService.listReports({
      status,
      page: Number(page),
      pageSize: Number(pageSize),
    });

    return res.status(200).json({
      success: true,
      message: "Reports retrieved successfully",
      ...result,
    });
  } catch (error) {
    console.error("Admin list reports error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getReportById = async (req, res) => {
  try {
    const id = parseReportId(req);
    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Invalid report ID",
      });
    }

    const report = await reportService.getReportById(id);
    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Report not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Report retrieved successfully",
      report,
    });
  } catch (error) {
    console.error("Admin get report error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const resolveReport = async (req, res) => {
  try {
    const reportId = parseReportId(req);
    if (!reportId) {
      return res.status(400).json({
        success: false,
        message: "Invalid report ID",
      });
    }

    const { resolutionNote } = req.body || {};
    if (typeof resolutionNote !== "string" || !resolutionNote.trim()) {
      return res.status(400).json({
        success: false,
        message: "Resolution details are required",
      });
    }

    const normalizedNote = resolutionNote.trim();
    if (normalizedNote.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Resolution details must be 1000 characters or less",
      });
    }

    const result = await reportService.resolveReport({
      reportId,
      adminId: req.user.id,
      resolutionNote: normalizedNote,
    });

    if (!result.ok) {
      if (result.code === "NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Report not found",
        });
      }

      if (result.code === "INVALID_TRANSITION") {
        return res.status(409).json({
          success: false,
          code: result.code,
          message: "Only unresolved reports can be resolved",
          report: result.report,
        });
      }

      return res.status(400).json({
        success: false,
        message: "Unable to resolve report",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Report resolved successfully",
      report: result.report,
    });
  } catch (error) {
    console.error("Admin resolve report error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const listModerationLogs = async (req, res) => {
  try {
    const { actionType, targetType, page = "1", pageSize = "10" } = req.query;

    if (
      actionType !== undefined &&
      (typeof actionType !== "string" ||
        !moderationLogService.MODERATION_ACTION_TYPES.includes(actionType))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid moderation action type filter",
      });
    }

    if (
      targetType !== undefined &&
      (typeof targetType !== "string" ||
        !moderationLogService.MODERATION_TARGET_TYPES.includes(targetType))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid moderation target type filter",
      });
    }

    if (
      typeof page !== "string" ||
      !/^\d+$/.test(page) ||
      Number(page) < 1 ||
      Number(page) > 100000
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page number",
      });
    }

    if (
      typeof pageSize !== "string" ||
      !/^\d+$/.test(pageSize) ||
      Number(pageSize) < 1 ||
      Number(pageSize) > 50
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page size",
      });
    }

    const result = await moderationLogService.listModerationLogs({
      actionType,
      targetType,
      page: Number(page),
      pageSize: Number(pageSize),
    });

    return res.status(200).json({
      success: true,
      message: "Moderation logs retrieved successfully",
      ...result,
    });
  } catch (error) {
    console.error("Admin list moderation logs error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  getDashboardStats,
  listEmployers,
  listCompanyHistory,
  approveEmployer,
  rejectEmployer,
  deactivateEmployer,
  reactivateEmployer,
  listInternships,
  approveInternship,
  rejectInternship,
  closeInternship,
  removeInternship,
  createCuratedInternship,
  listReports,
  getReportById,
  resolveReport,
  listModerationLogs,
};
