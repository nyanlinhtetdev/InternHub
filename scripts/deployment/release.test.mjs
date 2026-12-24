import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "internhub-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const web = join(cwd, "release/frontend");
  mkdirSync(join(web, "assets"), { recursive: true });
  writeFileSync(join(web, "index.html"), '<script src="/assets/app.js"></script>');
  writeFileSync(join(web, "assets/app.js"), "demo");
  const run = (script, args = [], mock = "") => {
    const setup = "data:text/javascript," + encodeURIComponent(
      'globalThis.fetch = async () => { throw Error("Unexpected network call"); };\n' + mock);
    return spawnSync(process.execPath, ["--import", setup, join(import.meta.dirname, script + ".mjs"), ...args], {
      cwd, encoding: "utf8", env: {
        RELEASE_SHA: "a".repeat(40), GITHUB_RUN_NUMBER: "14", GITHUB_RUN_ID: "23", CI_RUN_ID: "7",
        RENDER_ORIGIN: "https://api.example.test", SITE_ORIGIN: "https://web.example.test",
        VERCEL_ORG_ID: "team_example", VERCEL_PROJECT_ID: "prj_example",
        RENDER_SERVICE_ID: "srv-demo", RENDER_API_KEY: "fake", VERCEL_TOKEN: "fake",
      },
    });
  };
  const json = file => JSON.parse(readFileSync(join(cwd, file), "utf8"));
  return { run, web, json, cwd };
}

function passed(result) {
  assert.equal(result.status, 0, result.stderr);
}

test("publish, validate and package a prebuilt SPA with the production API proxy", t => {
  const { run, json, web } = fixture(t);
  passed(run("publish"));
  assert.equal(json("release/release.json").version, "1.0.14");
  passed(run("publish", ["--verify"]));
  passed(run("deploy-vercel", ["--prepare"]));
  const config = json("web-deploy/.vercel/output/config.json");
  assert.equal(config.routes[0].dest, "https://api.example.test/api/$1");
  assert.equal(config.routes.at(-1).dest, "/index.html");
  writeFileSync(join(web, "assets/app.js"), "changed");
  assert.match(run("publish", ["--verify"]).stderr, /changed after publication/);
  rmSync(join(web, "assets/app.js"));
  assert.match(run("publish").stderr, /Missing compiled/);
});

test("Vercel preflight creates the configured frontend root and keeps prebuilt output at the deployment root", t => {
  const { run, cwd } = fixture(t);
  passed(run("publish"));
  const check = rootDirectory => run("deploy-vercel", ["--check"], `
    globalThis.fetch = async () => Response.json({
      id: "prj_example", accountId: "team_example", rootDirectory: ${JSON.stringify(rootDirectory)}
    });
  `);
  passed(check(null));
  passed(check("frontend"));
  assert.ok(statSync(join(cwd, "web-deploy/frontend")).isDirectory());
  assert.equal(readFileSync(join(cwd, "web-deploy/.vercel/output/static/assets/app.js"), "utf8"), "demo");
  assert.match(check("backend").stderr, /Unexpected Vercel Root Directory/);
});

test("Render deploys only the tested revision and rejects a mismatched or failed deployment", t => {
  const { run } = fixture(t);
  passed(run("publish"));
  const render = `
    globalThis.fetch = async (url, options) => {
      if (url.includes("status=live")) return Response.json([{ deploy: { id: "old" } }]);
      if (options.method === "POST") {
        if (JSON.parse(options.body).commitId !== process.env.RELEASE_SHA) throw Error("wrong SHA");
        return Response.json({ id: "dep-demo" });
      }
      if (!url.endsWith("/dep-demo")) throw Error("wrong deployment");
      return Response.json({ status: "live", commit: { id: process.env.RELEASE_SHA } });
    };
  `;
  passed(run("deploy-render", [], render));
  assert.match(run("deploy-render", [], render.replace("id: process.env.RELEASE_SHA", 'id: "old"')).stderr, /different commit/);
  assert.match(run("deploy-render", [], render.replace('"live"', '"build_failed"')).stderr, /build_failed/);
  assert.match(run("deploy-vercel", ["--check"], 'globalThis.fetch = async () => Response.json({id:"wrong"})').stderr, /Unexpected Vercel/);
});

test("smoke checks require JSON readiness, the correct release, protected profile and working assets", t => {
  const { run } = fixture(t);
  passed(run("publish"));
  const mock = `
    globalThis.fetch = async url => {
      const path = new URL(url).pathname;
      if (path === "/api/health") return Response.json({status:"success"});
      if (path === "/api/ready") return Response.json({status:"ready",commit:process.env.RELEASE_SHA});
      if (path === "/api/profile") return Response.json({}, {status:401});
      if (path === "/assets/app.js") return new Response("demo", {headers:{"content-type":"application/javascript"}});
      return new Response('<script src="/assets/app.js"></script>', {headers:{"content-type":"text/html"}});
    };
  `;
  passed(run("smoke-test", ["--backend"], mock));
  passed(run("smoke-test", [], mock));
});
