const { randomUUID } = require("node:crypto");
const prisma = require("../config/prisma");
const storage = require("./storage.service");

async function currentKey(userId) {
  const profile = await prisma.studentProfile.findUnique({
    where: { userId }, select: { cvStorageKey: true },
  });
  return profile?.cvStorageKey ?? null;
}

// Serialize replacements for the same account. Never hold a database lock during R2 I/O.
async function replace(userId, buffer) {
  const key = buffer ? `cvs/${userId}/${randomUUID()}.pdf` : null;
  if (key) await storage.uploadPdf(key, buffer);
  let previous;
  try {
    previous = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const profile = await tx.studentProfile.findUnique({
        where: { userId }, select: { cvStorageKey: true },
      });
      if (!key && !profile?.cvStorageKey) return null;
      await tx.studentProfile.upsert({
        where: { userId }, create: { userId, cvStorageKey: key }, update: { cvStorageKey: key },
      });
      return profile?.cvStorageKey;
    });
  } catch (error) {
    if (key) await cleanup(key);
    throw error;
  }
  if (previous) await cleanup(previous);
  return Boolean(key || previous);
}

async function cleanup(key) {
  try {
    await storage.deleteFile(key);
  } catch (error) {
    console.error("Profile CV cleanup failed", error.name);
  }
}

module.exports = { currentKey, replace };
