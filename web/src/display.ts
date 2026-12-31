import { date, number } from "./format";
import type { DashboardItem, ServiceLog } from "./types";
export const used = (remaining: number, interval: number) =>
  interval > 0 ? Math.max(0, Math.min(1, 1 - remaining / interval)) : 0;
export const statusColor = (s: string) =>
  s === "OVERDUE"
    ? "var(--overdue)"
    : s === "DUE_SOON"
      ? "var(--soon)"
      : "var(--track)";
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
/** What was done to a bike on one day. */
export type Visit = {
  id: string;
  motorcycleId: string;
  date: string;
  mileage: number;
  /** Null when no cost was recorded. */
  total: number | null;
  logs: ServiceLog[];
};
export const visitsOf = (logs: ServiceLog[]): Visit[] =>
  groupVisits(logs).map((group) => {
    const [first] = group,
      costs = group.filter((l) => l.cost != null);
    return {
      id: first.id,
      motorcycleId: first.motorcycleId,
      date: first.dateOfService,
      mileage: first.mileageAtService,
      total: costs.length
        ? costs.reduce((sum, l) => sum + Number(l.cost), 0)
        : null,
      logs: group,
    };
  });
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
export const byUrgency = (a: DashboardItem, b: DashboardItem) => {
  const share = (i: DashboardItem) => {
    const [d] = limits(i);
    return d ? d.left / d.interval : Infinity;
  };
  return (
    statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
    share(a) - share(b)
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
