import type {
  DashboardItem,
  DashboardStatus,
  MaintenanceTemplate,
  Motorcycle,
  Schedule,
  UserProfile,
} from "../types";
// These mirror the backend services, including their different "due soon" limits.
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const byMileage = (s: Schedule) => s.intervalType !== "DATE";
const byDate = (s: Schedule) => s.intervalType !== "MILEAGE";
/** ScheduleService.calculateNextDue */
export function withNextDue(s: Schedule): Schedule {
  return {
    ...s,
    nextDueMileage:
      byMileage(s) && s.intervalMileage != null
        ? s.lastServiceMileage + s.intervalMileage
        : s.nextDueMileage,
    nextDueDate:
      byDate(s) && s.intervalDays != null && s.lastServiceDate
        ? addDays(s.lastServiceDate, s.intervalDays)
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
function status(
  { km, days }: { km: number | null; days: number | null },
  soonKm: number,
  soonDays: number,
): DashboardStatus {
  if ((km != null && km <= 0) || (days != null && days <= 0)) return "OVERDUE";
  if ((km != null && km <= soonKm) || (days != null && days <= soonDays))
    return "DUE_SOON";
  return "UPCOMING";
}
/** DashboardService.buildDashboardItem */
export function dashboardItem(
  s: Schedule,
  bike: Motorcycle,
  template: MaintenanceTemplate | undefined,
  today: string,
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
    status: status(left, 1000, 7),
    milesRemaining: left.km,
    daysRemaining: left.days,
  };
}
/** MotorcycleService.getMotorcycleDetail */
export const detailStatus = (s: Schedule, bike: Motorcycle, today: string) =>
  status(remaining(s, bike, today), (s.intervalMileage ?? 0) * 0.1, 7);
/** ReminderScheduler.processSchedule */
export const needsReminder = (
  s: Schedule,
  bike: Motorcycle,
  profile: UserProfile,
  today: string,
) =>
  s.isActive &&
  status(
    remaining(s, bike, today),
    Math.trunc(
      ((s.intervalMileage ?? 0) * profile.reminderThresholdPercent) / 100,
    ),
    profile.reminderThresholdDays,
  ) !== "UPCOMING";
