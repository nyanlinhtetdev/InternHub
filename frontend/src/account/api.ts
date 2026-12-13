const base = (
  (import.meta as ImportMeta & { env?: { VITE_API_URL?: string } }).env
    ?.VITE_API_URL || "http://localhost:5000/api"
).replace(/\/$/, "");
export type Session = {
  token: string;
  user: {
    name: string;
    email: string;
    role: "USER" | "EMPLOYER";
    employerProfile?: {
      companyName: string;
      verificationStatus: string;
    } | null;
  };
};
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: object,
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  }).catch(() => {
    throw new Error(
      "Cannot reach InternHub. Check the API address and backend server.",
    );
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success)
    throw new ApiError(
      res.status,
      json?.message || "Unexpected API response. Check your API URL.",
    );
  return json as T;
}
