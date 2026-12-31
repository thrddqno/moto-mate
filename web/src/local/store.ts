import { ApiError } from "../api";
import { groupVisits } from "../display";
import { day, today } from "../format";
import type {
  CreateMotorcycleRequest,
  CreateScheduleRequest,
  CursorPageResponse,
  FuelFill,
  History,
  DashboardResponse,
  MaintenanceTemplate,
  Motorcycle,
  MotorcycleDetail,
  OdometerReading,
  SaveFuelRequest,
  SaveVisitRequest,
  Schedule,
  ServiceLog,
  ServiceVisit,
  UpdateMotorcycleRequest,
  UpdateNotificationSettingsRequest,
  UpdateScheduleRequest,
  UserProfile,
} from "../types";
import type { Db, Statement } from "./db";
import {
  dashboardItem,
  scheduleStatus,
  withLastDone,
  withNextDue,
  withOdometer,
} from "./rules";
import { systemTemplates } from "./templates";

export type Op = {
  id: string;
  type:
    | "CREATE_BIKE"
    | "UPDATE_BIKE"
    | "UPDATE_MILEAGE"
    | "DELETE_BIKE"
    | "CREATE_SCHEDULE"
    | "UPDATE_SCHEDULE"
    | "DELETE_SCHEDULE"
    | "CREATE_LOG"
    | "SAVE_LOG"
    | "DELETE_LOG"
    | "SAVE_READING"
    | "DELETE_READING"
    | "SAVE_FUEL"
    | "DELETE_FUEL"
    | "SAVE_VISIT"
    | "DELETE_VISIT"
    | "UPDATE_NOTIFICATION_SETTINGS";
  targetId?: string;
  bikeId?: string;
  occurredAt: string;
  body: unknown;
  scheduleIds?: Record<string, string>;
  /** For history entries: when the version this change was made from was last updated. */
  base?: string;
  /** The person saw the other version and chose this one. */
  force?: boolean;
  /** Kept on the phone: the server's version, when it asks which to keep. Null if deleted there. */
  conflict?: { current: Entry | null };
};
type Entry = ServiceLog | OdometerReading | FuelFill | ServiceVisit;
export type Snapshot = {
  results: {
    id: string;
    status: "APPLIED" | "SUPERSEDED" | "REJECTED" | "CONFLICT";
    message: string | null;
    current?: Entry | null;
  }[];
  motorcycles: Motorcycle[];
  schedules: Schedule[];
  serviceLogs: ServiceLog[];
  readings: OdometerReading[];
  fuel: FuelFill[];
  visits: ServiceVisit[];
  templates: MaintenanceTemplate[];
  profile: UserProfile;
  /** Records the snapshot leaves out because they were deleted. */
  deletedIds: string[];
  serverId: string;
  checkpoint: string;
  /** History of removed bikes. */
  removed?: History;
};
export type State = Omit<
  Snapshot,
  "results" | "deletedIds" | "serverId" | "checkpoint" | "removed"
> & { removed: History };
export type OutboxRow = { seq: number; op: Op; error: string | null };
type Kind =
  | "bike"
  | "schedule"
  | "log"
  | "reading"
  | "fuel"
  | "visit"
  | "template"
  | "profile"
  | "removed";

const defaultProfile: UserProfile = {
  email: "",
  displayName: "",
  unitPreference: "km",
  reminderDigestTime: "08:00:00",
  reminderThresholdDays: 7,
  reminderThresholdPercent: 10,
};
const nothing: History = {
  removedBikes: [],
  serviceLogs: [],
  readings: [],
  fuel: [],
  visits: [],
};
const put = (kind: Kind, id: string, data: unknown): Statement => ({
  statement: "INSERT OR REPLACE INTO records (kind, id, data) VALUES (?, ?, ?)",
  values: [kind, id, JSON.stringify(data)],
});
const drop = (kind: Kind, id: string): Statement => ({
  statement: "DELETE FROM records WHERE kind = ? AND id = ?",
  values: [kind, id],
});
const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt);
/** Never earlier than the version being edited, so a phone clock running behind the server cannot lose the edit. */
const editTime = (previous?: string) =>
  previous && Date.parse(previous) >= Date.now()
    ? previous
    : new Date().toISOString();
const missing = (what: string) => new ApiError(what + " not found", 404);

function check(ok: boolean, message: string) {
  if (!ok) throw new ApiError(message, 400);
}
const checkMileage = (v: unknown) =>
  check(
    Number.isInteger(v) && (v as number) >= 0 && (v as number) < 2 ** 31,
    "The odometer must be a whole number of 0 or more",
  );
