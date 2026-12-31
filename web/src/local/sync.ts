import type { ApiResponse } from "../types";
import {
  MismatchError,
  unmatched,
  type Op,
  type SavedCopy,
  type Snapshot,
  type State,
  type Store,
} from "./store";

export type SyncBody = {
  ops: Op[];
  /** From the last sync. The server refuses, before changing anything, when they are not its own. */
  serverId?: string;
  checkpoint?: string;
  /** Asks for the history of removed bikes too. */
  history?: true;
  restore?: Pick<
    State,
    "motorcycles" | "schedules" | "serviceLogs" | "readings" | "fuel" | "visits"
  >;
};
export type Send = (
  url: string,
  token: string,
  body: SyncBody,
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

/** Sends one request, and returns only an answer that is certainly from the server. */
async function ask(store: Store, send: Send, body: SyncBody) {
  const { url, token } = await store.meta();
  const { status, data } = await send(url, token, {
    ...body,
    history: true,
  }).catch((cause) => {
    throw new Error(
      "Could not reach the server. Check the address, and that it is on and on the same network.",
      { cause },
    );
  });
  if (status === 401) throw new Error("The server did not accept the token");
  if (status === 409) return null;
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
  if (
    !snapshot.serverId ||
    !snapshot.deletedIds ||
    !snapshot.readings ||
    !snapshot.fuel ||
    !snapshot.visits
  )
    throw new Error("Update your server first. It is older than this app.");
  const answered = new Set(snapshot.results.map((r) => r.id));
  if (!body.ops.every((op) => answered.has(op.id)))
    throw new Error("The server did not answer every change");
  return snapshot;
}
const remember = (store: Store, { serverId, checkpoint }: Snapshot) =>
  store.setMeta({ serverId, checkpoint });
/** Asks without sending anything, so a server that does not match stays unchanged too. */
async function look(store: Store, send: Send) {
  const snapshot = await ask(store, send, { ops: [] });
  if (!snapshot) throw new Error("The server gave an unexpected answer (409)");
  return snapshot;
}
/**
 * Connects to a server this phone does not know, if taking its records would lose nothing.
 * One it did know has gone back in time, so what only it has may be something deleted since.
 */
async function connect(store: Store, send: Send) {
  const known = !!(await store.meta()).serverId;
  const snapshot = await look(store, send),
    lost = unmatched(await store.state(), await store.outbox(), snapshot);
  if (lost.missing.length || lost.older.length || (known && lost.extra.length))
    throw new MismatchError(lost);
  await remember(store, snapshot);
}

/** Sends waiting changes, then takes the server's records. Returns how many were refused or superseded. */
export async function syncOnce(store: Store, send: Send) {
  const { url, token } = await store.meta();
  if (!url || !token) return null;
  let superseded = 0,
    rejected = 0,
    waiting = true;
  try {
    if (!(await store.meta()).serverId) await connect(store, send);
    while (waiting) {
      const ops = await waitingOps(store),
        body = async () => ({ ops, ...(await serverIds(store)) });
      let snapshot = await ask(store, send, await body());
      if (!snapshot) {
        await connect(store, send);
        snapshot = await ask(store, send, await body());
      }
      if (!snapshot)
        throw new Error("The server gave an unexpected answer (409)");
      waiting = await store.acknowledge(snapshot);
      await remember(store, snapshot);
      superseded += snapshot.results.filter(
        (r) => r.status === "SUPERSEDED",
      ).length;
      rejected += snapshot.results.filter(
        (r) => r.status === "REJECTED",
      ).length;
    }
  } catch (e) {
    if (e instanceof MismatchError)
      await store.setMeta({ mismatch: JSON.stringify(e.lost) });
    throw e;
  }
  await store.setMeta({ lastSync: new Date().toISOString(), mismatch: "" });
  return { superseded, rejected };
}
export async function serverIds(store: Store) {
  const { serverId, checkpoint } = await store.meta();
  return serverId ? { serverId, checkpoint } : {};
}

/** Adds what the server lacks from this phone, or from a saved copy, and overwrites nothing newer. */
export async function sendRecords(store: Store, send: Send, from?: SavedCopy) {
  const s = from?.state ?? (await store.state());
  // These arrive by replaying their own change.
  const created = new Set(
    from
      ? []
      : (await store.outbox())
          .filter(({ op }) => op.type.startsWith("CREATE_"))
          .flatMap(({ op }) => [
            op.targetId,
            ...Object.values(op.scheduleIds ?? {}),
          ]),
  );
  const rest = <T extends { id: string }>(records: T[]) =>
    records.filter((r) => !created.has(r.id));
  const snapshot = await ask(store, send, {
    ops: [],
    restore: {
      motorcycles: rest(s.motorcycles),
      schedules: rest(s.schedules),
      serviceLogs: rest(s.serviceLogs),
      readings: rest(s.readings),
      // Missing in a copy saved before they existed.
      fuel: rest(s.fuel ?? []),
      visits: rest(s.visits ?? []),
    },
  });
  if (!snapshot) throw new Error("The server gave an unexpected answer (409)");
  await remember(store, snapshot);
}
/** Takes the server's records instead of this phone's, after keeping a copy. */
export async function takeRecords(store: Store, send: Send) {
  const snapshot = await look(store, send);
  await store.replaceWith(snapshot);
  await remember(store, snapshot);
  await store.setMeta({ mismatch: "" });
}
