import { NavLink, Link } from "react-router-dom";
import { Sun, Moon, PanelLeft, Wrench } from "lucide-react";
import { Button } from "./components/ui/button";
import { Separator } from "./components/ui/separator";
import { destinations } from "./destinations";
import { PaletteButton } from "./palette";
import type { ComponentProps } from "react";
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
    <aside className="sticky top-0 z-20 flex h-dvh flex-col overflow-y-auto border-r bg-card px-3 py-6 max-md:contents">
      <Link
        to="/dashboard"
        className="mb-7 flex items-center gap-3 px-2 font-semibold max-md:hidden"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Wrench className="size-5" />
        </span>
        <span className={collapsed ? "md:hidden" : "leading-tight"}>
          Moto
          <br /> Mate
        </span>
      </Link>
      <nav aria-label="Main" className="grid gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:flex max-md:bg-card max-md:px-2 max-md:pb-[var(--safe-bottom)]">
        {destinations.map(([to, label, Icon]) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              "group flex min-h-11 items-center gap-3 text-sm font-medium max-md:flex-1 max-md:flex-col max-md:gap-1 max-md:py-3 md:rounded-lg md:border-l-2 md:px-3 " +
              (isActive
                ? "text-primary md:border-primary md:bg-primary/10"
                : "text-muted-foreground md:border-transparent md:transition-colors md:hover:bg-accent md:hover:text-foreground")
            }
          >
            <span className="press max-md:flex max-md:h-8 max-md:w-14 max-md:items-center max-md:justify-center max-md:rounded-full max-md:group-aria-[current=page]:w-16 max-md:group-aria-[current=page]:bg-brand max-md:group-aria-[current=page]:text-brand-foreground">
              <Icon className="size-[18px] max-md:size-5" />
            </span>
            <span className={collapsed ? "md:hidden" : ""}>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-1 max-md:hidden">
        <Separator className="mb-3" />
        <PaletteButton bikes={bikes} open={open} collapsed={collapsed} />
        <Button
          variant="ghost"
          size={collapsed ? "icon" : "default"}
          className={
            collapsed
              ? "w-full text-muted-foreground"
              : "w-full justify-start gap-3 px-3 text-muted-foreground"
          }
          aria-label={
            theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
          }
          title={collapsed ? "Switch theme" : undefined}
          onClick={onTheme}
        >
          {theme === "dark" ? (
            <Sun className="size-4" />
          ) : (
            <Moon className="size-4" />
          )}
          {!collapsed && (
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          )}
        </Button>
        <Button
          variant="ghost"
          size={collapsed ? "icon" : "default"}
          className={
            collapsed
              ? "w-full text-muted-foreground"
              : "w-full justify-start gap-3 px-3 text-muted-foreground"
          }
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : undefined}
          onClick={onCollapse}
        >
          <PanelLeft className="size-4" />
          {!collapsed && "Collapse sidebar"}
        </Button>
      </div>
    </aside>
  );
}
