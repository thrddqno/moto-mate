import {
  Capacitor,
  CapacitorHttp,
  SystemBars,
  SystemBarsStyle,
} from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { openPhoneDb } from "./db";
import { scheduleReminders } from "./reminders";
import { MismatchError, Store } from "./store";
import { LogWidget, widgetBikes } from "./widget";
import { serverIds, syncOnce, waitingOps, type Send } from "./sync";

let opened: Promise<Store> | undefined;
export function phoneStore() {
  opened ??= openPhoneDb().then(async (db) => {
    const store = new Store(db);
    await store.upgrade();
    store.onChange = () => {
      void afterChange(store);
      saved = true;
      void sync();
    };
    return store;
  });
  // Lets Retry try again instead of repeating the first failure.
  opened.catch(() => {
    opened = undefined;
  });
  return opened;
}
// Native HTTP, because the WebView's own page is HTTPS and may not call a plain HTTP address.
export const send: Send = (url, token, body) =>
  CapacitorHttp.post({
    url: url + "/api/v1/sync",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    data: body,
    connectTimeout: 4000,
    readTimeout: 30000,
  });

let prepared: Promise<void> = Promise.resolve();
/** One at a time, so an older run cannot undo a newer one. */
const afterChange = (store: Store) =>
  (prepared = prepared.then(() => prepareForClosing(store)));
/** Leaves waiting changes where SyncWorker can send them while the app is closed. */
async function prepareForClosing(store: Store) {
  try {
    const { url, token, serverId } = await store.meta(),
      // SyncWorker cannot compare records, so it only sends to a server that can refuse a mismatch.
      ops = url && token && serverId ? await waitingOps(store) : [];
    if (ops.length)
      await Preferences.set({
        key: "pendingSync",
        value: JSON.stringify({
          url,
          token,
          body: JSON.stringify({ ops, ...(await serverIds(store)) }),
        }),
      });
    else await Preferences.remove({ key: "pendingSync" });
    await scheduleReminders(store);
    await LogWidget.setBikes({ bikes: widgetBikes(await store.state()) });
  } catch (e) {
    console.error("Could not prepare background sync, reminders or widget", e);
  }
}

let client: QueryClient | undefined;
let running: Promise<void> | undefined;
let again = false;
/** A save is waiting to have its sync shown. Attempts nobody asked for only report success. */
let saved = false;
const progress = { id: "sync" };
let warned = false;
/** Resolves once synced; rejects with the reason when the server cannot be used. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    const store = await phoneStore();
    let show = false,
      sent = 0;
    try {
      do {
        again = false;
        show ||= saved;
        saved = false;
        sent = 0;
        const result = await syncOnce(store, (url, token, body) => {
          const { ops } = body;
          sent += ops.length;
          if (show && ops.length)
            toast.loading(
              ops.length === 1
                ? "Syncing 1 change…"
                : `Syncing ${ops.length} changes…`,
              { ...progress, description: undefined },
            );
          return send(url, token, body);
        });
        if (!result) return;
        if (result.rejected) toast.dismiss(progress.id);
        else if (sent) toast.success("Synced", progress);
        if (result.superseded)
          toast.info(
            "A newer change on the server replaced one from this phone",
          );
        if (result.rejected)
          toast.error("Some changes could not sync. See Settings.");
      } while (again);
    } catch (e) {
      if (e instanceof MismatchError) {
        if (show || !warned)
          toast.error("Sync is paused", {
            ...progress,
            description: "This server doesn't match your phone. See Settings.",
          });
        warned = true;
      } else if (show && sent)
        toast.warning("Saved on this phone, not synced yet", {
          ...progress,
          description: (e as Error).message,
        });
      throw e;
    } finally {
      await afterChange(store);
      await client?.invalidateQueries();
    }
  })().finally(() => {
    running = undefined;
    // A change saved while this run was wrapping up.
    if (again) {
      again = false;
      void sync();
    }
  });
  return running;
}
/** Being away from home is normal, so only a save says that it is still waiting. */
const sync = () => syncNow().catch(() => {});

/** The status bar icons must contrast with the theme chosen in the app, not the system one. */
export const matchSystemBars = (theme: string) =>
  SystemBars.setStyle({
    style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
  });

export function startPhoneApp(queryClient: QueryClient) {
  client = queryClient;
  if (!Capacitor.isNativePlatform()) return;
  void sync();
  window.addEventListener("online", sync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void sync();
  });
}
