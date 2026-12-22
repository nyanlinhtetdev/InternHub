const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const { PDFDocument } = require("pdf-lib");
const { once } = require("node:events");

const root = fs.mkdtempSync(
  path.join(__dirname, "..", "node_modules", "cv-test-")
);
const originalUploads = process.env.UPLOAD_DIR;

let server;
let base;

before(async () => {
  process.env.UPLOAD_DIR = path.join(root, "isolated-uploads");
  const files = [
    "config/cookie",
    "config/password",
    "routes/profile.routes",
    "controllers/profile.controller",
    "services/profile.service",
    "services/cvSnapshot.service",
    "middleware/role.middleware"
  ];

  for (const file of files) {
    const dest = path.join(root, "src", file + ".js");

    fs.mkdirSync(path.dirname(dest), {
      recursive: true
    });

    fs.copyFileSync(
      path.join(__dirname, "../src", file + ".js"),
      dest
    );
  }

  fs.writeFileSync(
    path.join(root, "src/config/prisma.js"),
    `
    exports.user = {
      findUnique: async ({where}) => ({
        id: where.id,
        name: "Demo"
      }),
      update: async ({where,data}) => ({
        id: where.id,
        name: data.name,
        studentProfile: data.studentProfile.upsert.update
      })
    };
    `
  );

  fs.writeFileSync(
    path.join(root, "src/middleware/auth.middleware.js"),
    `
    exports.protect = (req,res,next) => {
      const [role,id] = req.get("X-Test-User").split("-");
      req.user = {role,id:Number(id)};
      next();
    };
    `
  );

  const app = express();

  app.use(express.json());

  app.use(
    "/profile",
    require(path.join(root, "src/routes/profile.routes.js"))
  );

  server = app.listen(0, "127.0.0.1");

  await once(server, "listening");

  base = "http://127.0.0.1:" +
    server.address().port + "/profile";
});

after(async () => {
  if (originalUploads === undefined) delete process.env.UPLOAD_DIR;
  else process.env.UPLOAD_DIR = originalUploads;
  if (server?.listening) {
    await new Promise(resolve => server.close(resolve));
  }

  fs.rmSync(root, {
    recursive: true,
    force: true
  });
});

async function call(
  user,
  method,
  url,
  status,
  body,
  type = "application/pdf"
) {
  const headers = {
    "X-Test-User": user
  };

  if (body !== undefined) {
    headers["Content-Type"] = type;
  }

  const response = await fetch(base + url, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(10000)
  });

  const bytes = Buffer.from(
    await response.arrayBuffer()
  );

  assert.equal(
    response.status,
    status,
    method + " " + url + " returned " + response.status
  );

  return response.headers
    .get("content-type")
    ?.includes("application/json")
      ? JSON.parse(bytes.toString())
      : bytes;
}

const A = "USER-11";
const B = "USER-22";

const edit = (data, status) =>
  call(
    A,
    "PUT",
    "",
    status,
    JSON.stringify(data),
    "application/json"
  );

const upload = (data, status) =>
  call(A, "PUT", "/cv", status, data);

async function pdf(text) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}

test("Profile uploads use the configured application snapshot source", async () => {
  const { getProfileCvPath } = require(path.join(root, "src/services/cvSnapshot.service.js"));
  const file = await pdf("Isolated profile");
  await call("USER-33", "PUT", "/cv", 200, file);
  assert.deepEqual(fs.readFileSync(getProfileCvPath(33)), file);
  await call("USER-33", "DELETE", "/cv", 200);
  assert.equal(fs.existsSync(getProfileCvPath(33)), false);
});

test("Read own profile", async () => {
  const result = await call(A, "GET", "", 200);

  assert.equal(result.profile.id, 11);
});

test("Edit own profile", async () => {
  const { profile } = await edit({
    name: " Demo ",
    skills: ["React"]
  }, 200);

  assert.equal(profile.id, 11);
  assert.equal(profile.name, "Demo");

  assert.deepEqual(
    profile.studentProfile.skills,
    ["React"]
  );
});

for (const role of ["ADMIN", "EMPLOYER"]) {
  test(
    role + " cannot access personal profile or CV",
    async () => {
      for (const url of ["", "/cv", "/cv/status"]) {
        await call(role + "-33", "GET", url, 403);
      }
    }
  );
}

test("Reject blank name", () =>
  edit({ name: "  " }, 400)
);

test("Reject invalid skills", () =>
  edit({ skills: [123] }, 400)
);

test("Reject invalid PDF structure", () =>
  upload(
    Buffer.from("%PDF-1.7\ninvalid\n%%EOF"),
    400
  )
);

test("Reject wrong file type", () =>
  call(A, "PUT", "/cv", 415, "hello", "text/plain")
);

test("Reject files above 5 MB", () =>
  upload(Buffer.alloc(5242881), 413)
);

test("Private CV lifecycle", async () => {
  const first = await pdf("First CV");
  const second = await pdf("Second CV");

  await upload(first, 200);

  assert.equal(
    (await call(A, "GET", "/cv/status", 200)).uploaded,
    true
  );

  assert.equal(
    (await call(B, "GET", "/cv/status", 200)).uploaded,
    false
  );

  await call(B, "GET", "/cv", 404);

  await call(B, "DELETE", "/cv", 404);

  await upload(Buffer.from("invalid"), 400);

  assert.deepEqual(
    await call(A, "GET", "/cv", 200),
    first
  );

  await upload(second, 200);

  assert.deepEqual(
    await call(A, "GET", "/cv", 200),
    second
  );

  await call(A, "DELETE", "/cv", 200);

  await call(A, "GET", "/cv", 404);

  assert.equal(
    (await call(A, "GET", "/cv/status", 200)).uploaded,
    false
  );
});
