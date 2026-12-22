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

const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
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

const { getProfileCvDir, getProfileCvPath } = require("../services/cvSnapshot.service");
const cvPath = req => getProfileCvPath(req.user.id);
const userOnly = [protect, authorizeRoles("USER")];
router.get("/cv/status", ...userOnly, async (req,res) => {
  try { await fs.access(cvPath(req)); res.json({success:true, uploaded:true}); }
  catch (e) { if(e.code === "ENOENT") return res.json({success:true,uploaded:false}); res.status(500).json({success:false,message:"Unable to check CV"}); }
});
router.put("/cv", ...userOnly, readCV, validateCV, async (req,res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length < 8 || req.body.subarray(0,5).toString() !== "%PDF-")
    return res.status(400).json({success:false,message:"Choose a valid PDF file"});
  const cvDir = getProfileCvDir();
  const temp = path.join(cvDir, randomUUID()+".tmp");
  try {
    await fs.mkdir(cvDir,{recursive:true});
    await fs.writeFile(temp,req.body,{flag:"wx"});
    await fs.rename(temp,cvPath(req));
    res.json({success:true,uploaded:true});
  } catch(e) {
    await fs.unlink(temp).catch(()=>{});
    res.status(500).json({success:false,message:"Unable to save CV"});
  }
});
router.get("/cv", ...userOnly, async (req,res) => {
  res.set("Cache-Control","no-store");
  res.set("X-Content-Type-Options","nosniff");
  res.download(cvPath(req),"CV.pdf",err=>{if(err&&!res.headersSent)res.status(err.code==="ENOENT"?404:500).json({success:false,message:"CV unavailable"});});
});


// Delete own CV
router.delete("/cv", ...userOnly, async (req, res) => {
  try {
    await fs.unlink(cvPath(req));

    return res.status(200).json({
      success: true,
      message: "CV deleted successfully",
    });

  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({
        success: false,
        message: "No uploaded CV found",
      });
    }

    console.error("Delete CV error:", error.code);

    return res.status(500).json({
      success: false,
      message: "Unable to delete CV",
    });
  }
});

module.exports = router;
