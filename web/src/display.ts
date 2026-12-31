import { date, number } from "./format";
import type { DashboardItem, History, OtherItem, ServiceLog } from "./types";
export const used = (remaining: number, interval: number) =>
  interval > 0 ? Math.max(0, Math.min(1, 1 - remaining / interval)) : 0;
export const statusColor = (s: string) =>
  s === "OVERDUE"
    ? "var(--overdue)"
    : s === "DUE_SOON"
      ? "var(--soon)"
      : "var(--track)";
/** Services from before visits, as they were shown then. */
export const groupVisits = (logs: ServiceLog[]) => {
  const groups = new Map<string, ServiceLog[]>();
  logs.forEach((l) => {
    const key = [l.motorcycleId, l.dateOfService, l.mileageAtService].join("|");
    groups.set(key, [...(groups.get(key) || []), l]);
  });
  return [...groups.values()].sort((a, b) =>
    b[0].dateOfService.localeCompare(a[0].dateOfService),
  );
};
/** What was done to a bike at one time. */
export type Visit = {
  id: string;
  motorcycleId: string;
  date: string;
  enteredAt: string;
  mileage: number;
  /** What was paid, or null when that was not recorded. */
  total: number | null;
  /** Part of the total that no item accounts for. */
  notItemised: number;
  notes: string | null;
  logs: ServiceLog[];
  others: OtherItem[];
  /** Missing until services from before visits are saved as one. */
  updatedAt?: string;
};
export const sum = (costs: (number | null | undefined)[]) =>
  Math.round(costs.reduce<number>((a, c) => a + Number(c ?? 0), 0) * 100) / 100;
export function visitsOf(h: Pick<History, "visits" | "serviceLogs">): Visit[] {
  const inside = new Map<string, ServiceLog[]>(),
    known = new Set(h.visits.map((v) => v.id)),
    loose: ServiceLog[] = [];
  for (const l of h.serviceLogs)
    if (l.visitId && known.has(l.visitId))
      inside.set(l.visitId, [...(inside.get(l.visitId) ?? []), l]);
    else loose.push(l);
  const visit = (
    v: Omit<Visit, "total" | "notItemised">,
    total: number | null,
  ): Visit => {
    const costs = [...v.logs, ...v.others]
        .map((x) => x.cost)
        .filter((c) => c != null),
      items = costs.length ? sum(costs) : null;
    return {
      ...v,
      total: total ?? items,
      notItemised:
        total != null && items != null ? Math.max(0, sum([total, -items])) : 0,
    };
  };
  return [
    ...h.visits.map((v) =>
      visit(
        {
          id: v.id,
          motorcycleId: v.motorcycleId,
          date: v.dateOfService,
          enteredAt: v.createdAt,
          mileage: v.mileage,
          notes: v.notes,
          logs: inside.get(v.id) ?? [],
          others: v.otherItems,
          updatedAt: v.updatedAt,
        },
        v.total,
      ),
    ),
    ...groupVisits(loose).map((logs) =>
      visit(
        {
          id: logs[0].id,
          motorcycleId: logs[0].motorcycleId,
          date: logs[0].dateOfService,
          enteredAt: logs[0].createdAt,
          mileage: logs[0].mileageAtService,
          notes: null,
          logs,
          others: [],
        },
        null,
      ),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
/** "Engine Oil Change, Puncture repair" */
export const workText = (v: Visit) =>
  [...v.logs.map((l) => l.templateName), ...v.others.map((o) => o.name)].join(
    ", ",
  );
export const statuses = ["OVERDUE", "DUE_SOON", "UPCOMING"];
/** Kilometres and days, whichever runs out first leading. */
export function limits(i: DashboardItem) {
  return [
    {
      unit: "km",
      left: i.milesRemaining,
      interval: i.intervalMileage || 1,
      due:
        i.nextDueMileage != null
          ? "at " + number(i.nextDueMileage) + " km"
          : "",
    },
    {
      unit: "days",
      left: i.daysRemaining,
      interval: i.intervalDays || 1,
      due: i.nextDueDate ? date(i.nextDueDate) : "",
    },
  ]
    .flatMap(({ left, ...d }) => (left == null ? [] : [{ left, ...d }]))
    .sort((a, b) => a.left / a.interval - b.left / b.interval);
}
// shortcut: one riding pace for every bike, only to order km against days. Work it out per bike if the order looks wrong.
const kmPerDay = 20;
/** What is due first, then what comes up soonest. */
export const byUrgency = (a: DashboardItem, b: DashboardItem) => {
  const daysLeft = (i: DashboardItem) => {
    const [d] = limits(i);
    return d ? d.left / (d.unit === "km" ? kmPerDay : 1) : Number.MAX_VALUE;
  };
  return (
    statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
    daysLeft(a) - daysLeft(b)
  );
};
/** By the figure shown: what is due first, then kilometres left, then days left. */
export const byLeft = (a: DashboardItem, b: DashboardItem) => {
  const [x] = limits(a),
    [y] = limits(b);
  return (
    statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
    Number(!x) - Number(!y) ||
    (x && y
      ? Number(x.unit === "days") - Number(y.unit === "days") || x.left - y.left
      : 0)
  );
};
type Limit = ReturnType<typeof limits>[number];
/** "150 km over", "5 days left" or "Due today" */
export function leftText({ left, unit }: Pick<Limit, "left" | "unit">) {
  if (!left) return unit === "km" ? "Due now" : "Due today";
  const n = Math.abs(left);
  return (
    number(n) +
    " " +
    (unit === "days" && n === 1 ? "day" : unit) +
    (left < 0 ? " over" : " left")
  );
}
/** "Was due at 14,100 km" or "Due Jan 5, 2027 or at 60,000 km, whichever comes first" */
export function dueText(i: DashboardItem) {
  const due = limits(i).filter((d) => d.due);
  if (!due.length) return "No due point yet";
  return (
    (due[0].left < 0 ? "Was due " : "Due ") +
    due.map((d) => d.due).join(" or ") +
    (due.length > 1 && due[0].left >= 0 ? ", whichever comes first" : "")
  );
}
/** "5,000 km or 365 days" */
export const everyText = (s: {
  intervalType?: string;
  intervalMileage: number | null;
  intervalDays: number | null;
}) =>
  [
    s.intervalType !== "DATE" &&
      s.intervalMileage &&
      number(s.intervalMileage) + " km",
    s.intervalType !== "MILEAGE" &&
      s.intervalDays &&
      number(s.intervalDays) + (s.intervalDays === 1 ? " day" : " days"),
  ]
    .filter(Boolean)
    .join(" or ");
