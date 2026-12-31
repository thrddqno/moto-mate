/// <reference types="node" />
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import type {
  CursorPageResponse,
  DashboardResponse,
  History,
  Motorcycle,
  MotorcycleDetail,
  SaveVisitRequest,
  Schedule,
  ServiceLog,
  ServiceVisit,
} from "../types";
import { schema, type Db } from "./db";
import { remindersOn, setReminders, upcomingReminders } from "./reminders";
import {
  addDays,
  currentOdometer,
  dueStatus,
  withLastDone,
  withNextDue,
} from "./rules";
import { MismatchError, Store, type Op, type State } from "./store";
import { systemTemplates } from "./templates";
import {
  sendRecords,
  serverUrl,
  syncOnce,
  takeRecords,
  waitingOps,
  type Send,
  type SyncBody,
} from "./sync";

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
const visitWith = (
  scheduleId: string,
  mileage: number,
  more: Partial<SaveVisitRequest> = {},
): SaveVisitRequest => ({
  dateOfService: "2026-12-20",
  mileage,
  services: [{ id: crypto.randomUUID(), scheduleId }],
  otherItems: [],
  ...more,
});
/** A visit with one service, which is returned. */
const logOil = async (
  bike: Motorcycle,
  mileage: number,
  dateOfService = "2026-12-20",
) => {
  const { id } = (await store.handle(
    `/motorcycles/${bike.id}/visits`,
    "POST",
    visitWith((await oilOf(bike)).id, mileage, { dateOfService }),
  )) as ServiceVisit;
  return (await store.state()).serviceLogs.find((l) => l.visitId === id)!;
};
/** What the form sends when that service's visit is edited. */
const same = (log: ServiceLog, more: Partial<SaveVisitRequest> = {}) => ({
  ...visitWith(log.scheduleId, log.mileageAtService),
  services: [{ id: log.id, scheduleId: log.scheduleId }],
  ...more,
});
const ids = { serverId: "server-1", checkpoint: "c1", deletedIds: [] };
const reply = (records: object, ops: Op[], result: object) => ({
  status: 200,
  data: {
    success: true,
    data: {
      ...ids,
      ...records,
      results: ops.map((o) => ({ id: o.id, message: null, ...result })),
    },
  },
});
/** A server that accepts everything and returns the given records. */
const server =
  (records: () => Promise<State>, sent: Op[][] = []): Send =>
  async (_url, _token, { ops }) => {
    if (ops.length) sent.push(ops);
    return reply(await records(), ops, { status: "APPLIED" });
  };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T03:00:00Z") });
  store = new Store(memoryDb());
  await store.setMeta({
    url: "http://10.0.0.2:4174",
    token: "t",
    serverId: "server-1",
    checkpoint: "c0",
  });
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
it("moves the next due target from the logged reading", async () => {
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
it("raises the odometer when a service was done at a higher reading today", async () => {
  const bike = await addBike(10000);
  vi.advanceTimersByTime(1000);
  await logOil(bike, 10500, "2026-12-29");
  expect((await store.state()).motorcycles[0].currentMileage).toBe(10500);
});
it("lets a service from the past change neither the odometer nor a later one's due point", async () => {
  const bike = await addBike();
  await logOil(bike, 1500);
  await logOil(bike, 600, "2026-06-01");
  expect((await oilOf(bike)).nextDueMileage).toBe(3200);
  expect((await store.state()).motorcycles[0].currentMileage).toBe(1000);
});
const entry = (
  bike: Motorcycle,
  kind: "visits" | "readings" | "fuel",
  id: string,
) => `/motorcycles/${bike.id}/${kind}/${id}`;
it("puts every due point back when a mistyped entry is corrected or deleted", async () => {
  const bike = await addBike(),
    due = (await oilOf(bike)).nextDueMileage,
    body = (km: number) => ({ mileage: km, dateRead: "2026-12-29" });
  vi.advanceTimersByTime(1000);
  await store.handle(entry(bike, "readings", "r1"), "PUT", body(142500));
  const log = await logOil(bike, 142500);
  expect((await store.state()).motorcycles[0].currentMileage).toBe(142500);
  await store.handle(entry(bike, "readings", "r1"), "PUT", body(1425));
  await store.handle(entry(bike, "visits", log.visitId!), "DELETE");
  expect((await store.state()).motorcycles[0].currentMileage).toBe(1425);
  expect((await oilOf(bike)).nextDueMileage).toBe(due);
  // The reading the bike was added with, which its tasks count from.
  await store.handle(entry(bike, "readings", bike.id), "PUT", body(500));
  expect((await oilOf(bike)).nextDueMileage).toBe(2200);
  expect((await store.outbox()).map((r) => r.op.type)).toEqual([
    "CREATE_BIKE",
    "SAVE_READING",
    "SAVE_VISIT",
    "SAVE_READING",
    "DELETE_VISIT",
    "SAVE_READING",
  ]);
});
it("changes both tasks when a service is moved to another", async () => {
  const bike = await addBike(),
    log = await logOil(bike, 1500),
    other = (await store.state()).schedules.find(
      (x) => x.templateName === "Coolant Flush",
    )!;
  await store.handle(entry(bike, "visits", log.visitId!), "PUT", {
    ...same(log),
    services: [{ id: log.id, scheduleId: other.id }],
  });
  expect((await oilOf(bike)).lastServiceMileage).toBe(1000);
  const { schedules, serviceLogs } = await store.state();
  expect(schedules.find((x) => x.id === other.id)!.lastServiceMileage).toBe(
    1500,
  );
  expect(serviceLogs).toHaveLength(1);
});
it("asks when a sync changed or deleted the entry on screen", async () => {
  const bike = await addBike(),
    log = await logOil(bike, 1500),
    path = entry(bike, "visits", log.visitId!),
    base = "?base=" + encodeURIComponent(log.updatedAt);
  vi.advanceTimersByTime(1000);
  await store.handle(path + base, "PUT", same(log, { notes: "Elsewhere" }));
  await expect(store.handle(path + base, "DELETE")).rejects.toThrow("changed");
  await store.handle(path + base + "&force=true", "DELETE");
  await expect(store.handle(path + base, "PUT", same(log))).rejects.toThrow(
    "deleted",
  );
  await store.handle(path + base + "&force=true", "PUT", same(log));
  expect((await store.state()).serviceLogs).toHaveLength(1);
});
it("upgrades records from before readings without changing the odometer", async () => {
  const bike = await addBike(9000),
    log = await logOil(bike, 9500),
    state = await store.state(),
    old = new Store(memoryDb());
  await old.replaceWith({
    ...ids,
    ...state,
    results: [],
    readings: [],
    schedules: state.schedules.map((s) => ({
      ...s,
      startMileage: undefined,
      startDate: undefined,
    })),
  });
  await old.upgrade();
  await old.handle(entry(bike, "readings", "past"), "PUT", {
    mileage: 100,
    dateRead: "2026-01-01",
  });
  await old.handle(entry(bike, "visits", log.visitId!), "DELETE");
  await old.upgrade();
  const after = await old.state();
  expect(after.motorcycles[0].currentMileage).toBe(9000);
  expect(after.readings).toHaveLength(2);
  expect(
    after.schedules.find((s) => s.templateName === "Coolant Flush")!
      .startMileage,
  ).toBe(9000);
});
it("refuses future dates", async () => {
  const bike = await addBike();
  await expect(
    store.handle(`/motorcycles/${bike.id}/readings`, "POST", {
      mileage: 1100,
      dateRead: "2026-12-30",
    }),
  ).rejects.toThrow("future");
});
type Case = Record<string, never>;
const cases = JSON.parse(
  readFileSync("../backend/src/test/resources/rules-cases.json", "utf8"),
) as Record<"due" | "odometer" | "lastDone", Case[]>;
it.each(cases.due)("shared rule: $name", (c) =>
  expect(
    dueStatus(
      { km: c.kmLeft ?? null, days: c.daysLeft ?? null },
      c.intervalKm ?? null,
      {
        reminderThresholdPercent: c.percent ?? 10,
        reminderThresholdDays: c.days ?? 7,
      },
    ),
  ).toBe(c.status),
);
const at = (n: number) => new Date(n * 1000).toISOString();
it.each(cases.odometer)("shared odometer rule: $name", (c) =>
  expect(
    currentOdometer(
      (c.readings as [string, number, number, boolean][]).map(
        ([date, n, mileage, standalone]) => ({
          date,
          enteredAt: at(n),
          mileage,
          standalone,
        }),
      ),
    ),
  ).toBe(c.current),
);
it.each(cases.lastDone)("shared last-done rule: $name", (c) => {
  const [startDate, startMileage] = (c.start ?? []) as [string?, number?],
    [date = null, km = null] = (c.last ?? []) as [string?, number?];
  const s = withLastDone(
    {
      id: "s",
      intervalType: "BOTH",
      intervalMileage: 1000,
      intervalDays: 10,
      startDate,
      startMileage,
    } as Schedule,
    (c.logs as [string, number, number][]).map(
      ([dateOfService, n, mileageAtService]) =>
        ({
          scheduleId: "s",
          dateOfService,
          createdAt: at(n),
          mileageAtService,
        }) as ServiceLog,
    ),
  );
  expect(s).toMatchObject({
    lastServiceDate: date,
    lastServiceMileage: km,
    nextDueDate: date && addDays(date, 10),
    nextDueMileage: km && km + 1000,
  });
});
it("leaves the target of an unused limit alone", () => {
  expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
  expect(
    withNextDue({
      intervalType: "DATE",
      intervalMileage: 3000,
      intervalDays: 30,
      lastServiceDate: "2026-12-29",
      nextDueMileage: 7,
    } as Schedule),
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
  await store.handle(`/motorcycles/${bike.id}`, "PUT", { name: "Later" });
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
    ["SAVE_READING"],
  ]);
  expect((await store.state()).motorcycles[0].currentMileage).toBe(1050);
  expect(await store.outbox()).toEqual([]);
  expect((await store.meta()).lastSync).toBeTruthy();
});
it("keeps refused changes visible and does not resend them", async () => {
  const bike = await addBike(),
    empty = {
      ...(await store.state()),
      motorcycles: [],
      schedules: [],
      readings: [],
    };
  await logOil(bike, 1100);
  const refuse: Send = async (_u, _t, { ops }) =>
    reply(empty, ops, { status: "REJECTED", message: "Motorcycle not found" });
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
/** What a server holds, answering as the real one does. */
function realServer(records: State, extra: { deletedIds?: string[] } = {}) {
  const s = {
    id: "server-1",
    checkpoints: ["c0"],
    records,
    sent: [] as SyncBody[],
  };
  const answer: Send = async (_u, _t, body) => {
    if (
      body.serverId &&
      (body.serverId !== s.id || !s.checkpoints.includes(body.checkpoint!))
    )
      return { status: 409, data: { success: false } };
    if (body.ops.length || body.restore) s.sent.push(body);
    if (body.restore)
      for (const kind of [
        "motorcycles",
        "schedules",
        "serviceLogs",
        "readings",
        "fuel",
        "visits",
      ] as const) {
        const have = new Set(s.records[kind].map((x) => x.id));
        s.records = {
          ...s.records,
          [kind]: [
            ...s.records[kind],
            ...(body.restore[kind] as { id: string }[]).filter(
              (x) => !have.has(x.id),
            ),
          ],
        };
      }
    s.checkpoints.push(crypto.randomUUID());
    return reply(
      {
        ...s.records,
        deletedIds: [],
        ...extra,
        serverId: s.id,
        checkpoint: s.checkpoints.at(-1),
      },
      body.ops,
      { status: "APPLIED" },
    );
  };
  return Object.assign(s, { answer });
}
const none = async (): Promise<State> => ({
  ...(await store.state()),
  motorcycles: [],
  schedules: [],
  serviceLogs: [],
  readings: [],
  fuel: [],
  visits: [],
});
/** A synced phone with one bike and one service, and an odometer reading still waiting. */
async function syncedPhone() {
  const bike = await addBike(),
    log = await logOil(bike, 1100),
    old = realServer(await store.state());
  await syncOnce(store, old.answer);
  await store.handle(`/motorcycles/${bike.id}/mileage`, "PATCH", {
    mileage: 1200,
  });
  return {
    bike,
    log,
    state: await store.state(),
    outbox: await store.outbox(),
  };
}
it.each([
  ["another server", { id: "server-2" }, "none"],
  ["a reset server", { id: "server-3", checkpoints: [] }, "none"],
  ["an older copy", { checkpoints: ["older"] }, "no log"],
])(
  "changes nothing on either side when it meets %s, until told to",
  async (_name, changes, holds) => {
    const phone = await syncedPhone(),
      other = Object.assign(
        realServer(
          holds === "none" ? await none() : { ...phone.state, serviceLogs: [] },
        ),
        changes,
      );
    for (let i = 0; i < 2; i++)
      await expect(syncOnce(store, other.answer)).rejects.toThrow(
        MismatchError,
      );
    expect(await store.state()).toEqual(phone.state);
    expect(await store.outbox()).toEqual(phone.outbox);
    expect(other.sent).toEqual([]);
    const { missing } = JSON.parse((await store.meta()).mismatch);
    expect(missing).toContainEqual({ kind: "serviceLogs", id: phone.log.id });

    // "Send the phone's records", twice, as after a lost answer.
    await sendRecords(store, other.answer);
    await sendRecords(store, other.answer);
    expect(other.records.serviceLogs.map((l) => l.id)).toEqual([phone.log.id]);
    await syncOnce(store, other.answer);
    expect((await store.meta()).mismatch).toBe("");
    expect(await store.outbox()).toEqual([]);
  },
);
it("stops an unknown empty server even when only a rename is waiting", async () => {
  const { bike } = await syncedPhone();
  await store.handle(`/motorcycles/${bike.id}`, "PUT", { name: "Renamed" });
  await store.setMeta({ serverId: "" });
  await expect(
    syncOnce(store, realServer(await none()).answer),
  ).rejects.toThrow(MismatchError);
  expect((await store.state()).motorcycles[0].name).toBe("Renamed");
});
it("does not quietly take back something deleted since an older copy", async () => {
  const { bike, state } = await syncedPhone(),
    copy = realServer({ ...state, readings: state.readings.slice(-1) });
  await syncOnce(store, copy.answer).catch(() => {});
  await store.handle("/motorcycles/" + bike.id, "DELETE");
  await store.setMeta({ checkpoint: "newer" });
  await expect(syncOnce(store, copy.answer)).rejects.toThrow(MismatchError);
  expect((await store.state()).motorcycles).toEqual([]);
});
it("connects without asking when the server has everything, as after an update", async () => {
  const phone = await syncedPhone(),
    same = realServer(phone.state);
  await store.setMeta({ serverId: "", checkpoint: "" });
  await syncOnce(store, same.answer);
  expect(await store.outbox()).toEqual([]);
  expect(await store.meta()).toMatchObject({ serverId: "server-1" });
});
it("takes a normal deletion of the last bike", async () => {
  const { state } = await syncedPhone(),
    empty = realServer(await none(), {
      deletedIds: [
        ...state.motorcycles,
        ...state.schedules,
        ...state.serviceLogs,
        ...state.readings,
      ].map((x) => x.id),
    });
  await syncOnce(store, empty.answer);
  expect((await store.state()).motorcycles).toEqual([]);
  expect((await store.state()).serviceLogs).toEqual([]);
});
it("keeps a copy before taking the server's records, and can add it back", async () => {
  const phone = await syncedPhone(),
    other = Object.assign(realServer(await none()), { id: "server-2" });
  await takeRecords(store, other.answer);
  expect((await store.state()).motorcycles).toEqual([]);
  expect(await store.outbox()).toEqual([]);
  await syncOnce(store, other.answer);
  await sendRecords(
    store,
    other.answer,
    JSON.parse((await store.meta()).savedCopy),
  );
  await syncOnce(store, other.answer);
  expect((await store.state()).motorcycles[0].id).toBe(phone.bike.id);
  expect((await store.state()).serviceLogs).toHaveLength(1);
});
it("keeps a conflict until it is answered, while other changes sync", async () => {
  const { bike, log } = await syncedPhone(),
    refusing: Send = async (_u, _t, { ops }) => {
      const s = await store.state(),
        answer = reply({ ...s, deletedIds: [log.id, log.visitId!] }, ops, {
          status: "APPLIED",
        });
      answer.data.data.results = ops.map((o) =>
        o.type === "SAVE_VISIT" && !o.force
          ? { id: o.id, status: "CONFLICT", message: "deleted", current: null }
          : { id: o.id, status: "APPLIED", message: null },
      ) as never;
      return answer;
    };
  await store.handle(
    entry(bike, "visits", log.visitId!) +
      "?base=" +
      encodeURIComponent(log.updatedAt),
    "PUT",
    same(log, { notes: "Mine" }),
  );
  await syncOnce(store, refusing);
  await store.handle(`/motorcycles/${bike.id}`, "PUT", { name: "Renamed" });
  await syncOnce(store, refusing);
  const [row, ...rest] = await store.outbox();
  expect(rest).toEqual([]);
  expect(row.op).toMatchObject({
    type: "SAVE_VISIT",
    conflict: { current: null },
    body: { notes: "Mine" },
  });
  expect(await waitingOps(store)).toEqual([]);
  await store.insist(row.seq);
  const [op] = await waitingOps(store);
  expect(op).toMatchObject({ force: true, targetId: log.visitId });
  expect(op.id).not.toBe(row.op.id);
  expect(op.conflict).toBeUndefined();
});
it("sends nothing to a server too old to identify itself", async () => {
  await addBike();
  const sent = vi.fn();
  await store.setMeta({ serverId: "" });
  await expect(
    syncOnce(store, async (_u, _t, { ops }) => {
      sent(ops.length);
      return reply({ ...(await none()), serverId: undefined }, ops, {});
    }),
  ).rejects.toThrow("Update your server");
  expect(sent.mock.calls).toEqual([[0]]);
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
it("keeps the history of a removed bike, here and from the server", async () => {
  const bike = await addBike();
  const log = await logOil(bike, 1200);
  await store.handle("/motorcycles/" + bike.id, "DELETE");
  const history = await get<History>("/history");
  expect(history.removedBikes.map((b) => b.id)).toEqual([bike.id]);
  expect(history.serviceLogs.map((l) => l.id)).toEqual([log.id]);
  expect(history.readings).toHaveLength(1);
  // It no longer counts as one of the phone's bikes.
  expect((await store.state()).motorcycles).toEqual([]);
});
const fill = (mileage: number, more = {}) => ({
  mileage,
  dateFilled: "2026-12-29",
  litres: 3.456,
  paid: 210.5,
  fullTank: true,
  missedBefore: false,
  ...more,
});
it("saves fuel once however often it is sent, and lets it raise the odometer", async () => {
  const bike = await addBike(1000);
  vi.advanceTimersByTime(1000);
  await store.handle(entry(bike, "fuel", "f"), "PUT", fill(1200));
  await store.handle(entry(bike, "fuel", "f"), "PUT", fill(1200));
  // This morning's, entered later.
  await store.handle(entry(bike, "fuel", "g"), "PUT", fill(1100));
  let s = await store.state();
  expect(s.fuel).toHaveLength(2);
  expect(s.motorcycles[0].currentMileage).toBe(1200);
  await store.handle(entry(bike, "fuel", "f"), "DELETE");
  s = await store.state();
  expect(s.motorcycles[0].currentMileage).toBe(1100);
  expect((await store.outbox()).at(-1)!.op.type).toBe("DELETE_FUEL");
  await expect(
    store.handle(entry(bike, "fuel", "h"), "PUT", fill(1, { litres: 0 })),
  ).rejects.toThrow("Litres");
  await store.handle("/motorcycles/" + bike.id, "DELETE");
  expect((await get<History>("/history")).fuel).toHaveLength(1);
});
it("does not lose fuel to a server that lacks it", async () => {
  const bike = await syncedPhone();
  void bike;
  const { id } = (await store.state()).motorcycles[0];
  await store.handle(`/motorcycles/${id}/fuel/f`, "PUT", fill(1200));
  const server = realServer(await store.state());
  await store.setMeta({ serverId: "", checkpoint: "" });
  await syncOnce(store, server.answer);
  server.records = { ...server.records, fuel: [] };
  await expect(syncOnce(store, server.answer)).rejects.toThrow("match");
  expect((await store.state()).fuel).toHaveLength(1);
});

it("saves a visit whole: several tasks, other work and one total", async () => {
  const bike = await addBike(1000),
    oil = await oilOf(bike),
    flush = (await store.state()).schedules.find(
      (x) => x.templateName === "Coolant Flush",
    )!,
    path = entry(bike, "visits", "v"),
    service = (id: string, scheduleId: string, cost?: number) => ({
      id,
      scheduleId,
      cost,
    });
  vi.advanceTimersByTime(1000);
  const body = visitWith("", 1500, {
    dateOfService: "2026-12-29",
    total: 900,
    services: [service("a", oil.id, 500), service("b", flush.id)],
    otherItems: [{ name: "Puncture repair", cost: 150 }],
  });
  await store.handle(path, "PUT", body);
  await store.handle(path, "PUT", body);
  let s = await store.state();
  expect(s.visits).toMatchObject([{ id: "v", total: 900 }]);
  expect(s.serviceLogs.map((l) => l.visitId)).toEqual(["v", "v"]);
  expect((await oilOf(bike)).nextDueMileage).toBe(3200);
  expect(s.motorcycles[0].currentMileage).toBe(1500);
  expect((await store.outbox()).at(-1)!.op.type).toBe("SAVE_VISIT");

  // Without one of its services, and with a total that is just the sum.
  await store.handle(path, "PUT", {
    ...body,
    total: 0.3,
    services: [service("b", flush.id, 0.1)],
    otherItems: [{ name: "Puncture repair", cost: 0.2 }],
  });
  s = await store.state();
  expect(s.visits[0].total).toBeNull();
  expect(s.serviceLogs.map((l) => l.id)).toEqual(["b"]);
  expect((await oilOf(bike)).nextDueMileage).toBe(2700);

  await store.handle(entry(bike, "visits", "w"), "PUT", {
    ...body,
    mileage: 1600,
    services: [],
  });
  s = await store.state();
  expect(s.motorcycles[0].currentMileage).toBe(1600);
  await store.handle(path, "DELETE");
  expect((await store.state()).serviceLogs).toEqual([]);
  await expect(
    store.handle(path, "PUT", { ...body, services: [], otherItems: [] }),
  ).rejects.toThrow("at least one task");
  await store.handle("/motorcycles/" + bike.id, "DELETE");
  expect((await get<History>("/history")).visits).toHaveLength(1);
});
/** The records of a phone app from before visits. */
const beforeVisits = async (...logs: Partial<ServiceLog>[]) => {
  const bike = await addBike(),
    log = await logOil(bike, 1100),
    old = new Store(memoryDb());
  await old.replaceWith({
    ...ids,
    ...(await store.state()),
    results: [],
    visits: [],
    serviceLogs: logs.map((l) => ({ ...log, visitId: undefined, ...l })),
  });
  await old.setMeta({ url: "u", token: "t", serverId: "s", checkpoint: "c" });
  return old;
};
it("groups services from before visits as the server does", async () => {
  const old = await beforeVisits(
    { id: "2", updatedAt: "2026-12-21T00:00:00Z" },
    { id: "1", updatedAt: "2026-12-20T00:00:00Z" },
    { id: "3", mileageAtService: 1200 },
    { id: "4", visitId: "theirs" },
  );
  await old.upgrade();
  await old.upgrade();
  const { visits, serviceLogs } = await old.state();
  expect(visits.map((v) => v.id).sort()).toEqual(["1", "3", "theirs"]);
  expect(visits.find((v) => v.id === "1")!.updatedAt).toBe(
    "2026-12-21T00:00:00Z",
  );
  expect(Object.fromEntries(serviceLogs.map((l) => [l.id, l.visitId]))).toEqual(
    { 1: "1", 2: "1", 3: "3", 4: "theirs" },
  );
});
it("syncs when the server grouped a pending change differently, but not when a visit's own content is missing", async () => {
  const old = await beforeVisits({ id: "2" });
  await old.upgrade();
  const state = await old.state(),
    grouped = realServer({
      ...state,
      visits: [{ ...state.visits[0], id: "other" }],
      serviceLogs: [{ ...state.serviceLogs[0], visitId: "other" }],
    });
  await old.setMeta({ serverId: "" });
  await syncOnce(old, grouped.answer);
  expect((await old.state()).visits.map((v) => v.id)).toEqual(["other"]);

  const [log] = (await old.state()).serviceLogs,
    path = `/motorcycles/${log.motorcycleId}/visits/other`;
  await old.handle(path, "PUT", same(log, { notes: "Mine" }));
  const synced = realServer(await old.state());
  await old.setMeta({ serverId: "" });
  await syncOnce(old, synced.answer);
  synced.records = { ...synced.records, visits: [] };
  await expect(syncOnce(old, synced.answer)).rejects.toThrow("match");
});
it("does not take a service added to a synced visit for one the server lost", async () => {
  const { bike, log, state } = await syncedPhone();
  vi.advanceTimersByTime(1000);
  const base = "?base=" + encodeURIComponent(log.updatedAt),
    more = same(log);
  more.services.push({ id: "new", scheduleId: log.scheduleId });
  await store.handle(entry(bike, "visits", log.visitId!) + base, "PUT", more);
  await store.setMeta({ serverId: "" });
  // Connecting looks first, before the change is sent.
  const seen: number[] = [],
    { answer } = realServer({
      ...state,
      readings: (await store.state()).readings,
    });
  await syncOnce(store, async (u, t, body) => {
    seen.push(body.ops.length);
    return body.ops.length
      ? reply(await store.state(), body.ops, { status: "APPLIED" })
      : answer(u, t, body);
  });
  expect(seen).toEqual([0, 2]);
});
