require("dotenv").config();

const { randomUUID } = require("node:crypto");

const {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");

const r2 = require("../src/config/r2");

async function testR2() {
  const bucket = process.env.R2_BUCKET_NAME;
  const key = `tests/${randomUUID()}.txt`;
  const content = "Hello from InternHub!";

  let uploaded = false;

  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: content,
        ContentType: "text/plain",
      })
    );

    uploaded = true;
    console.log("Upload successful");

    const response = await r2.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );

    const result = await response.Body.transformToString();

    if (result !== content) {
      throw new Error("Downloaded content does not match");
    }

    console.log("Download successful");
    console.log("File content verified");
  } finally {
    if (uploaded) {
      await r2.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      console.log("Delete successful");
    }
  }
}

testR2()
  .then(() => console.log("R2 connection verified"))
  .catch((error) => {
    console.error("R2 test failed:", error.name, error.message);
    process.exitCode = 1;
  });