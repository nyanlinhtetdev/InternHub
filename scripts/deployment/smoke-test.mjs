import { origin, release, retry, summary } from "./common.mjs";

const { commit, assets } = release();

async function request(url, status, type) {
  const response = await fetch(url, {
    redirect: "error", headers: { "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== status || !type.test(response.headers.get("content-type") || "")) {
    throw new Error("Unexpected response from " + url + " (HTTP " + response.status + ")");
  }
  return response;
}

async function checkApi(base) {
  const health = await (await request(base + "/api/health", 200, /application\/json/)).json();
  const ready = await (await request(base + "/api/ready", 200, /application\/json/)).json();
  if (health.status !== "success" || ready.status !== "ready" || ready.commit !== commit) {
    throw new Error("API or database not ready for the tested commit at " + base);
  }
  await request(base + "/api/profile", 401, /application\/json/);
}

if (process.argv[2] === "--backend") {
  await retry(() => checkApi(origin("RENDER_ORIGIN")));
  summary("Backend health, database, revision and authentication checks passed.");
} else {
  const site = origin("SITE_ORIGIN");
  await retry(async () => {
    for (const path of ["/", "/login"]) {
      const html = await (await request(site + path, 200, /text\/html/)).text();
      if (!assets.every(asset => html.includes('"' + asset + '"'))) {
        throw new Error("Expected release assets missing from " + path);
      }
    }
    for (const asset of assets) {
      await request(site + asset, 200, asset.endsWith(".js") ? /javascript/ : /text\/css/);
    }
    await checkApi(site);
  });
  summary("Production smoke tests passed for " + commit + " at " + site);
}
