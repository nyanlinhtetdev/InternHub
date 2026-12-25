const service = require("../services/employer.service");

async function respond(res, operation) {
  res.set("Cache-Control", "no-store");
  try {
    const profile = await operation();
    if (!profile) {
      return res.status(404).json({ success: false, message: "Company profile not found." });
    }
    return res.json({ success: true, profile });
  } catch (error) {
    if (error instanceof service.ProfileConflict) {
      return res.status(409).json({ success: false, code: error.code, message: error.message });
    }
    console.error("Company profile error", error.name);
    return res.status(500).json({ success: false, message: "Unable to process company profile." });
  }
}

exports.getProfile = (req, res) => respond(res, () => service.getProfile(req.user.id));

exports.previewProfile = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const preview = require("../services/companyProfile.service");
  try {
    const result = await preview.previewCompany(req.user.id, req.query);
    if (!result) return res.status(404).json({ success: false, message: "Company profile unavailable." });
    return res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof preview.CompanyProfileError) return res.status(400).json({ success: false, message: error.message });
    console.error("Company preview failed", error.name);
    return res.status(500).json({ success: false, message: "Unable to load company preview." });
  }
};

const required = ["companyName", "companyAddress", "companyWebsite", "contactName"];
const allowed = new Set([...required, "registrationNumber"]);

exports.updateProfile = (req, res) => {
  const body = req.body;
  const invalid = message => res.status(400).json({ success: false, message });
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.has(key)) ||
      (body.registrationNumber != null && typeof body.registrationNumber !== "string")) {
    return invalid("Invalid company profile fields.");
  }
  if (required.some(key => typeof body[key] !== "string" || !body[key].trim())) {
    return invalid("Company name, address, website and contact name are required.");
  }
  const companyWebsite = body.companyWebsite.trim();
  if (!URL.canParse(companyWebsite) || !["http:", "https:"].includes(new URL(companyWebsite).protocol)) {
    return invalid("Enter a valid HTTP or HTTPS website or social media URL.");
  }
  const company = {
    companyName: body.companyName.trim(),
    companyAddress: body.companyAddress.trim(),
    companyWebsite,
  };
  if (body.registrationNumber !== undefined) {
    company.registrationNumber = body.registrationNumber?.trim() || null;
  }
  return respond(res, () => service.updateProfile(req.user.id, company, body.contactName.trim()));
};

exports.resubmit = (req, res) => respond(res, () => service.resubmit(req.user.id));
