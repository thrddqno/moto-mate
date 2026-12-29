/// <reference types="node" />
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import type {
  CursorPageResponse,
  DashboardResponse,
  Motorcycle,
  MotorcycleDetail,
  Schedule,
  ServiceLog,
} from "../types";
import { schema, type Db } from "./db";
import { remindersOn, setReminders, upcomingReminders } from "./reminders";
import { addDays, dashboardItem, detailStatus, withNextDue } from "./rules";
import { Store, type Op, type Snapshot } from "./store";
import { systemTemplates } from "./templates";
import { serverUrl, syncOnce, waitingOps, type Send } from "./sync";

const { DatabaseSync: Sqlite } = process.getBuiltinModule("node:sqlite");
function memoryDb(): Db {
  const db: DatabaseSync = new Sqlite(":memory:");
  db.exec(schema);
  return {
    query: async <T>(sql: string, values: unknown[] = []) =>
      db.prepare(sql).all(...(values as string[])) as T[],
    write: async (statements) => {
      db.exec("BEGIN");
      try {
        for (const s of statements)
          db.prepare(s.statement).run(...(s.values as string[]));
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
let store: Store;
const get = <T>(path: string) => store.handle(path, "GET") as Promise<T>;
const addBike = (currentMileage = 1000) =>
  store.handle("/motorcycles", "POST", {
    name: "Click",
    currentMileage,
    year: undefined,
  }) as Promise<Motorcycle>;
const oilOf = async (bike: Motorcycle) =>
  (
    await get<CursorPageResponse<Schedule>>(
      `/motorcycles/${bike.id}/schedules?size=100`,
    )
  ).content.find((s) => s.templateName === "Engine Oil Change")!;
const logOil = async (bike: Motorcycle, mileageAtService: number) =>
  store.handle(`/motorcycles/${bike.id}/logs`, "POST", {
    scheduleId: (await oilOf(bike)).id,
    dateOfService: "2026-12-20",
    mileageAtService,
  }) as Promise<ServiceLog>;
/** A server that accepts everything and returns the given records. */
const server =
  (
    records: () => Promise<Omit<Snapshot, "results">>,
    sent: Op[][] = [],
  ): Send =>
  async (_url, _token, ops) => {
    sent.push(ops);
    return {
      status: 200,
      data: {
        success: true,
        data: {
          ...(await records()),
          results: ops.map((o) => ({
            id: o.id,
            status: "APPLIED",
            message: null,
          })),
        },
      },
    };
  };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T03:00:00Z") });
  store = new Store(memoryDb());
  await store.setMeta({ url: "http://10.0.0.2:4174", token: "t" });
});

it("starts a new bike with the 18 system schedules", async () => {
  const bike = await addBike();
  const detail = await get<MotorcycleDetail>(`/motorcycles/${bike.id}/detail`);
  expect(detail.totalSchedules).toBe(18);
  const flush = detail.schedules.find(
    (s) => s.templateName === "Coolant Flush",
  )!;
  expect(flush).toMatchObject({
    intervalType: "BOTH",
    nextDueMileage: 31000,
    nextDueDate: "2028-12-28",
  });
  const [{ op }] = await store.outbox();
  expect(op.scheduleIds![flush.templateId]).toBe(flush.id);
});
it("moves the next due target from the logged reading, not the odometer", async () => {
  const bike = await addBike();
  await logOil(bike, 1500);
  expect(await oilOf(bike)).toMatchObject({
    lastServiceMileage: 1500,
    lastServiceDate: "2026-12-20",
    nextDueMileage: 3200,
  });
  expect(
    (await get<CursorPageResponse<Motorcycle>>("/motorcycles")).content[0]
      .currentMileage,
  ).toBe(1000);
});
it("classifies like the backend", () => {
  const bike = { id: "b", name: "Click", currentMileage: 5000 } as Motorcycle;
  const s = (x: Partial<Schedule>) =>
    ({ intervalMileage: 3000, intervalDays: 30, ...x }) as Schedule;
  const dash = (x: Partial<Schedule>) =>
    dashboardItem(s(x), bike, undefined, "2026-12-29").status;
  expect(dash({ intervalType: "MILEAGE", nextDueMileage: 5000 })).toBe(
    "OVERDUE",
  );
  expect(dash({ intervalType: "MILEAGE", nextDueMileage: 6000 })).toBe(
    "DUE_SOON",
  );
  expect(dash({ intervalType: "MILEAGE", nextDueMileage: 6001 })).toBe(
    "UPCOMING",
  );
  expect(dash({ intervalType: "DATE", nextDueDate: "2026-12-29" })).toBe(
    "OVERDUE",
  );
  expect(dash({ intervalType: "DATE", nextDueDate: "2027-01-05" })).toBe(
    "DUE_SOON",
  );
  expect(dash({ intervalType: "DATE", nextDueDate: "2027-01-06" })).toBe(
    "UPCOMING",
  );
  expect(
    dash({
      intervalType: "BOTH",
      nextDueMileage: 9000,
      nextDueDate: "2026-12-01",
    }),
  ).toBe("OVERDUE");
  // Bike details use 10% of the interval rather than 1,000 km.
  expect(
    detailStatus(
      s({ intervalType: "MILEAGE", nextDueMileage: 5301 }),
      bike,
      "2026-12-29",
    ),
  ).toBe("UPCOMING");
  expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
  expect(
    withNextDue(
      s({
        intervalType: "DATE",
        lastServiceDate: "2026-12-29",
        nextDueMileage: 7,
      }),
    ),
  ).toMatchObject({ nextDueMileage: 7, nextDueDate: "2027-01-28" });
});
it("filters and pages history", async () => {
  const bike = await addBike();
  for (const km of [1100, 1200, 1300]) {
    vi.advanceTimersByTime(1000);
    await logOil(bike, km);
  }
  const first = await get<CursorPageResponse<ServiceLog>>(
    "/service-logs?size=2&templateName=OIL",
  );
  expect(first.content.map((l) => l.mileageAtService)).toEqual([1300, 1200]);
  const rest = await get<CursorPageResponse<ServiceLog>>(
    "/service-logs?size=2&cursor=" + first.nextCursor,
  );
  expect(rest.content.map((l) => l.mileageAtService)).toEqual([1100]);
  expect(rest.hasMore).toBe(false);
  expect(
    (
      await get<CursorPageResponse<ServiceLog>>(
        "/service-logs?templateName=tire",
      )
    ).content,
  ).toEqual([]);
});
it("refuses values the server could not store, without queueing them", async () => {
  const bike = await addBike();
  await expect(
    store.handle(`/motorcycles/${bike.id}/mileage`, "PATCH", { mileage: 1.5 }),
  ).rejects.toThrow("whole number");
  await expect(
    store.handle(`/motorcycles/${bike.id}`, "PUT", {
      name: "Click",
      licensePlate: "x".repeat(51),
    }),
  ).rejects.toThrow("50 characters");
  expect(await store.outbox()).toHaveLength(1);
});
it("does not lose either of two simultaneous edits", async () => {
  const bike = await addBike(),
    path = `/motorcycles/${bike.id}`;
  await Promise.all([
    store.handle(path + "/mileage", "PATCH", { mileage: 1234 }),
    store.handle(path, "PUT", { name: "Renamed" }),
  ]);
  expect((await store.state()).motorcycles[0]).toMatchObject({
    name: "Renamed",
    currentMileage: 1234,
  });
});
it("dates an edit no earlier than the server version it replaces", async () => {
  const bike = await addBike();
  const state = await store.state();
  const ahead = "2026-12-29T03:00:05.123456Z";
  await syncOnce(
    store,
    server(async () => ({
      ...state,
      motorcycles: [{ ...bike, updatedAt: ahead }],
    })),
  );
  await store.handle(`/motorcycles/${bike.id}/mileage`, "PATCH", {
    mileage: 2,
  });
  expect((await waitingOps(store))[0].occurredAt).toBe(ahead);
});
it("keeps a change saved while a sync is in flight and sends it next", async () => {
  const bike = await addBike(),
    before = await store.state(),
    sent: Op[][] = [];
  let first = true;
  const accept = server(async () => {
    if (!first) return store.state();
    first = false;
    await store.handle(`/motorcycles/${bike.id}/mileage`, "PATCH", {
      mileage: 1050,
    });
    return before;
  }, sent);
  await syncOnce(store, accept);
  expect(sent.map((ops) => ops.map((o) => o.type))).toEqual([
    ["CREATE_BIKE"],
    ["UPDATE_MILEAGE"],
  ]);
  expect((await store.state()).motorcycles[0].currentMileage).toBe(1050);
  expect(await store.outbox()).toEqual([]);
  expect((await store.meta()).lastSync).toBeTruthy();
});
it("keeps refused changes visible and does not resend them", async () => {
  const bike = await addBike(),
    empty = { ...(await store.state()), motorcycles: [], schedules: [] };
  await logOil(bike, 1100);
  const refuse: Send = async (_u, _t, ops) => ({
    status: 200,
    data: {
      data: {
        ...empty,
        results: ops.map((o) => ({
          id: o.id,
          status: "REJECTED",
          message: "Motorcycle not found",
        })),
      },
    },
  });
  expect(await syncOnce(store, refuse)).toEqual({ superseded: 0, rejected: 2 });
  expect((await store.outbox()).map((r) => r.error)).toEqual([
    "Motorcycle not found",
    "Motorcycle not found",
  ]);
  expect(await waitingOps(store)).toEqual([]);
});
it.each([
  [200, "<html>Sign in to Wi-Fi</html>"],
  [502, null],
  [401, {}],
])(
  "changes nothing when the answer is not from the server (%s)",
  async (status, data) => {
    await addBike();
    const before = await store.state();
    await expect(
      syncOnce(store, async () => ({ status, data })),
    ).rejects.toThrow();
    expect(await store.state()).toEqual(before);
    expect(await waitingOps(store)).toHaveLength(1);
  },
);
it("explains when the server cannot be reached and keeps the queue", async () => {
  await addBike();
  await expect(
    syncOnce(store, () => Promise.reject(new Error("ECONNREFUSED"))),
  ).rejects.toThrow("Could not reach the server");
  expect(await waitingOps(store)).toHaveLength(1);
});
it("sends long queues in batches", async () => {
  const bike = await addBike(),
    sent: Op[][] = [];
  for (let i = 0; i < 500; i++)
    await store.handle(`/motorcycles/${bike.id}/mileage`, "PATCH", {
      mileage: 1000 + i,
    });
  await syncOnce(
    store,
    server(() => store.state(), sent),
  );
  expect(sent.map((ops) => ops.length)).toEqual([500, 1]);
});
it("does nothing until a server is set", async () => {
  const unpaired = new Store(memoryDb());
  expect(await syncOnce(unpaired, vi.fn())).toBeNull();
  expect(
    ((await unpaired.handle("/dashboard", "GET")) as DashboardResponse)
      .totalBikes,
  ).toBe(0);
});
it("completes server addresses", () => {
  expect(serverUrl(" 192.168.1.5 ")).toBe("http://192.168.1.5:4174");
  expect(serverUrl("http://pc.local:9000/x")).toBe("http://pc.local:9000");
  expect(serverUrl("https://moto.example")).toBe("https://moto.example");
  expect(() => serverUrl("not an address")).toThrow("Enter an address");
});
it("schedules a daily summary only for days with something due", async () => {
  const bike = await addBike(),
    state = await store.state();
  const dated: Schedule = {
    ...(await oilOf(bike)),
    intervalType: "DATE",
    intervalDays: 30,
    nextDueDate: "2027-01-10",
  };
  const plan = (schedules: Schedule[], thresholdDays = 7) =>
    upcomingReminders(
      {
        ...state,
        schedules,
        profile: { ...state.profile, reminderThresholdDays: thresholdDays },
      },
      new Date(2026, 11, 29, 9, 0),
      "2026-12-29",
    );
  const reminders = plan([dated]);
  expect(reminders[0].at).toEqual(new Date(2027, 0, 3, 8, 0));
  expect(reminders[0].body).toBe("Engine Oil Change (Click)");
  expect(reminders).toHaveLength(25);
  expect(plan([{ ...dated, isActive: false }])).toEqual([]);
  // Today's 8:00 has passed.
  expect(plan([dated], 30)[0].at).toEqual(new Date(2026, 11, 30, 8, 0));
});
it("cancels planned reminders when they are switched off", async () => {
  const cancel = vi.fn(),
    schedule = vi.fn(),
    planned = [{ id: 1 }];
  vi.doMock("@capacitor/local-notifications", () => ({
    LocalNotifications: {
      checkPermissions: async () => ({ display: "granted" }),
      requestPermissions: async () => ({ display: "granted" }),
      getPending: async () => ({ notifications: planned }),
      cancel,
      schedule,
    },
  }));
  expect(await remindersOn(store)).toBe(true);
  await setReminders(store, false);
  expect(await remindersOn(store)).toBe(false);
  expect(cancel).toHaveBeenCalledWith({ notifications: planned });
  expect(schedule).not.toHaveBeenCalled();
  await setReminders(store, true);
  expect(await remindersOn(store)).toBe(true);
  vi.doUnmock("@capacitor/local-notifications");
});
it("bundles exactly the templates the server is seeded with", () => {
  const sql = readFileSync(
    "../backend/src/main/resources/db/migration/V7__replace_seed_maintenance_templates.sql",
    "utf8",
  );
  const rows = [
    ...sql.matchAll(
      /^\('([^']+)', '([^']+)', '([^']+)', '([^']+)', (\w+), (\w+), '([^']+)', (\w+), TRUE, TRUE, NOW\(\)\)/gm,
    ),
  ].map(([, id, name, category, description, km, days, icon, special]) => ({
    id,
    name,
    category,
    description,
    icon,
    defaultIntervalMileage: km === "NULL" ? null : Number(km),
    defaultIntervalDays: days === "NULL" ? null : Number(days),
    isSpecial: special === "TRUE",
    isSystem: true,
  }));
  expect(rows).toHaveLength(18);
  expect(systemTemplates).toEqual(rows);
});
