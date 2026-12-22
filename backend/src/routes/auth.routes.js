const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");

const { protect } = require("../middleware/auth.middleware");

const { loginLimiter } = require("../middleware/rateLimit.middleware");

// Register Route
router.post("/register", authController.register);

// Login Route with Rate Limiting
router.post(
  "/login",
  loginLimiter,
  authController.login
);

// Get Current User Route
router.get(
  "/me",
  protect,
  authController.getMe
);


// Sign out the current user
router.post(
  "/logout",
  protect,
  authController.logout
);


// Restore an existing session
router.post(
  "/restore",
  authController.restoreSession
);

router.use(require("./passwordRecovery.routes"));

module.exports = router;
