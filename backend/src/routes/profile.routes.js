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

const cv = require("../services/profileCv.service");
const storage = require("../services/storage.service");
// CV file validation
const { PDFDocument } = require("pdf-lib");

const parsePDF = express.raw({
  type: "application/pdf",
  limit: "5mb",
  inflate: false,
});

// Validate file type and size
function readCV(req, res, next) {
  if (!req.is("application/pdf")) {
    return res.status(415).json({
      success: false,
      message: "Please upload a PDF file.",
    });
  }

  parsePDF(req, res, (error) => {
    if (!error) return next();

    if (error.status === 413) {
      return res.status(413).json({
        success: false,
        message: "Your CV must be 5 MB or smaller.",
      });
    }

    return res.status(error.status === 415 ? 415 : 400).json({
      success: false,
      message: "Unable to read this file. Please choose another PDF.",
    });
  });
}

// Validate PDF structure
async function validateCV(req, res, next) {
  const file = req.body;

  if (!Buffer.isBuffer(file) || file.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Please choose a non-empty PDF file.",
    });
  }

  try {
    const header = file.subarray(0, 5).toString();
    const ending = file.subarray(-1024).toString("latin1");

    if (
      header !== "%PDF-" ||
      !/%%EOF\s*$/.test(ending)
    ) {
      throw new Error("Invalid PDF structure");
    }

    const pdf = await PDFDocument.load(file, {
      throwOnInvalidObject: true,
      updateMetadata: false,
    });

    if (pdf.getPages().length === 0) {
      throw new Error("Empty document");
    }

  } catch {
    return res.status(400).json({
      success: false,
      message:
        "Please upload a valid PDF that is not password-protected.",
    });
  }

  return next();
}

const userOnly = [protect, authorizeRoles("USER")];

function cvHandler(handle) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    try {
      await handle(req, res);
    } catch (error) {
      if (storage.isMissing(error)) return unavailable(res);
      console.error("Profile CV error", error.name, error.code);
      res.status(503).json({ success: false, message: "Unable to access your CV. Please try again." });
    }
  };
}

function unavailable(res) {
  return res.status(404).json({ success: false, message: "No uploaded CV found" });
}

router.get("/cv/status", ...userOnly, cvHandler(async (req, res) => {
  res.json({ success: true, uploaded: Boolean(await cv.currentKey(req.user.id)) });
}));

router.put("/cv", ...userOnly, readCV, validateCV, cvHandler(async (req, res) => {
  await cv.replace(req.user.id, req.body);
  res.json({ success: true, uploaded: true });
}));

router.get("/cv", ...userOnly, cvHandler(async (req, res) => {
  const key = await cv.currentKey(req.user.id);
  if (!key) return unavailable(res);
  const pdf = await storage.readFile(key);
  res.attachment("CV.pdf").send(pdf);
}));

router.delete("/cv", ...userOnly, cvHandler(async (req, res) => {
  if (!await cv.replace(req.user.id, null)) return unavailable(res);
  res.json({ success: true, message: "CV deleted successfully" });
}));

module.exports = router;
