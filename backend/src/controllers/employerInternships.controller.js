const service = require("../services/employerInternships.service");

function handle(operation, status = 200) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const result = await operation(req);
      return res.status(status).json({ success: true, ...result });
    } catch (error) {
      if (error instanceof service.ListingError) {
        return res.status(error.status).json({ success: false, message: error.message, fields: error.fields });
      }
      console.error("Employer internship error", error.name, error.code);
      return res.status(500).json({ success: false, message: "Unable to process internship." });
    }
  };
}

exports.dashboard = handle(req => service.dashboard(req.user.id));
exports.analytics = handle(req => require("../services/employerAnalytics.service").analytics(req.user.id, req.query));
exports.create = handle(req => service.create(req.user.id, req.body), 201);
exports.list = handle(req => service.list(req.user.id, req.query));
exports.detail = handle(req => service.detail(req.user.id, req.params.id));
exports.change = action => handle(req => service.change(req.user.id, req.params.id, action, req.body));
