import { Fuel, House, Settings, Wrench } from "lucide-react";
/** The main pages, in the order both layouts list them. */
export const destinations = [
  ["/home", "Home", House],
  ["/maintenance", "Maintenance", Wrench],
  ["/costs", "Fuel & costs", Fuel],
  ["/settings", "Settings", Settings],
] as const;

const moved: Record<string, string> = {
  "/": "/home",
  "/sign-in": "/home",
  "/sign-up": "/home",
  "/welcome": "/home",
  "/profile-setup": "/home",
  "/dashboard": "/home",
  "/bikes": "/settings/bikes",
  "/bikes/new": "/settings/bikes/new",
  "/history": "/maintenance/history",
  "/settings/preferences": "/settings/appearance",
  "/settings/privacy": "/settings/data",
  "/settings/server": "/settings/sync",
};
/** Where an address from before the pages moved leads now, and the bike it was about. */
export function movedTo(path: string): { to: string; bike?: string } | null {
  const plain = path.replace(/(.)\/+$/, "$1");
  if (moved[plain]) return { to: moved[plain] };
  const [, root, bike, sub, id] = plain.split("/");
  if (root !== "bikes") return null;
  return {
    bike,
    to:
      sub === "edit"
        ? "/settings/bikes/" + bike
        : sub === "schedules" && id
          ? "/maintenance/tasks/" + id
          : "/maintenance",
  };
}

/** The page above this one, or null from Home. */
export function parentOf(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (parts.length > 2 || (parts.length === 2 && parts[0] !== "costs")) {
    const up = parts.slice(0, -1);
    // These group addresses without being pages themselves.
    if (["tasks", "fuel"].includes(up.at(-1)!)) up.pop();
    return "/" + up.join("/");
  }
  return parts[0] === "home" || !parts.length ? null : "/home";
}
