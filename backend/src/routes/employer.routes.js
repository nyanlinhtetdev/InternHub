const router = require("express").Router();
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles, requireApprovedEmployer } = require("../middleware/role.middleware");
const controller = require("../controllers/employer.controller");

const listings = require("../controllers/employerInternships.controller");
const applications = require("../controllers/application.controller");

router.use(protect, authorizeRoles("EMPLOYER"));
router.get("/dashboard", listings.dashboard);
router.get("/analytics", listings.analytics);
router.get("/profile", controller.getProfile);
router.get("/profile/preview", controller.previewProfile);
router.put("/profile", controller.updateProfile);
router.post("/profile/resubmit", controller.resubmit);

router.post("/internships", listings.create);
router.get("/internships", listings.list);
router.get("/internships/:id", listings.detail);
router.put("/internships/:id", listings.change("edit"));
router.delete("/internships/:id", listings.change("delete"));

for (const action of ["submit", "withdraw", "revise", "close"]) {
  router.patch("/internships/:id/" + action, listings.change(action));
}

router.get("/internships/:id/applicants", requireApprovedEmployer, applications.listApplicants);
router.get("/internships/:id/applicants/:applicationId", requireApprovedEmployer, applications.detailApplicant);
router.patch("/internships/:id/applicants/:applicationId/status", requireApprovedEmployer, applications.updateStatus);
router.get("/internships/:id/applicants/:applicationId/cv", requireApprovedEmployer, applications.downloadApplicantCv);

module.exports = router;