const checkDate = (v: unknown) => {
  check(!!v, "The date is required");
  check((v as string) <= today(), "The date can't be in the future");
};
/** The bike with its odometer, and the touched tasks with their due points, worked out from the changed entries. */
function settled(
  s: State,
  bikeId: string,
  scheduleIds: string[],
  at: string,
): State {
  return {
    ...s,
    motorcycles: s.motorcycles.map((b) =>
      b.id === bikeId
        ? withOdometer(b, s.readings, s.serviceLogs, s.fuel, s.visits)
        : b,
    ),
    schedules: s.schedules.map((x) =>
      scheduleIds.includes(x.id)
        ? withLastDone({ ...x, updatedAt: at }, s.serviceLogs)
        : x,
    ),
  };
}
/** Tasks that started counting from a mistyped reading follow its correction, as in OdometerService. */
function movedStart(s: State, bikeId: string, from: number, to: number): State {
  if (from === to) return s;
  return {
    ...s,
    motorcycles: s.motorcycles.map((b) =>
      b.id === bikeId && b.initialMileage === from
        ? { ...b, initialMileage: to }
        : b,
    ),
    schedules: s.schedules.map((x) =>
      x.motorcycleId === bikeId && x.startMileage === from
        ? withLastDone({ ...x, startMileage: to }, s.serviceLogs)
        : x,
    ),
  };
}
const without = <T extends { id: string }>(list: T[], id: string) =>
  list.filter((x) => x.id !== id);
/** The writes that turn one state into the other. */
function difference(before: State, after: State): Statement[] {
  return (
    [
      ["bike", "motorcycles"],
      ["schedule", "schedules"],
      ["log", "serviceLogs"],
      ["reading", "readings"],
      ["fuel", "fuel"],
      ["visit", "visits"],
    ] as const
  ).flatMap(([kind, list]) => {
    const old = new Map<string, unknown>(before[list].map((x) => [x.id, x])),
      kept = new Set(after[list].map((x) => x.id));
    return [
      ...after[list]
        .filter((x) => old.get(x.id) !== x)
        .map((x) => put(kind, x.id, x)),
      ...before[list]
        .filter((x) => !kept.has(x.id))
        .map((x) => drop(kind, x.id)),
    ];
  });
}
/** The server's column sizes, checked now rather than failing at the next sync. */
function checkBike(b: UpdateMotorcycleRequest) {
  check(!!b.name?.trim(), "Name is required");
  check(b.name.length <= 255, "Name is too long");
  for (const [label, value, max] of [
    ["Make", b.make, 100],
    ["Model", b.model, 100],
    ["Plate", b.licensePlate, 50],
    ["VIN", b.vin, 50],
  ] as const)
    check(
      (value ?? "").length <= max,
      `${label} is limited to ${max} characters`,
    );
}

const metaStatements = (values: Record<string, string>): Statement[] =>
  Object.entries(values).map(([key, value]) => ({
    statement: "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
    values: [key, value],
  }));
const replaceRecords = (
  s: Omit<State, "removed"> & Pick<Snapshot, "removed">,
): Statement[] => [
  { statement: "DELETE FROM records", values: [] },
  ...s.motorcycles.map((x) => put("bike", x.id, x)),
  ...s.schedules.map((x) => put("schedule", x.id, x)),
  ...s.serviceLogs.map((x) => put("log", x.id, x)),
  ...s.readings.map((x) => put("reading", x.id, x)),
  ...s.fuel.map((x) => put("fuel", x.id, x)),
  ...s.visits.map((x) => put("visit", x.id, x)),
  ...s.templates.map((x) => put("template", x.id, x)),
  put("profile", "me", s.profile),
  put("removed", "all", s.removed ?? nothing),
];
export type SavedCopy = { at: string; state: State };

const kinds = [
  ["motorcycles", "bike"],
  ["schedules", "task"],
  ["serviceLogs", "service"],
  ["readings", "odometer reading"],
  ["fuel", "fill-up"],
  ["visits", "visit"],
] as const;
type Kinds = (typeof kinds)[number][0];
type Found = { kind: Kinds; id: string };
export type Unmatched = {
  missing: Found[];
  older: Found[];
  /** Only on the server. Harmless, unless the server went back in time and these were deleted since. */
  extra: Found[];
};
/** "1 bike, 18 tasks" */
export const describe = (found: Found[]) =>
  kinds
    .flatMap(([kind, word]) => {
      const n = found.filter((f) => f.kind === kind).length;
      return n ? [n + " " + word + (n === 1 ? "" : "s")] : [];
    })
    .join(", ");
/** Its services are compared by themselves, and the server may have grouped them differently. */
const holdsMore = (v: ServiceVisit) =>
  v.total != null || !!v.notes || v.otherItems.length > 0;
