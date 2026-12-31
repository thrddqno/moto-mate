import type {
  DashboardItem,
  DashboardStatus,
  FuelFill,
  MaintenanceTemplate,
  Motorcycle,
  OdometerReading,
  Schedule,
  ServiceLog,
  ServiceVisit,
  UserProfile,
} from "../types";
// These mirror the backend's MaintenanceRules. Both are tested with rules-cases.json.
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const byMileage = (s: Schedule) => s.intervalType !== "DATE";
const byDate = (s: Schedule) => s.intervalType !== "MILEAGE";
type Entry = {
  date: string;
  enteredAt: string;
  mileage: number;
  standalone: boolean;
};
const byEntry = (
  a: { date: string; enteredAt: string },
  b: { date: string; enteredAt: string },
) =>
  a.date.localeCompare(b.date) ||
  Date.parse(a.enteredAt) - Date.parse(b.enteredAt);
/**
 * The latest reading by date. On the same date one entered by itself replaces the value, while one from a
 * service only raises it, so logging this morning's service later does not lower the odometer.
 */
export function currentOdometer(entries: Entry[]): number | null {
  let date: string | undefined,
    value: number | null = null;
  for (const e of [...entries].sort(
    (a, b) => byEntry(a, b) || Number(a.standalone) - Number(b.standalone),
  )) {
    value =
      e.date !== date || e.standalone
        ? e.mileage
        : Math.max(value ?? 0, e.mileage);
    date = e.date;
  }
  return value;
}
/** RecalculationService.odometer */
export function withOdometer(
  bike: Motorcycle,
  readings: OdometerReading[],
  logs: ServiceLog[],
  fuel: FuelFill[],
  visits: ServiceVisit[],
): Motorcycle {
  const own = (x: { motorcycleId: string }) => x.motorcycleId === bike.id;
  return {
    ...bike,
    currentMileage:
      currentOdometer([
        ...readings.filter(own).map((r) => ({
          date: r.dateRead,
          enteredAt: r.createdAt,
          mileage: r.mileage,
          standalone: true,
        })),
        ...logs.filter(own).map((l) => ({
          date: l.dateOfService,
          enteredAt: l.createdAt,
          mileage: l.mileageAtService,
          standalone: false,
        })),
        // Also those with only other work, which have no service.
        ...visits.filter(own).map((v) => ({
          date: v.dateOfService,
          enteredAt: v.createdAt,
          mileage: v.mileage,
          standalone: false,
        })),
        ...fuel.filter(own).map((f) => ({
          date: f.dateFilled,
          enteredAt: f.createdAt,
          mileage: f.mileage,
          standalone: false,
        })),
      ]) ?? bike.initialMileage,
  };
}
/** RecalculationService.lastDone */
export function withLastDone(s: Schedule, logs: ServiceLog[]): Schedule {
  const last = logs
    .filter((l) => l.scheduleId === s.id)
    .map((l) => ({
      date: l.dateOfService,
      enteredAt: l.createdAt,
      mileage: l.mileageAtService,
    }))
    .sort(byEntry)
    .at(-1);
  return withNextDue({
    ...s,
    lastServiceMileage: last ? last.mileage : (s.startMileage ?? null),
    lastServiceDate: last ? last.date : (s.startDate ?? null),
  });
}
/** RecalculationService.nextDue */
export function withNextDue(s: Schedule): Schedule {
  return {
    ...s,
    nextDueMileage:
      byMileage(s) && s.intervalMileage != null
        ? s.lastServiceMileage == null
          ? null
          : s.lastServiceMileage + s.intervalMileage
        : s.nextDueMileage,
    nextDueDate:
      byDate(s) && s.intervalDays != null
        ? s.lastServiceDate == null
          ? null
          : addDays(s.lastServiceDate, s.intervalDays)
        : s.nextDueDate,
  };
}
function remaining(s: Schedule, bike: Motorcycle, today: string) {
  return {
    km:
      byMileage(s) && s.nextDueMileage != null
        ? s.nextDueMileage - bike.currentMileage
        : null,
    days:
      byDate(s) && s.nextDueDate != null
        ? daysBetween(today, s.nextDueDate)
        : null,
  };
}
export type Limits = Pick<
  UserProfile,
  "reminderThresholdDays" | "reminderThresholdPercent"
>;
export function dueStatus(
  { km, days }: { km: number | null; days: number | null },
  intervalKm: number | null,
  limits: Limits,
): DashboardStatus {
  const soonKm = Math.floor(
    ((intervalKm ?? 0) * limits.reminderThresholdPercent) / 100,
  );
  if ((km != null && km <= 0) || (days != null && days <= 0)) return "OVERDUE";
  if (
    (km != null && km <= soonKm) ||
    (days != null && days <= limits.reminderThresholdDays)
  )
    return "DUE_SOON";
  return "UPCOMING";
}
export const scheduleStatus = (
  s: Schedule,
  bike: Motorcycle,
  limits: Limits,
  today: string,
) => dueStatus(remaining(s, bike, today), s.intervalMileage, limits);
/** DashboardService.buildDashboardItem */
export function dashboardItem(
  s: Schedule,
  bike: Motorcycle,
  template: MaintenanceTemplate | undefined,
  today: string,
  limits: Limits,
): DashboardItem {
  const left = remaining(s, bike, today);
  return {
    scheduleId: s.id,
    motorcycleId: bike.id,
    motorcycleName: bike.name,
    templateId: s.templateId,
    templateName: s.templateName,
    categoryName: template?.category ?? "GENERAL",
    intervalMileage: s.intervalMileage,
    intervalDays: s.intervalDays,
    nextDueMileage: s.nextDueMileage,
    nextDueDate: s.nextDueDate,
    currentMileage: bike.currentMileage,
    currentDate: today,
    status: dueStatus(left, s.intervalMileage, limits),
    milesRemaining: left.km,
    daysRemaining: left.days,
  };
}
export const needsReminder = (
  s: Schedule,
  bike: Motorcycle,
  profile: UserProfile,
  today: string,
) => s.isActive && scheduleStatus(s, bike, profile, today) !== "UPCOMING";
