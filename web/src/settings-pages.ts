import {
  Bell,
  Bike,
  Info,
  Moon,
  Server,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { isApp } from "./api";

const pages = [
  { id: "bikes", title: "Bikes", icon: Bike },
  {
    id: "reminders",
    title: "Reminders",
    icon: Bell,
    note: "These limits also decide what Home calls due soon.",
  },
  { id: "appearance", title: "Appearance", icon: Moon },
  { id: "data", title: "Data", icon: ShieldCheck },
  { id: "sync", title: "Sync", icon: Server, app: true },
  { id: "about", title: "About", icon: Info },
] as const satisfies {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Shown below the rows. */
  note?: string;
  /** Only in the Android app. */
  app?: boolean;
}[];
export type SettingsPageId = (typeof pages)[number]["id"];
/** The settings, in order. Preferences.tsx has their content. */
export const settingsPages: {
  id: SettingsPageId;
  title: string;
  icon: LucideIcon;
  note?: string;
}[] = pages.filter((p) => isApp || !("app" in p));
