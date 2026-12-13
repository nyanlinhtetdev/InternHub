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
const cvDir = path.resolve(__dirname, "../../uploads/cv");
const cvPath = req => path.join(cvDir, String(req.user.id) + ".pdf");
const userOnly = [protect, authorizeRoles("USER")];
router.get("/cv/status", ...userOnly, async (req,res) => {
  try { await fs.access(cvPath(req)); res.json({success:true, uploaded:true}); }
  catch (e) { if(e.code === "ENOENT") return res.json({success:true,uploaded:false}); res.status(500).json({success:false,message:"Unable to check CV"}); }
});
router.put("/cv", ...userOnly, express.raw({type:"application/pdf",limit:"5mb"}), async (req,res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length < 8 || req.body.subarray(0,5).toString() !== "%PDF-")
    return res.status(400).json({success:false,message:"Choose a valid PDF file"});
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

module.exports = router;
