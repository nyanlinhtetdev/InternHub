const WORK_TYPES = ["REMOTE", "ONSITE"];
const PRIVATE_DRAFT_ACCESS_BLOCKED = "PRIVATE_DRAFT_ACCESS_BLOCKED";

function positiveInt(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function validateReason(value) {
  if (value == null) return { ok: true, reason: null };
  if (typeof value !== "string") {
    return { ok: false, code: "VALIDATION_ERROR", message: "Reason must be a string" };
  }
  const reason = value.trim();
  if (reason.length > 1000) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Reason must be 1000 characters or less" };
  }
  return { ok: true, reason: reason || null };
}

function validateRequiredReason(value) {
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Reason is required" };
  }
  if (typeof value !== "string") {
    return { ok: false, code: "VALIDATION_ERROR", message: "Reason must be a string" };
  }
  const reason = value.trim();
  if (reason.length > 1000) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Reason must be 1000 characters or less" };
  }
  return { ok: true, reason };
}

// Bind every decision to the version displayed to the reviewer.
function validateModerationRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => key !== "version" && key !== "reason")) {
    return { ok: false, code: "VALIDATION_ERROR" };
  }
  if (!Object.hasOwn(body, "version") || !positiveInt(body.version)) {
    return { ok: false, code: "INVALID_VERSION" };
  }
  const result = validateReason(body.reason);
  return result.ok ? { ...result, version: body.version } : result;
}

function blocked(code) {
  return { eligible: false, code };
}

// Structured fee fields are never accepted. Also flag explicit demands in
// free text for manual correction; third-party terms still need human review.
function requestsFee(row) {
  const text = [row.title, row.companyName, row.description, row.requirements, row.location,
    row.applicationLinkOrContact].join(" ").normalize("NFKC").replace(/\s+/g, " ")
    .replace(/\bno (?:(?:application|recruitment|registration|processing|placement|training|interview) )?(?:fees?|payment|deposit)\b/gi, "");
  return /\b(?:application|recruitment|registration|processing|placement|training|interview)[ -]fees?\b|\bpay(?:ment)? (?:\S+ ){0,3}to apply\b|\b(?:deposit|payment|fees?) (?:is )?required\b|\bfees?\s*[:=]\s*\S/i.test(text);
}

// Pure snapshot checks only. These results never grant permission to write.
function evaluateReviewedTransition(row, action, reviewedVersion, now = new Date()) {
  if (!row) return blocked("NOT_FOUND");
  if (row.status === "DRAFT") return blocked(PRIVATE_DRAFT_ACCESS_BLOCKED);
  if (!["APPROVE", "REJECT", "CLOSE", "REMOVE"].includes(action)) return blocked("INVALID_ACTION");
  const requiredStatus = action === "CLOSE" ? "APPROVED" : action === "REMOVE" ? null : "PENDING";
  if (requiredStatus && row.status !== requiredStatus) return blocked("INVALID_TRANSITION");
  if (action === "REMOVE" && !["PENDING", "APPROVED", "REJECTED", "CLOSED"].includes(row.status)) return blocked("INVALID_TRANSITION");
  if (!positiveInt(reviewedVersion)) return blocked("INVALID_VERSION");
  if (reviewedVersion !== row.version) return blocked("VERSION_CONFLICT");
  if (action !== "APPROVE") return { eligible: true, code: null };

  const profile = row.employer;
  // Internship.employerId references the profile, not the account userId.
  if (!positiveInt(row.employerId) || profile?.id !== row.employerId ||
      row.sourceUrl != null || row.curatedById != null || row.applicationLinkOrContact != null) {
    return blocked("PUBLICATION_BLOCKED");
  }
  if (profile.verificationStatus !== "APPROVED") return blocked("EMPLOYER_NOT_APPROVED");
  if (profile.user?.role !== "EMPLOYER") return blocked("PUBLICATION_BLOCKED");
  if (profile.user.isActive !== true) return blocked("EMPLOYER_INACTIVE");

  const text = [row.title, row.companyName, row.location, row.description, row.requirements];
  if (text.some(value => typeof value !== "string" || !value.trim()) || !WORK_TYPES.includes(row.workType)) {
    return blocked("INCOMPLETE_LISTING");
  }
  if (row.noExperienceRequired !== true || requestsFee(row)) return blocked("POSTING_POLICY_VIOLATION");
  // Prisma returns Date instances. Reject malformed data rather than coercing it.
  if (!(row.deadline instanceof Date) || !Number.isFinite(row.deadline.getTime())) {
    return blocked("INCOMPLETE_LISTING");
  }
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return blocked("PUBLICATION_BLOCKED");
  if (row.deadline <= now) return blocked("EXPIRED");
  return { eligible: true, code: null };
}

function evaluateEmployerApproval(row, reviewedVersion, now) {
  return evaluateReviewedTransition(row, "APPROVE", reviewedVersion, now);
}

module.exports = {
  WORK_TYPES,
  PRIVATE_DRAFT_ACCESS_BLOCKED,
  validateReason,
  validateRequiredReason,
  validateModerationRequest,
  requestsFee,
  evaluateReviewedTransition,
  evaluateEmployerApproval,
};
