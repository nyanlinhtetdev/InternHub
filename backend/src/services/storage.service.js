const {
  PutObjectCommand, GetObjectCommand, DeleteObjectCommand, CopyObjectCommand,
} = require("@aws-sdk/client-s3");
const r2 = require("../config/r2");

function object(Key) {
  const Bucket = process.env.R2_BUCKET_NAME;
  if (!Bucket) throw new Error("Missing R2_BUCKET_NAME");
  return { Bucket, Key };
}

async function uploadPdf(key, buffer) {
  await r2.send(new PutObjectCommand({
    ...object(key), Body: buffer, ContentType: "application/pdf",
    CacheControl: "private, no-store",
  }));
}

async function copyFile(source, destination) {
  const target = object(destination);
  const path = source.split("/").map(encodeURIComponent).join("/");
  await r2.send(new CopyObjectCommand({
    ...target, CopySource: target.Bucket + "/" + path,
  }));
}

async function readFile(key) {
  const result = await r2.send(new GetObjectCommand(object(key)));
  return Buffer.from(await result.Body.transformToByteArray());
}

async function deleteFile(key) {
  await r2.send(new DeleteObjectCommand(object(key)));
}

function isMissing(error) {
  return error.name === "NoSuchKey" || error.code === "ENOENT";
}

module.exports = { uploadPdf, copyFile, readFile, deleteFile, isMissing };
