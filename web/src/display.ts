import { number } from "./format";
import type { ServiceLog } from "./types";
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
