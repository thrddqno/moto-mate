import { ApiError } from "../api";
import { today } from "../format";
import type {
  CreateMotorcycleRequest,
  CreateScheduleRequest,
  CreateServiceLogRequest,
  CursorPageResponse,
  DashboardResponse,
  MaintenanceTemplate,
  Motorcycle,
  MotorcycleDetail,
  Schedule,
  ServiceLog,
  UpdateMotorcycleRequest,
  UpdateNotificationSettingsRequest,
  UpdateScheduleRequest,
  UserProfile,
} from "../types";
import type { Db, Statement } from "./db";
import { dashboardItem, detailStatus, withNextDue } from "./rules";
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
    | "UPDATE_NOTIFICATION_SETTINGS";
  targetId?: string;
  bikeId?: string;
  occurredAt: string;
  body: unknown;
  scheduleIds?: Record<string, string>;
};
export type Snapshot = {
  results: {
    id: string;
    status: "APPLIED" | "SUPERSEDED" | "REJECTED";
    message: string | null;
  }[];
  motorcycles: Motorcycle[];
  schedules: Schedule[];
  serviceLogs: ServiceLog[];
  templates: MaintenanceTemplate[];
  profile: UserProfile;
};
export type State = Omit<Snapshot, "results">;
export type OutboxRow = { seq: number; op: Op; error: string | null };
type Kind = "bike" | "schedule" | "log" | "template" | "profile";

const defaultProfile: UserProfile = {
  email: "",
  displayName: "",
  unitPreference: "km",
  reminderDigestTime: "08:00:00",
  reminderThresholdDays: 7,
  reminderThresholdPercent: 10,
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
    "Mileage must be a whole number of 0 or more",
  );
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
      templates: templates.length ? templates : systemTemplates,
      profile: of<UserProfile>("profile")[0] ?? defaultProfile,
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
  async meta(): Promise<Record<string, string>> {
    const rows = await this.db.query<{ key: string; value: string }>(
      "SELECT key, value FROM meta",
    );
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
  setMeta(values: Record<string, string>) {
    return this.db.write(
      Object.entries(values).map(([key, value]) => ({
        statement: "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
        values: [key, value],
      })),
    );
  }

  /**
   * Settles the changes the server answered. Its records replace ours only when nothing newer is waiting;
   * otherwise they would hide a change made while the request was in flight.
   * @returns whether changes are still waiting to be sent
   */
  acknowledge(snapshot: Snapshot): Promise<boolean> {
    return this.exclusive(async () => {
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
        else
          statements.push({
            statement: "DELETE FROM outbox WHERE seq = ?",
            values: [row.seq],
          });
      }
      if (!waiting)
        statements.push(
          { statement: "DELETE FROM records", values: [] },
          ...snapshot.motorcycles.map((x) => put("bike", x.id, x)),
          ...snapshot.schedules.map((x) => put("schedule", x.id, x)),
          ...snapshot.serviceLogs.map((x) => put("log", x.id, x)),
          ...snapshot.templates.map((x) => put("template", x.id, x)),
          put("profile", "me", snapshot.profile),
        );
      await this.db.write(statements);
      return waiting;
    });
  }

  /** Answers the same paths as the backend's /api/v1. */
  async handle(path: string, method: string, body?: unknown): Promise<unknown> {
    const url = new URL(path, "http://local"),
      parts = url.pathname.split("/").slice(1);
    if (method === "GET") return this.read(parts, url.searchParams);
    const result = await this.exclusive(() =>
      // Same as going over the wire: undefined fields disappear.
      this.change(parts, method, JSON.parse(JSON.stringify(body ?? {}))),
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
      if (sub === "schedules")
        return page(
          s.schedules.filter((x) => x.motorcycleId === id),
          query,
        );
    }
    throw new ApiError("Not available on the phone", 404);
  }

  private async change(parts: string[], method: string, body: unknown) {
    const s = await this.state(),
      [root, bikeId, sub, childId] = parts,
      route = [method, root, sub].filter(Boolean).join(" ");
    const save = async (
      op: Omit<Op, "id" | "body">,
      records: Statement[],
    ): Promise<void> => {
      const full: Op = { id: crypto.randomUUID(), body, ...op };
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
      if (b.currentMileage != null) checkMileage(b.currentMileage);
      const next: Motorcycle = {
        ...bike,
        name: b.name,
        make: b.make as string,
        model: b.model as string,
        year: b.year as number,
        licensePlate: b.licensePlate ?? null,
        vin: b.vin ?? null,
        notes: b.notes ?? null,
        currentMileage: b.currentMileage ?? bike.currentMileage,
        isActive: b.isActive ?? bike.isActive,
        updatedAt: at,
      };
      await save({ type: "UPDATE_BIKE", targetId: bike.id, occurredAt: at }, [
        put("bike", bike.id, next),
      ]);
      return next;
    }
    if (route === "PATCH motorcycles mileage") {
      const { mileage } = body as { mileage: number },
        at = editTime(bike.updatedAt);
      checkMileage(mileage);
      const next = { ...bike, currentMileage: mileage, updatedAt: at };
      await save(
        { type: "UPDATE_MILEAGE", targetId: bike.id, occurredAt: at },
        [put("bike", bike.id, next)],
      );
      return next;
    }
    if (route === "DELETE motorcycles") {
      await save(
        {
          type: "DELETE_BIKE",
          targetId: bike.id,
          occurredAt: editTime(bike.updatedAt),
        },
        [
          drop("bike", bike.id),
          ...s.schedules
            .filter((x) => x.motorcycleId === bike.id)
            .map((x) => drop("schedule", x.id)),
          ...s.serviceLogs
            .filter((x) => x.motorcycleId === bike.id)
            .map((x) => drop("log", x.id)),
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
    if (route === "POST motorcycles logs") {
      const b = body as CreateServiceLogRequest,
        schedule = s.schedules.find(
          (x) => x.id === b.scheduleId && x.motorcycleId === bike.id,
        );
      if (!schedule) throw missing("Schedule");
      checkMileage(b.mileageAtService);
      check(!!b.dateOfService, "Date of service is required");
      const at = editTime(schedule.updatedAt);
      const log: ServiceLog = {
        id: crypto.randomUUID(),
        scheduleId: schedule.id,
        motorcycleId: bike.id,
        templateId: schedule.templateId,
        templateName: schedule.templateName,
        mileageAtService: b.mileageAtService,
        dateOfService: b.dateOfService,
        cost: b.cost ?? null,
        notes: b.notes ?? null,
        createdAt: at,
      };
      await save(
        {
          type: "CREATE_LOG",
          targetId: log.id,
          bikeId: bike.id,
          occurredAt: at,
        },
        [
          put("log", log.id, log),
          put(
            "schedule",
            schedule.id,
            withNextDue({
              ...schedule,
              lastServiceMileage: b.mileageAtService,
              lastServiceDate: b.dateOfService,
              updatedAt: at,
            }),
          ),
        ],
      );
      return log;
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
      .map((x) => detailStatus(x, bike, today())),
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
