const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");

const { protect } = require("../middleware/auth.middleware");

const { loginLimiter } = require("../middleware/rateLimit.middleware");

// Register Route
const { rateLimit } = require("express-rate-limit");

const { verificationRequired } =
  require("../services/emailVerification.service");

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => !verificationRequired(),
  handler: (_req, res) => res.status(429).json({
    success: false,
    message: "Too many registration attempts.",
  }),
});

router.post("/register", registerLimiter, authController.register);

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
router.use(require("./emailVerification.routes"));

module.exports = router;