/** Records on this phone that taking the snapshot would lose, or turn back to an older version. */
export function unmatched(
  s: State,
  outbox: OutboxRow[],
  snapshot: Snapshot,
): Unmatched {
  const servicesOf = (op: Op) =>
      (op.body as Partial<SaveVisitRequest> | null)?.services ?? [],
    enteredAt = new Map(s.serviceLogs.map((l) => [l.id, l.createdAt]));
  // Changes still in the outbox explain a difference, and keep their content there.
  const created = outbox
      .filter(
        ({ op }) =>
          op.type.startsWith("CREATE_") ||
          (op.type.startsWith("SAVE_") && !op.base),
      )
      .flatMap(({ op }) => [
        op.targetId,
        ...Object.values(op.scheduleIds ?? {}),
      ])
      .concat(
        // Added by this change, unlike others in the same visit.
        outbox.flatMap(({ op }) =>
          servicesOf(op)
            .map((x) => x.id)
            .filter((id) => enteredAt.get(id) === op.occurredAt),
        ),
      ),
    expected = new Set([...snapshot.deletedIds, ...created]),
    changed = new Set([
      ...created,
      ...outbox.flatMap(({ op }) => [
        op.targetId,
        op.bikeId,
        (op.body as { scheduleId?: string } | null)?.scheduleId,
        ...servicesOf(op).flatMap((x) => [x.id, x.scheduleId]),
      ]),
    ]);
  const missing: Found[] = [],
    older: Found[] = [],
    extra: Found[] = [];
  for (const [kind] of kinds) {
    const counted = (x: { id: string }) =>
      kind !== "visits" || holdsMore(x as ServiceVisit);
    const theirs = new Map(
      snapshot[kind].map((x) => [x.id, x as { updatedAt?: string }]),
    );
    for (const mine of s[kind] as { id: string; updatedAt?: string }[]) {
      if (expected.has(mine.id) || !counted(mine)) continue;
      const other = theirs.get(mine.id);
      if (!other) missing.push({ kind, id: mine.id });
      else if (
        !changed.has(mine.id) &&
        mine.updatedAt &&
        other.updatedAt &&
        Date.parse(mine.updatedAt) > Date.parse(other.updatedAt)
      )
        older.push({ kind, id: mine.id });
    }
    const ours = new Set(s[kind].map((x) => x.id));
    for (const { id } of snapshot[kind].filter(counted))
      if (!ours.has(id) && !changed.has(id)) extra.push({ kind, id });
  }
  return { missing, older, extra };
}
export class MismatchError extends Error {
  lost: Unmatched;
  constructor(lost: Unmatched) {
    super("This server doesn't match your phone. Nothing was changed.");
    this.lost = lost;
  }
}

