const storage = require("./storage.service");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const DEFAULT_UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");
const UUID_PDF_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;

function getUploadsRoot() {
  const configured = process.env.UPLOAD_DIR?.trim();
  return configured ? path.resolve(configured) : DEFAULT_UPLOADS_ROOT;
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


function isSnapshotKey(key) {
  return typeof key === "string" && key.startsWith("applications/") &&
    UUID_PDF_PATTERN.test(key.slice("applications/".length));
}

async function createCvSnapshot(userId, source) {
  if (!source) return null;
  const prefix = "cvs/" + userId + "/";
  if (!source.startsWith(prefix) || !UUID_PDF_PATTERN.test(source.slice(prefix.length))) {
    throw new Error("Invalid profile CV key.");
  }
  const cvStorageKey = "applications/" + randomUUID() + ".pdf";
  try {
    await storage.copyFile(source, cvStorageKey);
  } catch (error) {
    if (storage.isMissing(error)) return null;
    throw error;
  }
  return { cvStorageKey, cvOriginalName: "CV.pdf" };
}

async function readCvSnapshot(key) {
  if (isSnapshotKey(key)) return storage.readFile(key);
  // Older submissions stored UUID filenames relative to the private uploads directory.
  const legacy = resolveSnapshotPath(key);
  if (legacy) return fs.readFile(legacy);
  return null;
}

async function removeCvSnapshot(key) {
  if (!isSnapshotKey(key)) return;
  try {
    await storage.deleteFile(key);
  } catch (error) {
    console.error("Failed to remove CV snapshot:", error.code || error.name);
  }
}

module.exports = {
  resolveSnapshotPath, sanitizeDownloadName, createCvSnapshot, readCvSnapshot, removeCvSnapshot,
};
