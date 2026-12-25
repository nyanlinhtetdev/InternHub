const base = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api")
).replace(/\/$/, "");

export type Session = {
  token: string;
  user: {
    id?: number;
    name: string;
    email: string;
    role: "USER" | "EMPLOYER" | "ADMIN";
    employerProfile?: { companyName: string; verificationStatus: string } | null;
  };
};

export class ApiError extends Error {
  status: number;
  code?: string;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// Read identifiers only to avoid replaying a request under another session.
// Authentication and JWT verification remain on the server.
function identity(token: string): string {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(part));
    if (Number.isInteger(data.userId) && typeof data.sessionId === "string" && data.sessionId)
      return JSON.stringify([data.userId, data.sessionId]);
  } catch {
    // Reject malformed or pre-session access tokens.
  }
  throw new ApiError(401, "Please sign in again.");
}

type Active = { key: string; session: Session; pending?: Promise<Session> };
let active: Active | null = null;
let revision = 0;
let startup: Promise<Session | null> | undefined;
let listener: ((session: Session | null) => void) | undefined;

export function onSessionChange(fn: (session: Session | null) => void) {
  listener = fn;
  return () => { if (listener === fn) listener = undefined; };
}

// Test-only isolation hook: clears in-memory session cache between tests.
export function resetAccountStateForTests() {
  active = null;
  revision++;
  startup = undefined;
  listener = undefined;
}

function clear(current: Active) {
  if (current !== active) return;
  active = null;
  revision++;
  startup = undefined;
  listener?.(null);
}

function remember(value: Session) {
  if (!value?.token || !value.user) throw new ApiError(502, "Unable to load your account.");
  const session = { token: value.token, user: value.user };
  active = { key: identity(session.token), session };
  revision++;
  return session;
}

async function send(path: string, method: string, body?: string | File, token?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] =
    typeof body === "string" ? "application/json" : "application/pdf";
  if (token) headers.Authorization = "Bearer " + token;
  return fetch(base + path, {
    method, headers, body, cache: "no-store",
    credentials: path.startsWith("/auth/") || path === "/profile/password"
      ? "include" : "same-origin",
  }).catch(() => {
    throw new Error("Unable to connect to InternHub. Please try again.");
  });
}

async function read<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success)
    throw new ApiError(res.status, data?.message ||
      (res.status === 413 ? "CV must be 5 MB or smaller." : "Unable to complete your request."),
      data?.fields, typeof data?.code === "string" ? data.code : undefined);
  return data as T;
}

async function rotateCookie() {
  // Without Web Locks, allow a concurrent response to install the new cookie.
  for (const delay of [100, 300, 900]) {
    const response = await send("/auth/restore", "POST");
    if (response.status !== 409) return read<Session>(response);
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  return read<Session>(await send("/auth/restore", "POST"));
}

function loadCookie() {
  return navigator.locks
    ? navigator.locks.request("internhub-session-restore", rotateCookie)
    : rotateCookie();
}

export function restoreSession(): Promise<Session | null> {
  if (startup) return startup;
  const atStart = revision;
  const task = loadCookie().then(value =>
    revision === atStart ? remember(value) : active?.session ?? null
  ).catch(error => {
    if (revision !== atStart) return active?.session ?? null;
    if (error instanceof ApiError && error.status === 401) {
      if (active) clear(active);
      return null;
    }
    throw error;
  }).finally(() => { if (startup === task) startup = undefined; });
  startup = task;
  return task;
}

function renew(current: Active) {
  if (!current.pending) {
    current.pending = loadCookie().then(value => {
      if (active !== current || identity(value.token) !== current.key)
        throw new ApiError(401, "Your session has changed. Please sign in again.");
      current.session = { token: value.token, user: value.user };
      listener?.(current.session);
      return current.session;
    }).catch(error => {
      if (error instanceof ApiError && error.status === 401) clear(current);
      throw error;
    }).finally(() => { current.pending = undefined; });
  }
  return current.pending;
}

async function authorized(path: string, method: string, token: string, body?: string | File) {
  const current = active;
  if (!current || identity(token) !== current.key)
    throw new ApiError(401, "Please sign in again.");
  const sent = current.session.token;
  let res = await send(path, method, body, sent);
  if (res.status === 401) {
    const info = await res.clone().json().catch(() => null);
    if (info?.code === "ACCESS_TOKEN_EXPIRED" && active === current) {
      // Another request may already have renewed this token.
      if (sent === current.session.token) await renew(current);
      if (active !== current) throw new ApiError(401, "Please sign in again.");
      res = await send(path, method, body, current.session.token);
    }
  }
  if (active !== current) throw new ApiError(401, "Your session has changed.");
  if (res.status === 401) clear(current);
  return res;
}

export async function request<T>(path: string, method = "GET", body?: object, token?: string): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const current = active;
  const res = token
    ? await authorized(path, method, token, payload)
    : await send(path, method, payload);
  const value = await read<T>(res);
  if (path === "/auth/login" && method === "POST") remember(value as Session);
  if (current && token && method === "PATCH" && path === "/profile/password") clear(current);
  return value;
}

export async function uploadCV(file: File, token: string) {
  await read(await authorized("/profile/cv", "PUT", token, file));
}

export async function downloadCV(token: string) {
  const res = await authorized("/profile/cv", "GET", token);
  if (!res.ok) throw new ApiError(res.status, "Unable to download CV.");
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "CV.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readAuthorizedPdf(path: string, token: string) {
  const res = await authorized(path, "GET", token);
  if (!res.ok || res.headers.get("Content-Type")?.split(";")[0] !== "application/pdf") {
    throw new ApiError(res.status, "Unable to preview this CV.");
  }
  return res.blob();
}

export async function downloadAuthorizedFile(
  path: string,
  fallbackFilename: string,
  token: string
) {
  const res = await authorized(path, "GET", token);
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.message || "Unable to download file.");
  }
  const header = res.headers.get("Content-Disposition") || "";
  const match = /filename="?([^";]+)"?/i.exec(header);
  const filename = match?.[1]?.trim() || fallbackFilename;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function deleteCV(token: string) {
  return request<{ success: boolean; message: string }>("/profile/cv", "DELETE", undefined, token);
}

export async function logoutUser(token: string): Promise<void> {
  const current = active;
  if (!current || identity(token) !== current.key) return;
  try {
    await request("/auth/logout", "POST", undefined, token);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401 && active !== current)) throw error;
  }
  clear(current);
}
