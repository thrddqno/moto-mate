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
  const response = await fetch(
    (import.meta.env.VITE_API_URL || "/api/v1") + path,
    {
      method,
      credentials: "include",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  const result: ApiResponse<T> = await response.json();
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
