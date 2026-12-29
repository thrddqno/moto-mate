import { NavLink, Link } from "react-router-dom";
import {
  LayoutDashboard,
  Bike,
  BookOpen,
  Settings,
  Sun,
  Moon,
  PanelLeft,
  Wrench,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Separator } from "./components/ui/separator";
import { PaletteButton } from "./palette";
import type { ComponentProps } from "react";
const destinations = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/bikes", "Garage", Bike],
  ["/history", "History", BookOpen],
  ["/settings", "Settings", Settings],
] as const;
export function Sidebar({
  collapsed,
  onCollapse,
  theme,
  onTheme,
  bikes,
  open,
}: {
  collapsed: boolean;
  onCollapse: () => void;
  theme: string;
  onTheme: () => void;
} & Pick<ComponentProps<typeof PaletteButton>, "bikes" | "open">) {
  return (
    <aside className="sticky top-0 z-20 flex h-dvh flex-col border-r bg-card px-3 py-6 max-md:h-auto max-md:flex-row max-md:items-center max-md:justify-between max-md:pb-3 max-md:pt-[max(12px,var(--safe-area-inset-top,env(safe-area-inset-top)))]">
      <Link
        to="/dashboard"
        className="mb-7 flex items-center gap-3 px-2 font-semibold max-md:mb-0"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Wrench className="size-5" />
        </span>
        <span className={collapsed ? "md:hidden" : "leading-tight"}>
          Moto
          <br className="max-md:hidden" /> Mate
        </span>
      </Link>
      <nav className="grid gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:flex max-md:justify-around max-md:border-t max-md:bg-card max-md:pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))]">
        {destinations.map(([to, label, Icon]) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              "flex min-h-11 items-center gap-3 rounded-lg border-l-2 px-3 text-sm font-medium max-md:flex-col max-md:gap-0 max-md:py-2 max-md:text-xs " +
              (isActive
                ? "border-primary bg-primary/10 text-primary"
                : "border-transparent text-muted-foreground hover:bg-muted")
            }
          >
            <Icon className="size-[18px]" />
            <span className={collapsed ? "md:hidden" : ""}>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-1 max-md:mt-0">
        <Separator className="mb-3 max-md:hidden" />
        <div className="max-md:hidden">
          <PaletteButton bikes={bikes} open={open} collapsed={collapsed} />
        </div>
        <Button
          variant="ghost"
          size={collapsed ? "icon" : "default"}
          className={
            collapsed
              ? ""
              : "w-full justify-start gap-3 px-3 text-muted-foreground max-md:w-11 max-md:px-0 max-md:justify-center"
          }
          aria-label={
            theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
          }
          onClick={onTheme}
        >
          {theme === "dark" ? (
            <Sun className="size-4" />
          ) : (
            <Moon className="size-4" />
          )}
          {!collapsed && (
            <span className="max-md:hidden">
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </span>
          )}
        </Button>
        <Button
          variant="ghost"
          size={collapsed ? "icon" : "default"}
          className={
            "max-md:hidden " +
            (collapsed
              ? ""
              : "w-full justify-start gap-3 px-3 text-muted-foreground")
          }
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={onCollapse}
        >
          <PanelLeft className="size-4" />
          {!collapsed && "Collapse sidebar"}
        </Button>
      </div>
    </aside>
  );
}
