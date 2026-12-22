// Only installed by tests. Never send test records to a configured bucket.
const objects = new Map();
process.env.R2_BUCKET_NAME = "test-bucket";

async function send(command) {
  const { Key, Body, CopySource } = command.input;
  const missing = () => Object.assign(new Error("Missing key"), { name: "NoSuchKey" });
  switch (command.constructor.name) {
    case "PutObjectCommand":
      objects.set(Key, Buffer.from(Body));
      break;
    case "GetObjectCommand": {
      const value = objects.get(Key);
      if (!value) throw missing();
      return { Body: { transformToByteArray: async () => value } };
    }
    case "CopyObjectCommand": {
      const source = objects.get(CopySource.slice("test-bucket/".length));
      if (!source) throw missing();
      objects.set(Key, Buffer.from(source));
      break;
    }
    case "DeleteObjectCommand":
      objects.delete(Key);
      break;
    default:
      throw new Error("Unexpected R2 operation");
  }
}

module.exports = { send, objects };
