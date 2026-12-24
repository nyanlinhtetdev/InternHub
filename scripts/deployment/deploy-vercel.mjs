import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { api, origin, release, required, summary } from "./common.mjs";

const { commit } = release();
const render = origin("RENDER_ORIGIN");
const site = origin("SITE_ORIGIN");
const org = required("VERCEL_ORG_ID");
const project = required("VERCEL_PROJECT_ID");
if (!/^prj_[\w-]+$/.test(project) || !/^[\w-]+$/.test(org)) throw new Error("Invalid Vercel IDs");
if (site === render) throw new Error("Frontend and backend must use distinct origins");
const dir = resolve("web-deploy");
const output = dir + "/.vercel/output";
mkdirSync(output, { recursive: true });
cpSync("release/frontend", output + "/static", { recursive: true });
writeFileSync(output + "/config.json", JSON.stringify({
  version: 3,
  routes: [
    { src: "^/api/(.*)$", dest: render + "/api/$1" },
    { handle: "filesystem" },
    { src: "^/.*$", dest: "/index.html" },
  ],
}));

if (process.argv[2] === "--prepare") process.exit(0);
const token = required("VERCEL_TOKEN");
const info = await api("https://api.vercel.com/v9/projects/" + encodeURIComponent(project) +
  "?teamId=" + encodeURIComponent(org), token);
if (info.id !== project || info.accountId !== org) throw new Error("Unexpected Vercel project");
// Vercel validates the project root even when --prebuilt reads .vercel/output from cwd.
const root = (info.rootDirectory ?? "").replace(/^\.\//, "").replace(/\/$/, "");
if (root === "frontend") {
  mkdirSync(resolve(dir, "frontend"), { recursive: true });
} else if (root && root !== ".") {
  throw new Error("Unexpected Vercel Root Directory. Expected frontend or the repository root.");
}
const previous = info.targets?.production;
if (previous?.id) summary("Previous Vercel deployment: " + previous.id);
if (process.argv[2] === "--check") process.exit(0);

// Only send this deployment's static output to the existing Vercel project.
let url;
try {
  url = execFileSync("vercel", [
    "deploy", "--prebuilt", "--prod", "--yes", "--token", token, "--meta", "releaseCommit=" + commit,
  ], {
    cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, CI: "true",
      VERCEL_ORG_ID: org, VERCEL_PROJECT_ID: project },
  }).trim();
} catch {
  // The CLI command includes the deployment token. Never print its arguments.
  throw new Error("Vercel deployment failed. Check the CLI output.");
}
summary("Vercel deployment: " + url + "\n\nProduction site: " + site);
