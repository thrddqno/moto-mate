import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import {
  Bike,
  BookOpen,
  Fuel,
  Gauge,
  Search as CommandIcon,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { useApp } from "./app-context";
import { destinations } from "./destinations";
import { settingsPages } from "./settings-pages";
export function PaletteButton({ collapsed = false }: { collapsed?: boolean }) {
  const { bikes, bike, selectBike, open } = useApp();
  const [shown, show] = useState(false),
    navigate = useNavigate();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "k" &&
        matchMedia("(min-width:768px)").matches
      ) {
        e.preventDefault();
        show((v) => !v);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const run = (fn: () => void) => {
    show(false);
    fn();
  };
  const page = (name: string, path: string, icon: LucideIcon) => ({
    id: path,
    name,
    icon,
    go: () => navigate(path),
  });
  const groups = [
    {
      heading: "Record",
      items: [
        {
          id: "fuel",
          name: "Log fuel",
          icon: Fuel,
          go: () => open({ kind: "fuel", bike: bike?.id }),
        },
        {
          id: "log",
          name: "Log service",
          icon: Wrench,
          go: () => open({ kind: "log", bike: bike?.id }),
        },
        {
          id: "mileage",
          name: "Update odometer",
          icon: Gauge,
          go: () => open({ kind: "mileage", bike: bike?.id }),
        },
      ],
    },
    {
      heading: "Go to",
      items: [
        ...destinations.map(([path, name, icon]) => page(name, path, icon)),
        page("History", "/maintenance/history", BookOpen),
      ],
    },
    {
      heading: "Switch bike",
      items: bikes
        .filter((b) => b.id !== bike?.id)
        .map((b) => ({
          id: b.id,
          name: b.name,
          icon: Bike,
          go: () => selectBike(b.id),
        })),
    },
    {
      heading: "Settings",
      items: settingsPages.map((p) =>
        page(p.title, "/settings/" + p.id, p.icon),
      ),
    },
  ];
  return (
    <>
      <Button
        variant="ghost"
        size={collapsed ? "icon" : "default"}
        className={
          collapsed
            ? "w-full text-muted-foreground"
            : "w-full justify-start gap-3 px-3 text-muted-foreground"
        }
        aria-label="Open command palette (Ctrl or Command K)"
        title={collapsed ? "Quick actions (Ctrl K)" : undefined}
        onClick={() => show(true)}
      >
        <CommandIcon className="size-4" />
        {!collapsed && (
          <>
            <span>Quick actions</span>
            <kbd className="ml-auto rounded-sm border px-1.5 font-sans text-xs">
              Ctrl K
            </kbd>
          </>
        )}
      </Button>
      <Dialog open={shown} onOpenChange={show}>
        <DialogContent className="gap-2 bg-card p-3 shadow-none">
          <DialogTitle className="px-2 pt-2">Go to or record</DialogTitle>
          <DialogDescription className="sr-only">
            Search pages, bikes and actions.
          </DialogDescription>
          <Command>
            <Command.Input
              aria-label="Search commands"
              placeholder="Search pages, bikes, actions…"
              className="my-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-ring"
            />
            <Command.List className="max-h-96 overflow-y-auto">
              <Command.Empty className="p-3 text-muted-foreground">
                No matching commands.
              </Command.Empty>
              {groups
                .filter((g) => g.items.length)
                .map(({ heading, items }) => (
                  <Command.Group
                    key={heading}
                    heading={heading}
                    className="**:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pt-3 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-muted-foreground"
                  >
                    {items.map(({ id, name, icon: Icon, go }) => (
                      <Command.Item
                        key={id}
                        value={name + " " + id}
                        onSelect={() => run(go)}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-accent"
                      >
                        <Icon className="size-4 text-muted-foreground" />
                        <span className="truncate">{name}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
