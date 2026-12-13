const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const { protect } = require("../middleware/auth.middleware");

// Register Route
router.post("/register", authController.register);

// Login Route
router.post("/login", authController.login);

// Get Current User Route
router.get("/me", protect, authController.getMe);

module.exports = router;