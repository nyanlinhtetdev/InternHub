const express = require("express");
const router = express.Router();

const controller = require("../controllers/application.controller");
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");

router.use(protect, authorizeRoles("USER"));

router.post("/", controller.submit);
router.get("/", controller.listMine);
router.get("/:id", controller.detailMine);
router.get("/:id/cv", controller.downloadMyCv);

module.exports = router;
