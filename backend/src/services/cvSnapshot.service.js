const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const DEFAULT_UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");
const UUID_PDF_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;

function getUploadsRoot() {
  const configured = process.env.UPLOAD_DIR?.trim();
  return configured ? path.resolve(configured) : DEFAULT_UPLOADS_ROOT;
}

function getProfileCvDir() {
  return path.join(getUploadsRoot(), "cv");
}

function getProfileCvPath(userId) {
  if (!Number.isInteger(userId) || userId < 1) {
    throw new Error("Invalid user ID for profile CV path.");
  }
  const dir = path.resolve(getProfileCvDir());
  const filePath = path.resolve(dir, `${userId}.pdf`);
  if (!filePath.startsWith(dir + path.sep)) {
    throw new Error("Invalid profile CV path.");
  }
  return filePath;
}

function getApplicationsCvDir() {
  return path.join(getUploadsRoot(), "applications");
}

function resolveSnapshotPath(storageKey) {
  if (typeof storageKey !== "string" || !storageKey) {
    return null;
  }
  const base = path.basename(storageKey);
  if (base !== storageKey || !UUID_PDF_PATTERN.test(base)) {
    return null;
  }
  const dir = path.resolve(getApplicationsCvDir());
  const filePath = path.resolve(dir, base);
  if (!filePath.startsWith(dir + path.sep)) {
    return null;
  }
  return filePath;
}

function sanitizeDownloadName(name) {
  if (typeof name !== "string") return "CV.pdf";
  const cleaned = path.basename(name).replace(/[\r\n"\\/:*?<>|\x00-\x1f]/g, "_").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return "CV.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

/**
 * Reads the applicant's current profile CV once into memory, writes it to a
 * temp file inside uploads/applications/, and atomically renames it to <uuid>.pdf.
 * Returns null if the applicant has no uploaded profile CV (ENOENT).
 */
async function createCvSnapshot(userId) {
  const sourcePath = getProfileCvPath(userId);
  let buffer;
  try {
    buffer = await fs.readFile(sourcePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      return null;
    }
    throw error;
  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 5 ||
    buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    const error = new Error("Your uploaded CV is not a valid PDF. Please upload a valid PDF before applying.");
    error.code = "INVALID_CV_PDF";
    throw error;
  }

  const dir = path.resolve(getApplicationsCvDir());
  const storageKey = `${randomUUID()}.pdf`;
  const tempPath = path.join(dir, `${randomUUID()}.tmp`);
  const finalPath = resolveSnapshotPath(storageKey);

  if (!finalPath) {
    throw new Error("Unable to generate snapshot storage path.");
  }

  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(tempPath, buffer, { flag: "wx" });
    await fs.rename(tempPath, finalPath);
  } catch (error) {
    await fs.unlink(tempPath).catch(() => {});
    throw error;
  }

  return {
    cvStorageKey: storageKey,
    cvOriginalName: "CV.pdf",
  };
}

async function removeCvSnapshot(storageKey) {
  const filePath = resolveSnapshotPath(storageKey);
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Failed to remove CV snapshot:", error.code || error.name);
    }
  }
}

module.exports = {
  getUploadsRoot,
  getProfileCvDir,
  getProfileCvPath,
  getApplicationsCvDir,
  resolveSnapshotPath,
  sanitizeDownloadName,
  createCvSnapshot,
  removeCvSnapshot,
};
