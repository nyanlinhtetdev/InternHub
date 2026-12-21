const service = require("../services/application.service");

function handle(operation, status = 200) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const result = await operation(req);
      return res.status(status).json({ success: true, ...result });
    } catch (error) {
      if (error instanceof service.ApplicationError) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
          ...(error.fields && { fields: error.fields }),
        });
      }
      console.error("Application error:", error.name, error.code);
      return res.status(500).json({
        success: false,
        message: "Unable to process application request.",
      });
    }
  };
}

function streamCv(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    try {
      const { filePath, filename } = await operation(req);
      return res.download(filePath, filename, (error) => {
        if (error && !res.headersSent) {
          return res.status(error.code === "ENOENT" ? 404 : 500).json({
            success: false,
            message: "CV unavailable.",
          });
        }
      });
    } catch (error) {
      if (error instanceof service.ApplicationError) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
        });
      }
      console.error("Application CV download error:", error.name, error.code);
      return res.status(500).json({
        success: false,
        message: "CV unavailable.",
      });
    }
  };
}

// Student / Applicant handlers
exports.submit = handle((req) => service.submitApplication(req.user.id, req.body), 201);
exports.listMine = handle((req) => service.listUserApplications(req.user.id, req.query));
exports.detailMine = handle((req) => service.getUserApplication(req.user.id, req.params.id));
exports.downloadMyCv = streamCv((req) => service.getUserApplicationCv(req.user.id, req.params.id));

// Employer (owner of internship) handlers
exports.listApplicants = handle((req) =>
  service.listInternshipApplicants(req.employer.id, req.params.id, req.query)
);
exports.detailApplicant = handle((req) =>
  service.getInternshipApplicant(req.employer.id, req.params.id, req.params.applicationId)
);
exports.updateStatus = handle((req) =>
  service.updateApplicationStatus(
    req.employer.id,
    req.user.id,
    req.params.id,
    req.params.applicationId,
    req.body
  )
);
exports.downloadApplicantCv = streamCv((req) =>
  service.getInternshipApplicantCv(req.employer.id, req.params.id, req.params.applicationId)
);
