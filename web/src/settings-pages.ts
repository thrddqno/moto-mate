import {
  Bell,
  Info,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { isApp } from "./api";

const pages = [
  { id: "sync", title: "Sync", icon: Server, app: true },
  {
    id: "reminders",
    title: "Reminders",
    icon: Bell,
    note: "Due-soon labels on the Dashboard and bike pages use their own limits.",
  },
  { id: "preferences", title: "Preferences", icon: SlidersHorizontal },
  { id: "privacy", title: "Privacy", icon: ShieldCheck },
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
/** The categories of the settings, in order. Preferences.tsx has their rows. */
export const settingsPages: {
  id: SettingsPageId;
  title: string;
  icon: LucideIcon;
  note?: string;
}[] = pages.filter((p) => isApp || !("app" in p));
