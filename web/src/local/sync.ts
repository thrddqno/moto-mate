import type { ApiResponse } from "../types";
import type { Op, Snapshot, Store } from "./store";

export type Send = (
  url: string,
  token: string,
  ops: Op[],
) => Promise<{ status: number; data: unknown }>;
/** The server's limit per request. */
const batchSize = 500;

/** Accepts "192.168.1.5" and fills in the rest. */
export function serverUrl(input: string): string {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : "http://" + text);
  } catch {
    throw new Error("Enter an address such as 192.168.1.5");
  }
  if (!url.port && url.protocol === "http:") url.port = "4174";
  return url.origin;
}
export const waitingOps = async (store: Store) =>
  (await store.outbox())
    .filter((r) => !r.error)
    .slice(0, batchSize)
    .map((r) => r.op);

/** Sends waiting changes, then takes the server's records. Returns how many were refused or superseded. */
export async function syncOnce(store: Store, send: Send) {
  const { url, token } = await store.meta();
  if (!url || !token) return null;
  let superseded = 0,
    rejected = 0,
    waiting = true;
  while (waiting) {
    const ops = await waitingOps(store);
    const { status, data } = await send(url, token, ops).catch((cause) => {
      throw new Error(
        "Could not reach the server. Check the address, and that it is on and on the same network.",
        { cause },
      );
    });
    if (status === 401) throw new Error("The server did not accept the token");
    const snapshot = (data as ApiResponse<Snapshot> | null)?.data;
    // Another device on a different network may answer at the same address.
    if (
      status !== 200 ||
      !snapshot?.profile ||
      ![
        snapshot.results,
        snapshot.motorcycles,
        snapshot.schedules,
        snapshot.serviceLogs,
        snapshot.templates,
      ].every(Array.isArray)
    )
      throw new Error("The server gave an unexpected answer (" + status + ")");
    const answered = new Set(snapshot.results.map((r) => r.id));
    if (!ops.every((op) => answered.has(op.id)))
      throw new Error("The server did not answer every change");
    superseded += snapshot.results.filter(
      (r) => r.status === "SUPERSEDED",
    ).length;
    rejected += snapshot.results.filter((r) => r.status === "REJECTED").length;
    waiting = await store.acknowledge(snapshot);
  }
  await store.setMeta({ lastSync: new Date().toISOString() });
  return { superseded, rejected };
}
