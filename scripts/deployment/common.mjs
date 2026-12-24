import { appendFileSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("Missing deployment setting: " + name);
  return value;
}

export function origin(name) {
  const value = required(name);
  const url = new URL(value);
  if (url.protocol !== "https:" || value.replace(/\/$/, "") !== url.origin) {
    throw new Error(name + " must be an HTTPS origin without paths or credentials");
  }
  return url.origin;
}

export function summary(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + "\n\n");
}

export function release() {
  const data = JSON.parse(readFileSync("release/release.json", "utf8"));
  if (!/^[a-f0-9]{40}$/.test(data.commit) || data.commit !== required("RELEASE_SHA") ||
      data.ciRunId !== required("CI_RUN_ID") || data.cdRunId !== required("GITHUB_RUN_ID")) {
    throw new Error("Release does not match this workflow run");
  }
  return data;
}

export async function retry(check, attempts = 8, delayMs = 5000) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleep(delayMs);
    }
  }
}

export async function api(url, token, body) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(new URL(url).hostname + " returned HTTP " + response.status);
  return response.json();
}
