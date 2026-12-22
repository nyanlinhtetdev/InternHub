require("dotenv").config();
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PDFDocument } = require("pdf-lib");
const storage = require("../src/services/storage.service");

async function pdf(label) {
  const document = await PDFDocument.create();
  document.addPage().drawText(label);
  return Buffer.from(await document.save());
}

async function testR2() {
  const prefix = "tests/" + randomUUID();
  const profile = prefix + "/profile.pdf";
  const snapshot = prefix + "/snapshot.pdf";
  const first = await pdf("InternHub sample 1");
  try {
    await storage.uploadPdf(profile, first);
    await storage.copyFile(profile, snapshot);
    await storage.uploadPdf(profile, await pdf("InternHub sample 2"));
    assert.notDeepEqual(await storage.readFile(profile), first);
    await storage.deleteFile(profile);
    assert.deepEqual(await storage.readFile(snapshot), first);
    console.log("Submitted PDF survived replacement and deletion.");
  } finally {
    await Promise.all([profile, snapshot].map(storage.deleteFile));
  }
}

testR2().then(() => console.log("R2 verified. Temporary files removed."))
  .catch(error => {
    console.error("R2 test failed", error.name, error.code);
    process.exitCode = 1;
  });
