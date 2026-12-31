import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { byUrgency, limits } from "../display";
import { number, shortDate, today } from "../format";
import { dashboardItem } from "./rules";
import type { State } from "./store";

/** `bike` is missing when the widget is set to ask. */
type WidgetTap = { bike?: string };
type WidgetBike = {
  id: string;
  name: string;
  /** What the bike needs next, as in "Engine Oil Change", "731", "km left". */
  task?: string;
  value?: string;
  unit?: string;
};

/** LogWidgetPlugin.java */
export const LogWidget = registerPlugin<{
  setBikes(options: { bikes: WidgetBike[] }): Promise<void>;
  addListener(
    event: "open",
    listener: (tap: WidgetTap) => void,
  ): Promise<PluginListenerHandle>;
}>("LogWidget");

export const onWidgetTap = (listener: (tap: WidgetTap) => void) =>
  Capacitor.isNativePlatform()
    ? LogWidget.addListener("open", listener)
    : undefined;

/** The most urgent bike first: a widget set to ask shows that one. */
export function widgetBikes(
  {
    motorcycles,
    schedules,
    profile,
  }: Pick<State, "motorcycles" | "schedules" | "profile">,
  day = today(),
): WidgetBike[] {
  const next = schedules
    .flatMap((s) => {
      const bike = motorcycles.find((b) => b.id === s.motorcycleId);
      const item =
        bike && s.isActive && dashboardItem(s, bike, undefined, day, profile);
      return item && limits(item).length ? [item] : [];
    })
    .sort(byUrgency);
  const rank = (id: string) => {
    const i = next.findIndex((n) => n.motorcycleId === id);
    return i < 0 ? next.length : i;
  };
  return motorcycles
    .map(({ id, name }) => {
      const item = next[rank(id)];
      if (!item) return { id, name };
      const [first] = limits(item);
      return {
        id,
        name,
        task: item.templateName,
        // A count of days would be wrong tomorrow if the app stays closed; a date is not.
        ...(first.unit === "days"
          ? {
              value: shortDate(item.nextDueDate!),
              unit: item.nextDueDate!.slice(0, 4),
            }
          : {
              value: number(Math.abs(first.left)),
              unit: first.left <= 0 ? "km over" : "km left",
            }),
      };
    })
    .sort((a, b) => rank(a.id) - rank(b.id));
}
