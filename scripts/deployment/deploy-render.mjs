import { setTimeout as sleep } from "node:timers/promises";
import { api, release, required, retry, summary } from "./common.mjs";

const { commit } = release();
const service = required("RENDER_SERVICE_ID");
if (!/^srv-[\w-]+$/.test(service)) throw new Error("Invalid Render service ID");
const token = required("RENDER_API_KEY");
const url = "https://api.render.com/v1/services/" + service + "/deploys";
const previous = await api(url + "?status=live&limit=1", token);
summary("Previous Render deployment: " + (previous[0]?.deploy?.id ?? "none"));

const deployment = await api(url, token, { commitId: commit });
if (!deployment.id) throw new Error("Render did not return a deployment ID");
summary("Requested Render deployment: " + deployment.id);
const deadline = Date.now() + 15 * 60_000;
while (true) {
  const result = await retry(() => api(url + "/" + deployment.id, token), 3);
  console.log("Render:", result.status);
  if (result.status === "live") {
    if (result.commit?.id !== commit) throw new Error("Render deployed a different commit");
    summary("Render live at " + commit);
    break;
  }
  if (!["created", "queued", "build_in_progress", "pre_deploy_in_progress", "update_in_progress"].includes(result.status)) {
    throw new Error("Render deployment stopped: " + result.status);
  }
  if (Date.now() >= deadline) throw new Error("Render deployment timed out");
  await sleep(10_000);
}
