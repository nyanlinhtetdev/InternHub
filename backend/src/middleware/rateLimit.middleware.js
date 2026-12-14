const { rateLimit } = require("express-rate-limit");

// Limit repeated failed login attempts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 5,

  standardHeaders: true,

  legacyHeaders: false,

  skipSuccessfulRequests: true,

  handler: (req, res) => {
    return res.status(429).json({
      success: false,
      message:
        "Too many unsuccessful sign-in attempts. Please try again in 15 minutes.",
    });
  },
});

module.exports = {
  loginLimiter,
};
