const express = require("express");

const adminController = require("../controllers/admin.controller");
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");

const router = express.Router();

router.use(protect, authorizeRoles("ADMIN"));

router.get("/stats", adminController.getDashboardStats);
router.get("/employers", adminController.listEmployers);
router.get("/employers/:userId/history", adminController.listCompanyHistory);
router.patch("/employers/:userId/approve", adminController.approveEmployer);
router.patch("/employers/:userId/reject", adminController.rejectEmployer);
router.patch("/employers/:userId/deactivate", adminController.deactivateEmployer);
router.patch("/employers/:userId/reactivate", adminController.reactivateEmployer);

router.get("/internships", adminController.listInternships);
router.post("/internships", adminController.createCuratedInternship);
router.patch("/internships/:id/approve", adminController.approveInternship);
router.patch("/internships/:id/reject", adminController.rejectInternship);
router.patch("/internships/:id/close", adminController.closeInternship);
router.patch("/internships/:id/remove", adminController.removeInternship);

router.get("/reports", adminController.listReports);
router.get("/reports/:id", adminController.getReportById);
router.patch("/reports/:id/resolve", adminController.resolveReport);

router.get("/moderation-logs", adminController.listModerationLogs);

module.exports = router;
