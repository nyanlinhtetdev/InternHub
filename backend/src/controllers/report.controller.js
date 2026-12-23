const reportService = require("../services/report.service");

function parseInternshipId(value) {
  // Reject booleans, arrays, objects, floats, and non-digit strings.
  if (typeof value === "boolean" || value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 1 || value > 2147483647) return null;
    return value;
  }
  if (typeof value === "string") {
    if (!/^[1-9]\d*$/.test(value)) return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 2147483647) return null;
    return n;
  }
  return null;
}

const createReport = async (req, res) => {
  try {
    const internshipId = parseInternshipId(req.body?.internshipId);

    if (!internshipId) {
      return res.status(400).json({
        success: false,
        message: "Invalid internship ID",
      });
    }

    const { reason } = req.body || {};

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Report reason is required",
      });
    }

    const normalizedReason = reason.trim();
    if (normalizedReason.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Report reason must be 1000 characters or less",
      });
    }

    const result = await reportService.createReport({
      internshipId,
      reporterId: req.user.id,
      reason: normalizedReason,
    });

    if (!result.ok) {
      if (result.code === "INTERNSHIP_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Internship not found",
        });
      }

      if (result.code === "DUPLICATE_REPORT") {
        return res.status(409).json({
          success: false,
          message:
            "You have already reported this internship and it is still under review",
          report: result.report,
        });
      }

      if (result.code === reportService.PRIVATE_DRAFT_ACCESS_BLOCKED) {
        return res.status(403).json({
          success: false,
          code: result.code,
          message: "Private drafts cannot be reported.",
        });
      }

      return res.status(400).json({
        success: false,
        message: "Unable to submit report",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Report submitted successfully",
      report: result.report,
    });
  } catch (error) {
    console.error("Create report error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  createReport,
};
