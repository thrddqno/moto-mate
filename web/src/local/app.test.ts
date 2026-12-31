import { beforeEach, expect, it, vi } from "vitest";
import type { Op } from "./store";

const { post, prefs, toast, store } = vi.hoisted(() => {
  const waiting: Op[] = [];
  return {
    post: vi.fn(),
    prefs: vi.fn(),
    toast: {
      loading: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
      dismiss: vi.fn(),
    },
    store: {
      waiting,
      onChange: () => {},
      upgrade: async () => {},
      meta: async () => ({
        url: "http://10.0.0.2:4174",
        token: "t",
        serverId: "s",
        checkpoint: "c",
      }),
      setMeta: async () => {},
      outbox: async () => waiting.map((op, seq) => ({ seq, op, error: null })),
      acknowledge: async () => {
        waiting.length = 0;
        return false;
      },
    },
  };
});
vi.mock("sonner", () => ({ toast }));
vi.mock("@capacitor/core", () => ({
  CapacitorHttp: { post },
  Capacitor: {},
  SystemBars: {},
  SystemBarsStyle: {},
}));
vi.mock("@capacitor/preferences", () => ({
  Preferences: { set: prefs, remove: async () => {} },
}));
vi.mock("./db", () => ({ openPhoneDb: async () => ({}) }));
vi.mock("./store", () => ({
  MismatchError: class extends Error {},
  Store: function () {
    return store;
  },
}));
vi.mock("./reminders", () => ({ scheduleReminders: async () => {} }));
vi.mock("./widget", () => ({
  LogWidget: { setBikes: async () => {} },
  widgetBikes: () => [],
}));
import { phoneStore, syncNow } from "./app";

const answer = (status: string) => async (r: { data: { ops: Op[] } }) => ({
  status: 200,
  data: {
    data: {
      profile: {},
      motorcycles: [],
      schedules: [],
      serviceLogs: [],
      templates: [],
      readings: [],
      fuel: [],
      visits: [],
      deletedIds: [],
      serverId: "s",
      checkpoint: "c",
      results: r.data.ops.map((o) => ({ id: o.id, status })),
    },
  },
});
const queue = () => store.waiting.push({ id: "1" } as Op);
const save = async () => {
  await phoneStore();
  queue();
  store.onChange();
};
beforeEach(() => {
  vi.clearAllMocks();
  store.waiting.length = 0;
});

it("shows a save syncing, then synced, in one toast", async () => {
  post.mockImplementation(answer("APPLIED"));
  await save();
  await vi.waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(toast.loading.mock.calls[0]).toMatchObject([
    "Syncing 1 change…",
    { id: "sync" },
  ]);
  expect(toast.success.mock.calls).toEqual([["Synced", { id: "sync" }]]);
  await syncNow();
});
it("says a save is kept when the server is off, but not on later automatic tries", async () => {
  post.mockRejectedValue(new Error("ECONNREFUSED"));
  await save();
  await vi.waitFor(() => expect(toast.warning).toHaveBeenCalledOnce());
  expect(toast.warning.mock.calls[0][0]).toBe(
    "Saved on this phone, not synced yet",
  );
  expect(store.waiting).toHaveLength(1);
  // Lets the first run finish before the next try.
  await syncNow().catch(() => {});
  vi.clearAllMocks();
  await expect(syncNow()).rejects.toThrow("Could not reach the server");
  expect(toast.loading).not.toHaveBeenCalled();
  expect(toast.warning).not.toHaveBeenCalled();
  post.mockImplementation(answer("APPLIED"));
  await syncNow();
  expect(toast.success).toHaveBeenCalledOnce();
});
it("lets the server refuse background sync after it was reset", async () => {
  post.mockRejectedValue(new Error("ECONNREFUSED"));
  await save();
  await syncNow().catch(() => {});
  await vi.waitFor(() => expect(prefs).toHaveBeenCalled());
  const { body } = JSON.parse(prefs.mock.calls.at(-1)![0].value);
  expect(JSON.parse(body)).toMatchObject({
    ops: [{ id: "1" }],
    serverId: "s",
    checkpoint: "c",
  });
});
it("stays silent when there is nothing to send", async () => {
  post.mockImplementation(answer("APPLIED"));
  await syncNow();
  expect(toast.loading).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});
it("does not claim success when the server refuses a change", async () => {
  post.mockImplementation(answer("REJECTED"));
  await save();
  await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
  expect(toast.dismiss).toHaveBeenCalledWith("sync");
  expect(toast.success).not.toHaveBeenCalled();
});
