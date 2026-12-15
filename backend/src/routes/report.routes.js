const express = require("express");

const reportController = require("../controllers/report.controller");
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");

const router = express.Router();

router.post("/", protect, authorizeRoles("USER"), reportController.createReport);

module.exports = router;
