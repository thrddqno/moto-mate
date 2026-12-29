import { today } from "../format";
import { addDays, needsReminder } from "./rules";
import type { State, Store } from "./store";

const horizonDays = 30;

/** One summary per day on which something is due, for the coming days. */
export function upcomingReminders(s: State, now = new Date(), day = today()) {
  const [hour, minute] = (s.profile.reminderDigestTime || "08:00")
    .split(":")
    .map(Number);
  return Array.from({ length: horizonDays }, (_, i) => {
    const date = addDays(day, i),
      [y, m, d] = date.split("-").map(Number),
      tasks = s.schedules.flatMap((x) => {
        const bike = s.motorcycles.find((b) => b.id === x.motorcycleId);
        return bike && needsReminder(x, bike, s.profile, date)
          ? [x.templateName + " (" + bike.name + ")"]
          : [];
      });
    return {
      id: i + 1,
      at: new Date(y, m - 1, d, hour, minute),
      title:
        tasks.length === 1
          ? "1 maintenance task needs attention"
          : tasks.length + " maintenance tasks need attention",
      body:
        tasks.slice(0, 3).join(", ") +
        (tasks.length > 3 ? " and " + (tasks.length - 3) + " more" : ""),
      tasks: tasks.length,
    };
  }).filter((r) => r.tasks > 0 && r.at > now);
}
export async function remindersAllowed(ask = false) {
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  const permission = ask
    ? await LocalNotifications.requestPermissions()
    : await LocalNotifications.checkPermissions();
  return permission.display === "granted";
}
const switchedOn = async (store: Store) =>
  (await store.meta()).reminders !== "off";
export const remindersOn = async (store: Store) =>
  (await switchedOn(store)) && (await remindersAllowed());
export async function setReminders(store: Store, on: boolean) {
  if (on && !(await remindersAllowed(true)))
    throw new Error(
      "Notifications are blocked. Allow them for Moto Mate in Android settings.",
    );
  await store.setMeta({ reminders: on ? "on" : "off" });
  await scheduleReminders(store);
}
export async function scheduleReminders(store: Store) {
  if (!(await remindersAllowed())) return;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  const reminders = (await switchedOn(store))
    ? upcomingReminders(await store.state())
    : [];
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications });
  if (reminders.length)
    await LocalNotifications.schedule({
      notifications: reminders.map(({ id, at, title, body }) => ({
        id,
        title,
        body,
        schedule: { at, allowWhileIdle: true },
        // Otherwise Android's alarm settings open on every save.
        isExactNotification: false,
      })),
    });
}
