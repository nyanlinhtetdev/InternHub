import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { release, required, summary } from "./common.mjs";

const root = "release/frontend/";
const files = readdirSync(root, { recursive: true, withFileTypes: true });
const hash = createHash("sha256");
const entries = [];
for (const file of files) {
  if (file.isDirectory()) continue;
  if (!file.isFile() || file.name.startsWith(".")) throw new Error("Unexpected release entry");
  const path = join(file.parentPath, file.name).replaceAll("\\", "/");
  const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
  entries.push([path, digest]);
}
const html = readFileSync(root + "index.html", "utf8");
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:css|js))"/g)].map(m => m[1]);
if (!assets.some(asset => asset.endsWith(".js")) ||
    assets.some(asset => !entries.some(([path]) => path === root + asset.slice(1)))) {
  throw new Error("Missing compiled frontend assets");
}

const metadata = {
  project: "InternHub",
  version: "1.0." + required("GITHUB_RUN_NUMBER"),
  commit: required("RELEASE_SHA"),
  ciRunId: required("CI_RUN_ID"),
  cdRunId: required("GITHUB_RUN_ID"),
  createdAt: new Date().toISOString(),
  frontendSha256: hash.update(JSON.stringify(entries.sort())).digest("hex"),
  assets,
};
if (!/^[a-f0-9]{40}$/.test(metadata.commit)) throw new Error("Invalid Git SHA");
if (process.argv[2] === "--verify") {
  const saved = release();
  if (!isDeepStrictEqual(saved, { ...metadata, createdAt: saved.createdAt })) {
    throw new Error("Release files or metadata changed after publication");
  }
} else {
  writeFileSync("release/release.json", JSON.stringify(metadata, null, 2) + "\n");
}
summary(`### InternHub ${metadata.version}\n\nCommit ${metadata.commit} · CI run ${metadata.ciRunId}\n\nFrontend SHA-256: ${metadata.frontendSha256}`);
