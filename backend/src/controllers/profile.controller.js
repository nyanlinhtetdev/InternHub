const profileService = require("../services/profile.service");
const { PASSWORD_REQUIREMENTS, meetsPasswordRequirements } = require("../config/password");

// Get Student Profile
const getProfile = async (req, res) => {
  try {
    if (req.user.role !== "USER") {
      return res.status(403).json({
        success: false,
        message: "Student access only",
      });
    }

    const userId = req.user.id;

    const profile = await profileService.getProfile(userId);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile retrieved successfully",
      profile,
    });

  } catch (error) {
    console.error("Get profile error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Update Student Profile
const updateProfile = async (req, res) => {
  try {
    if (req.user.role !== "USER") {
      return res.status(403).json({
        success: false,
        message: "Student access only",
      });
    }

    const userId = req.user.id;

    const {
      name,
      phone,
      university,
      major,
      bio,
      skills,
      resumeUrl,
      profileImage,
    } = req.body || {};

    // Validate profile fields
    const fields = {
      name,
      phone,
      university,
      major,
      bio,
      resumeUrl,
      profileImage,
    };

    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && typeof value !== "string") {
        return res.status(400).json({
          success: false,
          message: `${key} must be a string`,
        });
      }
    }

    // Validate name
    if (name !== undefined && !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Name cannot be empty",
      });
    }

    // Validate skills
    if (
      skills !== undefined &&
      (!Array.isArray(skills) ||
        !skills.every((skill) => typeof skill === "string"))
    ) {
      return res.status(400).json({
        success: false,
        message: "Skills must be an array of strings",
      });
    }

    // Validate URLs
    for (const url of [resumeUrl, profileImage]) {
      if (url) {
        try {
          const parsed = new URL(url);

          if (!["http:", "https:"].includes(parsed.protocol)) {
            throw new Error();
          }
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid profile image or resume URL",
          });
        }
      }
    }

    const profile = await profileService.updateProfile(
      userId,
      {
        name: name?.trim(),
        phone,
        university,
        major,
        bio,
        skills,
        resumeUrl,
        profileImage,
      }
    );

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      profile,
    });

  } catch (error) {
    console.error("Update profile error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
// Change Password
const changePassword = async (req, res) => {
  try {
    const userId = req.user.id;

    const {
      currentPassword,
      newPassword,
      confirmPassword,
    } = req.body || {};

    // Check required fields
    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      typeof confirmPassword !== "string" ||
      !currentPassword.trim() ||
      !newPassword.trim() ||
      !confirmPassword.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    // Validate password length
    if (!meetsPasswordRequirements(newPassword)) {
      return res.status(400).json({
        success: false,
        message: PASSWORD_REQUIREMENTS,
      });
    }

    if (
      Buffer.byteLength(newPassword, "utf8") > 72 ||
      Buffer.byteLength(currentPassword, "utf8") > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Password must not exceed 72 bytes",
      });
    }

    // Check password confirmation
    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match",
      });
    }

    // Prevent reusing current password
    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: "New password must be different",
      });
    }

    // Change password
    const result = await profileService.changePassword(
      userId,
      currentPassword,
      newPassword
    );

    if (!result) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect or account unavailable",
      });
    }

    // Clear the session cookie after changing the password
    res.clearCookie("internhub_session", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
    });

    // Prevent caching authentication responses
    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Your password has been changed. Please sign in again.",
    });

  } catch (error) {
    console.error("Change password error:", error.name);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
};