const authService = require("../services/auth.service");
const emailVerification = require("../services/emailVerification.service");
const { SESSION_COOKIE_NAME, sessionCookieOptions } = require("../config/cookie");
const { PASSWORD_REQUIREMENTS, meetsPasswordRequirements } = require("../config/password");

// ==========================================
// REGISTER USER OR EMPLOYER
// ==========================================

const register = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role = "USER",
      companyName,
      companyAddress,
      companyWebsite,
      registrationNumber,
    } = req.body || {};

    // Validate required fields
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required",
      });
    }

    // Allow only USER and EMPLOYER registration
    if (!["USER", "EMPLOYER"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid account type",
      });
    }

    // Validate email
    const normalizedEmail = email.trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address",
      });
    }

    // Validate password length
    if (!meetsPasswordRequirements(password)) {
      return res.status(400).json({
        success: false,
        message: PASSWORD_REQUIREMENTS,
      });
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must not exceed 72 bytes",
      });
    }

    // Validate employer information
    if (role === "EMPLOYER") {
      const companyFields = [
        companyName,
        companyAddress,
        companyWebsite,
      ];

      // Registration number is optional
      if (
        registrationNumber != null &&
        typeof registrationNumber !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid company registration number",
        });
      }

      if (
        companyFields.some(
          (field) =>
            typeof field !== "string" || !field.trim()
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Company name, address and website are required",
        });
      }

      // Validate company website or social media URL
      try {
        const url = new URL(companyWebsite.trim());

        if (!["http:", "https:"].includes(url.protocol)) {
          throw new Error("Invalid URL");
        }
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid company website or social media URL",
        });
      }
    }

    if (
      emailVerification.verificationRequired() &&
      !emailVerification.getMailConfig()
    ) {
      return res.status(503).json({
        success: false,
        message: "Email verification is temporarily unavailable.",
      });
    }

    // Create account
    const user = await authService.registerUser({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role,

      ...(role === "EMPLOYER" && {
        companyName: companyName.trim(),
        companyAddress: companyAddress.trim(),
        companyWebsite: companyWebsite.trim(),
        registrationNumber: registrationNumber?.trim() || null,
      }),
    });

    const emailVerificationRequired =
      emailVerification.verificationRequired();

    if (emailVerificationRequired) {
      emailVerification.queueVerification(user.email);
    }

    // Registration successful
    return res.status(201).json({
      success: true,
      emailVerificationRequired,
      message:
        emailVerificationRequired
          ? "Account created. Please verify your email."
          :
        role === "EMPLOYER"
          ? "Your company registration has been submitted for review."
          : "Registration successful",
      user,
    });

  } catch (error) {
    // Duplicate account
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Account information already exists",
      });
    }

    console.error(
      "Registration error:",
      error.code || error.name
    );

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// ==========================================
// LOGIN USER OR EMPLOYER
// ==========================================

const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    // Validate required fields
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    // Validate password length
    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Invalid password length",
      });
    }

    // Normalize email
    const normalizedEmail = email.trim().toLowerCase();

    // Authenticate account
    const result = await authService.loginUser({
      email: normalizedEmail,
      password,
    });

    // Invalid email or password
    if (!result) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (result.emailNotVerified) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before signing in.",
      });
    }

    // Validate session credentials
    if (
      typeof result.sessionToken !== "string" ||
      !result.sessionToken ||
      !(result.expiresAt instanceof Date) ||
      !(result.expiresAt.getTime() > Date.now())
    ) {
      return res.status(500).json({
        success: false,
        message: "Unable to start your session. Please try again.",
      });
    }

    // Set HTTP-only session cookie
    res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
      ...sessionCookieOptions,
      expires: result.expiresAt,
    });

    // Prevent caching authentication responses
    res.set("Cache-Control", "no-store");

    // Login successful
    return res.status(200).json({
      success: true,
      message: "Login successful",
      token: result.token,
      user: result.user,
    });

  } catch (error) {
    console.error("Login error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// ==========================================
// GET CURRENT USER
// ==========================================

const getMe = (req, res) => {
  return res.status(200).json({
    success: true,
    message: "User information retrieved successfully",
    user: req.user,
  });
};

// ==========================================
// EXPORT FUNCTIONS
// ==========================================


// Sign out and revoke the current session
const logout = async (req, res) => {
  try {
    await authService.logoutUser(
      req.user.id,
      req.sessionId
    );

    // Clear the authentication cookie
    res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "You have been signed out successfully.",
    });

  } catch (error) {
    console.error("Logout error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Unable to sign out. Please try again.",
    });
  }
};


// Restore an existing authenticated session
const restoreSession = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");

    // Read the HTTP-only session cookie
    const sessionToken = req.cookies?.[SESSION_COOKIE_NAME];

    if (!sessionToken) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to continue.",
      });
    }

    // Validate the session
    const result = await authService.restoreSession(
      sessionToken
    );

    // A delayed failure must never overwrite another tab's rotated cookie.
    if (!result) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
    }
    if (result.concurrent) {
      return res.status(409).json({
        success: false,
        code: "SESSION_ROTATED",
        message: "Another request renewed this session. Please retry.",
      });
    }

    res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
      ...sessionCookieOptions,
      expires: result.expiresAt,
    });

    // Return the new access token and account details
    return res.status(200).json({
      success: true,
      message: "Session restored successfully.",
      token: result.token,
      user: result.user,
    });

  } catch (error) {
    console.error("Session restore error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Unable to restore your session. Please try again.",
    });
  }
};

module.exports = {
  register,
  login,
  getMe,
  logout,
  restoreSession,
};