export class Store {
  private db: Db;
  private queue: Promise<unknown> = Promise.resolve();
  /** Called after each saved change. */
  onChange: () => void = () => {};
  constructor(db: Db) {
    this.db = db;
  }
  /** Runs changes one at a time, so none works from stale records. */
  exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  async state(): Promise<State> {
    const rows = await this.db.query<{ kind: Kind; data: string }>(
      "SELECT kind, data FROM records",
    );
    const of = <T>(kind: Kind) =>
      rows.filter((r) => r.kind === kind).map((r) => JSON.parse(r.data) as T);
    const templates = of<MaintenanceTemplate>("template");
    return {
      motorcycles: of<Motorcycle>("bike").sort(newestFirst),
      schedules: of<Schedule>("schedule").sort(newestFirst),
      serviceLogs: of<ServiceLog>("log").sort(newestFirst),
      readings: of<OdometerReading>("reading").sort(newestFirst),
      fuel: of<FuelFill>("fuel").sort(newestFirst),
      visits: of<ServiceVisit>("visit").sort(newestFirst),
      templates: templates.length ? templates : systemTemplates,
      profile: of<UserProfile>("profile")[0] ?? defaultProfile,
      // Saved before fuel or visits existed, it has no list of them.
      removed: { ...nothing, ...of<History>("removed")[0] },
    };
  }
  async outbox(): Promise<OutboxRow[]> {
    const rows = await this.db.query<{
      seq: number;
      op: string;
      error: string | null;
    }>("SELECT seq, op, error FROM outbox ORDER BY seq");
    return rows.map((r) => ({ ...r, op: JSON.parse(r.op) as Op }));
  }
  discard(seq: number) {
    return this.exclusive(() =>
      this.db.write([
        { statement: "DELETE FROM outbox WHERE seq = ?", values: [seq] },
      ]),
    );
  }
  /** Sends a conflicting change again, now as the version to keep. */
  async insist(seq: number) {
    await this.exclusive(async () => {
      const row = (await this.outbox()).find((r) => r.seq === seq);
      if (!row) return;
      const { conflict, ...op } = row.op;
      void conflict;
      await this.db.write([
        { statement: "DELETE FROM outbox WHERE seq = ?", values: [seq] },
        {
          statement: "INSERT INTO outbox (op) VALUES (?)",
          values: [
            JSON.stringify({
              ...op,
              id: crypto.randomUUID(),
              occurredAt: new Date().toISOString(),
              force: true,
            } satisfies Op),
          ],
        },
      ]);
    });
    this.onChange();
  }
  /** Once each, for records saved by an earlier version. The server's migrations do the same. */
  upgrade() {
    return this.exclusive(async () => {
      await this.addReadings();
      await this.addVisits();
    });
  }
  /** For services saved one by one. */
  private async addVisits() {
    if ((await this.meta()).visits) return;
    const { serviceLogs } = await this.state(),
      groups = new Map(
        groupVisits(serviceLogs.filter((l) => !l.visitId)).map((logs) => [
          logs.map((l) => l.id).sort()[0],
          logs,
        ]),
      );
    // An earlier version kept the server's visit IDs, but not the visits.
    for (const l of serviceLogs)
      if (l.visitId)
        groups.set(l.visitId, [...(groups.get(l.visitId) ?? []), l]);
    await this.db.write([
      ...[...groups].flatMap(([id, logs]) => {
        const [first] = logs,
          sorted = (key: "createdAt" | "updatedAt") =>
            logs.map((l) => l[key]).sort();
        return [
          put("visit", id, {
            id,
            motorcycleId: first.motorcycleId,
            dateOfService: first.dateOfService,
            mileage: first.mileageAtService,
            total: null,
            notes: null,
            otherItems: [],
            createdAt: sorted("createdAt")[0],
            updatedAt: sorted("updatedAt").at(-1)!,
          } satisfies ServiceVisit),
          ...logs.map((l) => put("log", l.id, { ...l, visitId: id })),
        ];
      }),
      ...metaStatements({ visits: "1" }),
    ]);
  }
  private async addReadings() {
    if ((await this.meta()).readings) return;
    const s = await this.state();
    await this.db.write([
      ...s.motorcycles
        .filter((b) => !s.readings.some((r) => r.motorcycleId === b.id))
        .map((b) => {
          const logs = s.serviceLogs.filter((l) => l.motorcycleId === b.id),
            last = (a: string, b: string) => (a > b ? a : b);
          return put("reading", b.id, {
            id: b.id,
            motorcycleId: b.id,
            mileage: b.currentMileage,
            dateRead: logs
              .map((l) => l.dateOfService)
              .reduce(last, day(b.updatedAt)),
            source: "IMPORTED",
            createdAt: logs.map((l) => l.createdAt).reduce(last, b.updatedAt),
            updatedAt: b.updatedAt,
          } satisfies OdometerReading);
        }),
      ...s.schedules
        .filter(
          (x) =>
            x.startDate === undefined &&
            !s.serviceLogs.some((l) => l.scheduleId === x.id),
        )
        .map((x) =>
          put("schedule", x.id, {
            ...x,
            startMileage: x.lastServiceMileage,
            startDate: x.lastServiceDate,
          }),
        ),
      ...metaStatements({ readings: "1" }),
    ]);
  }
  async meta(): Promise<Record<string, string>> {
    const rows = await this.db.query<{ key: string; value: string }>(
      "SELECT key, value FROM meta",
    );
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
  setMeta(values: Record<string, string>) {
    return this.db.write(metaStatements(values));
  }

  /**
   * Settles the changes the server answered. Its records replace ours only when nothing newer is waiting;
   * otherwise they would hide a change made while the request was in flight.
   * @returns whether changes are still waiting to be sent
   */
  acknowledge(snapshot: Snapshot): Promise<boolean> {
    return this.exclusive(async () => {
      const lost = unmatched(await this.state(), await this.outbox(), snapshot);
      if (lost.missing.length) throw new MismatchError(lost);
      const results = new Map(snapshot.results.map((r) => [r.id, r]));
      const statements: Statement[] = [];
      let waiting = false;
      for (const row of await this.outbox()) {
        if (row.error) continue;
        const result = results.get(row.op.id);
        if (!result) waiting = true;
        else if (result.status === "REJECTED")
          statements.push({
            statement: "UPDATE outbox SET error = ? WHERE seq = ?",
            values: [result.message || "Refused by the server", row.seq],
          });
        else if (result.status === "CONFLICT")
          statements.push({
            statement: "UPDATE outbox SET op = ?, error = ? WHERE seq = ?",
            values: [
              JSON.stringify({
                ...row.op,
                conflict: { current: result.current ?? null },
              }),
              result.message || "Changed on another device",
              row.seq,
            ],
          });
        else
          statements.push({
            statement: "DELETE FROM outbox WHERE seq = ?",
            values: [row.seq],
          });
      }
      if (!waiting) statements.push(...replaceRecords(snapshot));
      await this.db.write(statements);
      return waiting;
    });
  }
  /** Gives up this phone's records and waiting changes, after keeping a copy of them. */
  replaceWith(snapshot: Snapshot) {
    return this.exclusive(async () => {
      const copy: SavedCopy = {
        at: new Date().toISOString(),
        state: await this.state(),
      };
      await this.db.write([
        ...metaStatements({ savedCopy: JSON.stringify(copy) }),
        // Refused changes stay listed until someone discards them.
        { statement: "DELETE FROM outbox WHERE error IS NULL", values: [] },
        ...replaceRecords(snapshot),
      ]);
    });
  }

  /** Answers the same paths as the backend's /api/v1. */
  async handle(path: string, method: string, body?: unknown): Promise<unknown> {
    const url = new URL(path, "http://local"),
      parts = url.pathname.split("/").slice(1);
    if (method === "GET") return this.read(parts, url.searchParams);
    const result = await this.exclusive(() =>
      // Same as going over the wire: undefined fields disappear.
      this.change(
        parts,
        method,
        JSON.parse(JSON.stringify(body ?? {})),
        url.searchParams,
      ),
    );
    this.onChange();
    return result;
  }

  private async read(parts: string[], query: URLSearchParams) {
    const s = await this.state(),
      [root, id, sub] = parts;
    if (root === "auth" && id === "session") return { email: s.profile.email };
    if (root === "users") return s.profile;
    if (root === "templates") return page(s.templates, query);
    if (root === "dashboard") return dashboard(s);
    if (root === "history")
      return {
        removedBikes: s.removed.removedBikes,
        serviceLogs: [...s.serviceLogs, ...s.removed.serviceLogs],
        readings: [...s.readings, ...s.removed.readings],
        fuel: [...s.fuel, ...s.removed.fuel],
        visits: [...s.visits, ...s.removed.visits],
      } satisfies History;
    if (root === "service-logs") {
      const bike = query.get("motorcycleId"),
        task = query.get("templateName")?.trim().toLowerCase();
      return page(
        s.serviceLogs.filter(
          (l) =>
            (!bike || l.motorcycleId === bike) &&
            (!task || l.templateName.toLowerCase().includes(task)),
        ),
        query,
      );
    }
    if (root === "motorcycles") {
      if (!id) return page(s.motorcycles, query);
      const bike = s.motorcycles.find((b) => b.id === id);
      if (!bike) throw missing("Motorcycle");
      if (sub === "detail") return detail(s, bike);
      if (sub === "readings")
        return s.readings
          .filter((r) => r.motorcycleId === id)
          .sort((a, b) => b.dateRead.localeCompare(a.dateRead));
      if (sub === "schedules")
        return page(
          s.schedules.filter((x) => x.motorcycleId === id),
          query,
        );
    }
    throw new ApiError("Not available on the phone", 404);
  }

  private async change(
    parts: string[],
    method: string,
    body: unknown,
    query: URLSearchParams,
  ) {
    const s = await this.state(),
      [root, bikeId, sub, childId] = parts,
      route = [method, root, sub].filter(Boolean).join(" ");
    const save = async (
      op: Omit<Op, "id" | "body">,
      records: Statement[],
      sent: unknown = body,
    ): Promise<void> => {
      const full: Op = { id: crypto.randomUUID(), body: sent, ...op };
      await this.db.write([
        ...records,
        {
          statement: "INSERT INTO outbox (op) VALUES (?)",
          values: [JSON.stringify(full)],
        },
      ]);
    };

    if (route === "PUT users notification-settings") {
      const profile = {
        ...s.profile,
        ...(body as UpdateNotificationSettingsRequest),
      };
      await save(
        {
          type: "UPDATE_NOTIFICATION_SETTINGS",
          occurredAt: new Date().toISOString(),
        },
        [put("profile", "me", profile)],
      );
      return profile;
    }
    if (route === "POST motorcycles") return createBike(s, body, save);

    const bike = s.motorcycles.find((b) => b.id === bikeId);
    if (!bike) throw missing("Motorcycle");
    if (route === "PUT motorcycles") {
      const b = body as UpdateMotorcycleRequest,
        at = editTime(bike.updatedAt);
      checkBike(b);
      const next: Motorcycle = {
        ...bike,
        name: b.name,
        make: b.make as string,
        model: b.model as string,
        year: b.year as number,
        licensePlate: b.licensePlate ?? null,
        vin: b.vin ?? null,
        notes: b.notes ?? null,
        isActive: b.isActive ?? bike.isActive,
        updatedAt: at,
      };
      await save({ type: "UPDATE_BIKE", targetId: bike.id, occurredAt: at }, [
        put("bike", bike.id, next),
      ]);
      return next;
    }
    if (route === "PATCH motorcycles mileage") {
      await this.change(
        ["motorcycles", bikeId, "readings"],
        "POST",
        { mileage: (body as { mileage: number }).mileage, dateRead: today() },
        query,
      );
      return (await this.state()).motorcycles.find((b) => b.id === bikeId);
    }
    if (sub === "visits" || sub === "readings" || sub === "fuel") {
      const id = childId ?? crypto.randomUUID(),
        noun = (
          { visits: "VISIT", readings: "READING", fuel: "FUEL" } as const
        )[sub],
        old = (s[sub] as Entry[]).find((x) => x.id === id),
        base = query.get("base") ?? undefined,
        force = query.get("force") === "true" || undefined,
        at = editTime(old?.updatedAt),
        op = { targetId: id, bikeId: bike.id, occurredAt: at, base, force };
      if (method === "DELETE") {
        if (!old) return null;
        if (!force && base && Date.parse(old.updatedAt) > Date.parse(base))
          throw new ApiError("This entry was changed on another device", 409);
        const inside = (l: ServiceLog) => sub === "visits" && l.visitId === id;
        const next = settled(
          {
            ...s,
            [sub]: without(s[sub] as Entry[], id),
            serviceLogs: s.serviceLogs.filter((l) => !inside(l)),
          },
          bike.id,
          s.serviceLogs.filter(inside).map((l) => l.scheduleId),
          at,
        );
        await save(
          { ...op, type: `DELETE_${noun}` as const },
          difference(s, next),
        );
        return null;
      }
      if (!old && base && !force)
        throw new ApiError("This entry was deleted on another device", 409);
      if (sub === "visits") {
        const b = body as SaveVisitRequest,
          before = s.serviceLogs.filter((l) => l.visitId === id),
          costs = [...b.services, ...b.otherItems].flatMap((x) =>
            x.cost == null ? [] : [x.cost],
          );
        checkMileage(b.mileage);
        checkDate(b.dateOfService);
        check(
          b.services.length + b.otherItems.length > 0,
          "Choose at least one task, or name the other work",
        );
        check(
          b.otherItems.every((o) => o.name.trim() && o.name.length <= 255),
          "Name the other work in 255 characters or fewer",
        );
        check(
          [b.total ?? 0, ...costs].every((c) => c >= 0 && c < 1e8),
          "Costs must be 0 or more",
        );
        const logs = b.services.map((x): ServiceLog => {
          const had = s.serviceLogs.find((l) => l.id === x.id),
            // An old service can be corrected after its task was removed.
            task =
              s.schedules.find(
                (y) => y.id === x.scheduleId && y.motorcycleId === bike.id,
              ) ??
              (had?.scheduleId === x.scheduleId && had);
          if (!task) throw missing("Schedule");
          return {
            id: x.id,
            visitId: id,
            scheduleId: x.scheduleId,
            motorcycleId: bike.id,
            templateId: task.templateId,
            templateName: task.templateName,
            mileageAtService: b.mileage,
            dateOfService: b.dateOfService,
            cost: x.cost ?? null,
            notes: x.notes ?? null,
            createdAt: had?.createdAt ?? at,
            updatedAt: at,
          };
        });
        const cents = (v: number) => Math.round(v * 100),
          sum = cents(costs.reduce((x, y) => x + y, 0)),
          same = costs.length && b.total != null && cents(b.total) === sum,
          visit: ServiceVisit = {
            id,
            motorcycleId: bike.id,
            dateOfService: b.dateOfService,
            mileage: b.mileage,
            total: same ? null : (b.total ?? null),
            notes: b.notes ?? null,
            otherItems: b.otherItems.map((o) => ({
              name: o.name,
              cost: o.cost ?? null,
              notes: o.notes ?? null,
            })),
            createdAt: old?.createdAt ?? at,
            updatedAt: at,
          },
          listed = new Set(logs.map((l) => l.id));
        const next = settled(
          {
            ...s,
            visits: [...without(s.visits, id), visit],
            serviceLogs: [
              ...s.serviceLogs.filter(
                (l) => l.visitId !== id && !listed.has(l.id),
              ),
              ...logs,
            ],
          },
          bike.id,
          [...before, ...logs].map((l) => l.scheduleId),
          at,
        );
        await save({ ...op, type: "SAVE_VISIT" }, difference(s, next));
        return visit;
      }
      if (sub === "fuel") {
        const b = body as SaveFuelRequest;
        checkMileage(b.mileage);
        checkDate(b.dateFilled);
        check(b.litres > 0 && b.litres < 10000, "Litres must be more than 0");
        check(b.paid == null || b.paid >= 0, "Paid must be 0 or more");
        const fill: FuelFill = {
          id,
          motorcycleId: bike.id,
          mileage: b.mileage,
          dateFilled: b.dateFilled,
          litres: b.litres,
          paid: b.paid ?? null,
          fullTank: b.fullTank,
          missedBefore: b.missedBefore,
          notes: b.notes ?? null,
          createdAt: old?.createdAt ?? at,
          updatedAt: at,
        };
        const next = settled(
          { ...s, fuel: [...without(s.fuel, id), fill] },
          bike.id,
          [],
          at,
        );
        await save({ ...op, type: "SAVE_FUEL" }, difference(s, next));
        return fill;
      }
      const b = body as { mileage: number; dateRead: string },
        before = old as OdometerReading | undefined;
      checkMileage(b.mileage);
      checkDate(b.dateRead);
      const reading: OdometerReading = {
        id,
        motorcycleId: bike.id,
        mileage: b.mileage,
        dateRead: b.dateRead,
        source: before?.source === "STARTING" ? "STARTING" : "STANDALONE",
        createdAt: old?.createdAt ?? at,
        updatedAt: at,
      };
      const next = settled(
        movedStart(
          { ...s, readings: [...without(s.readings, id), reading] },
          bike.id,
          before?.mileage ?? b.mileage,
          b.mileage,
        ),
        bike.id,
        [],
        at,
      );
      await save({ ...op, type: "SAVE_READING" }, difference(s, next));
      return reading;
    }
    if (route === "DELETE motorcycles") {
      const own = (x: { motorcycleId: string }) => x.motorcycleId === bike.id;
      await save(
        {
          type: "DELETE_BIKE",
          targetId: bike.id,
          occurredAt: editTime(bike.updatedAt),
        },
        [
          drop("bike", bike.id),
          ...s.schedules.filter(own).map((x) => drop("schedule", x.id)),
          ...s.serviceLogs.filter(own).map((x) => drop("log", x.id)),
          ...s.readings.filter(own).map((x) => drop("reading", x.id)),
          ...s.fuel.filter(own).map((x) => drop("fuel", x.id)),
          ...s.visits.filter(own).map((x) => drop("visit", x.id)),
          put("removed", "all", {
            removedBikes: [bike, ...s.removed.removedBikes],
            serviceLogs: [
              ...s.serviceLogs.filter(own),
              ...s.removed.serviceLogs,
            ],
            readings: [...s.readings.filter(own), ...s.removed.readings],
            fuel: [...s.fuel.filter(own), ...s.removed.fuel],
            visits: [...s.visits.filter(own), ...s.removed.visits],
          } satisfies History),
        ],
      );
      return null;
    }
    if (route === "POST motorcycles schedules") {
      const b = body as CreateScheduleRequest,
        template = s.templates.find((t) => t.id === b.templateId);
      if (!template) throw missing("Template");
      const next = newSchedule(crypto.randomUUID(), bike, template, {
        intervalType: b.intervalType,
        intervalMileage: b.intervalMileage ?? null,
        intervalDays: b.intervalDays ?? null,
        at: new Date().toISOString(),
      });
      await save(
        {
          type: "CREATE_SCHEDULE",
          targetId: next.id,
          bikeId: bike.id,
          occurredAt: next.createdAt,
        },
        [put("schedule", next.id, next)],
      );
      return next;
    }
    const schedule = s.schedules.find((x) => x.id === childId);
    if (sub === "schedules" && !schedule) throw missing("Schedule");
    if (schedule && route === "PUT motorcycles schedules") {
      const b = body as UpdateScheduleRequest,
        at = editTime(schedule.updatedAt);
      const next = withNextDue({
        ...schedule,
        intervalType: b.intervalType ?? schedule.intervalType,
        intervalMileage: b.intervalMileage ?? schedule.intervalMileage,
        intervalDays: b.intervalDays ?? schedule.intervalDays,
        isActive: b.isActive ?? schedule.isActive,
        updatedAt: at,
      });
      await save(
        { type: "UPDATE_SCHEDULE", targetId: schedule.id, occurredAt: at },
        [put("schedule", schedule.id, next)],
      );
      return next;
    }
    if (schedule && route === "DELETE motorcycles schedules") {
      await save(
        {
          type: "DELETE_SCHEDULE",
          targetId: schedule.id,
          occurredAt: editTime(schedule.updatedAt),
        },
        [drop("schedule", schedule.id)],
      );
      return null;
    }
    throw new ApiError("Not available on the phone", 404);
  }
}

async function createBike(
  s: State,
  body: unknown,
  save: (op: Omit<Op, "id" | "body">, records: Statement[]) => Promise<void>,
) {
  const b = body as CreateMotorcycleRequest,
    at = new Date().toISOString();
  checkBike(b);
  checkMileage(b.currentMileage);
  const bike: Motorcycle = {
    id: crypto.randomUUID(),
    name: b.name,
    make: b.make,
    model: b.model,
    year: b.year as number,
    licensePlate: b.licensePlate ?? null,
    vin: b.vin ?? null,
    notes: b.notes ?? null,
    initialMileage: b.currentMileage,
    currentMileage: b.currentMileage,
    isActive: true,
    imageUrl: null,
    createdAt: at,
    updatedAt: at,
  };
  const schedules = s.templates
    .filter((t) => t.isSystem)
    .map((t) =>
      newSchedule(crypto.randomUUID(), bike, t, {
        intervalType:
          t.defaultIntervalMileage != null && t.defaultIntervalDays != null
            ? "BOTH"
            : t.defaultIntervalMileage != null
              ? "MILEAGE"
              : "DATE",
        intervalMileage: t.defaultIntervalMileage,
        intervalDays: t.defaultIntervalDays,
        at,
      }),
    );
  await save(
    {
      type: "CREATE_BIKE",
      targetId: bike.id,
      occurredAt: at,
      scheduleIds: Object.fromEntries(
        schedules.map((x) => [x.templateId, x.id]),
      ),
    },
    [
      put("bike", bike.id, bike),
      put("reading", bike.id, {
        id: bike.id,
        motorcycleId: bike.id,
        mileage: bike.currentMileage,
        dateRead: today(),
        source: "STARTING",
        createdAt: at,
        updatedAt: at,
      } satisfies OdometerReading),
      ...schedules.map((x) => put("schedule", x.id, x)),
    ],
  );
  return bike;
}
function newSchedule(
  id: string,
  bike: Motorcycle,
  template: MaintenanceTemplate,
  {
    at,
    ...interval
  }: Pick<Schedule, "intervalType" | "intervalMileage" | "intervalDays"> & {
    at: string;
  },
): Schedule {
  return withNextDue({
    id,
    motorcycleId: bike.id,
    templateId: template.id,
    templateName: template.name,
    ...interval,
    lastServiceMileage: bike.currentMileage,
    lastServiceDate: today(),
    startMileage: bike.currentMileage,
    startDate: today(),
    nextDueMileage: null,
    nextDueDate: null,
    isActive: true,
    createdAt: at,
    updatedAt: at,
  });
}
function page<T>(items: T[], query: URLSearchParams): CursorPageResponse<T> {
  const size = Number(query.get("size")) || 20,
    start = Number(query.get("cursor")) || 0,
    end = start + size;
  return {
    content: items.slice(start, end),
    nextCursor: end < items.length ? String(end) : null,
    hasMore: end < items.length,
    pageSize: size,
  };
}
function dashboard(s: State): DashboardResponse {
  const bikes = new Map(
      s.motorcycles.filter((b) => b.isActive).map((b) => [b.id, b]),
    ),
    items = s.schedules.flatMap((x) => {
      const bike = bikes.get(x.motorcycleId);
      return bike && x.isActive
        ? [
            dashboardItem(
              x,
              bike,
              s.templates.find((t) => t.id === x.templateId),
              today(),
              s.profile,
            ),
          ]
        : [];
    });
  return {
    totalBikes: bikes.size,
    totalActiveSchedules: items.length,
    overdue: items.filter((i) => i.status === "OVERDUE"),
    dueSoon: items.filter((i) => i.status === "DUE_SOON"),
    upcoming: items.filter((i) => i.status === "UPCOMING"),
  };
}
function detail(s: State, bike: Motorcycle): MotorcycleDetail {
  const schedules = s.schedules.filter((x) => x.motorcycleId === bike.id),
    statuses = schedules
      .filter((x) => x.isActive)
      .map((x) => scheduleStatus(x, bike, s.profile, today())),
    count = (status: string) => statuses.filter((x) => x === status).length;
  return {
    ...bike,
    schedules,
    recentServiceLogs: s.serviceLogs
      .filter((l) => l.motorcycleId === bike.id)
      .sort((a, b) => b.dateOfService.localeCompare(a.dateOfService))
      .slice(0, 10),
    totalSchedules: schedules.length,
    overdueCount: count("OVERDUE"),
    dueSoonCount: count("DUE_SOON"),
    upcomingCount: count("UPCOMING"),
  };
}
