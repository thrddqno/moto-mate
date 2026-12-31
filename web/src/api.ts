import type { ApiResponse, CursorPageResponse } from "./types";
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
/** True in the phone build, where records live on the device instead of behind an API. */
export const isApp = import.meta.env.MODE === "app";
/** Only while it loads: each write asks again, because the cookie it must match can change. */
let csrf: Promise<string> | undefined;
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (isApp) {
    const { phoneStore } = await import("./local/app");
    return (await (await phoneStore()).handle(path, method, body)) as T;
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (method !== "GET") {
    csrf ??= request<{ token: string }>("/auth/csrf")
      .then((x) => x.token)
      .finally(() => {
        csrf = undefined;
      });
    headers["X-XSRF-TOKEN"] = await csrf;
  }
  const failed = (what: string, status: number) =>
    new ApiError(
      what + (method === "GET" ? "." : ", so this may not be saved."),
      status,
    );
  const response = await fetch(
    (import.meta.env.VITE_API_URL || "/api/v1") + path,
    {
      method,
      credentials: "include",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  ).catch(() => {
    throw failed("Couldn’t reach the server", 0);
  });
  const result: ApiResponse<T> | null = await response.json().catch(() => null);
  // Below 500 the message is written for people, such as why an entry was refused.
  if (!result || response.status >= 500)
    throw failed("The server had a problem", response.status);
  if (!response.ok || !result.success)
    throw new ApiError(result.message || "Request failed", response.status);
  return result.data as T;
}
export async function all<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  do {
    const p: CursorPageResponse<T> = await request(
      path +
        (path.includes("?") ? "&" : "?") +
        "size=100" +
        (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    out.push(...p.content);
    cursor = p.hasMore ? p.nextCursor : null;
  } while (cursor);
  return out;
}
