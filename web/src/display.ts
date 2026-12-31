import { date, number } from "./format";
import type { DashboardItem, ServiceLog } from "./types";
export const used = (remaining: number, interval: number) =>
  interval > 0 ? Math.max(0, Math.min(1, 1 - remaining / interval)) : 0;
export const remainder = (n: number, unit: string) =>
  number(Math.abs(n)) + " " + unit + (n <= 0 ? " overdue" : " left");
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
/** Logs come in the order they were entered, so the first is not always the latest service. */
export const lastServiceDate = (logs: ServiceLog[], bikeId: string) =>
  logs
    .filter((l) => l.motorcycleId === bikeId)
    .map((l) => l.dateOfService)
    .sort()
    .at(-1);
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
