const express = require("express");
const router = express.Router();

const profileController = require("../controllers/profile.controller");

const { protect } = require("../middleware/auth.middleware");

const { authorizeRoles } = require("../middleware/role.middleware");

// Get User Profile
router.get(
  "/",
  protect,
  authorizeRoles("USER"),
  profileController.getProfile
);

// Update User Profile
router.put(
  "/",
  protect,
  authorizeRoles("USER"),
  profileController.updateProfile
);

// Change Password
router.patch(
  "/password",
  protect,
  profileController.changePassword
);

module.exports = router;