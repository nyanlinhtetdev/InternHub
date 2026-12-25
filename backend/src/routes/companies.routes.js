const router = require("express").Router();
const service = require("../services/companyProfile.service");
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");

router.use(protect, authorizeRoles("USER"));
router.get("/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const result = await service.publicCompany(req.params.id, req.query);
    if (!result) return res.status(404).json({ success: false, message: "Company profile unavailable." });
    return res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof service.CompanyProfileError) return res.status(400).json({ success: false, message: error.message });
    console.error("Company profile lookup failed", error.name);
    return res.status(500).json({ success: false, message: "Unable to load company profile." });
  }
});

module.exports = router;
