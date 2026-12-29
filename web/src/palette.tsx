import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import { Search as CommandIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import type { Motorcycle, Schedule, DashboardItem } from "./types";
export function PaletteButton({
  bikes,
  open,
  collapsed = false,
}: {
  bikes: Motorcycle[];
  collapsed?: boolean;
  open: (e: {
    kind: "bike" | "schedule" | "log" | "mileage";
    bike?: string;
    schedule?: Schedule;
    item?: DashboardItem;
  }) => void;
}) {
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
  return (
    <>
      <Button
        variant="ghost"
        size={collapsed ? "icon" : "default"}
        className={
          collapsed
            ? ""
            : "w-full justify-start gap-3 px-3 text-muted-foreground"
        }
        aria-label="Open command palette (Ctrl or Command K)"
        onClick={() => show(true)}
      >
        <CommandIcon className="size-4" />
        {!collapsed && (
          <>
            <span>Quick actions</span>
            <kbd className="ml-auto text-[11px]">Ctrl K</kbd>
          </>
        )}
      </Button>
      <Dialog open={shown} onOpenChange={show}>
        <DialogContent className="gap-2 bg-card p-3 shadow-none">
          <DialogTitle className="px-2 pt-2">Go to or record</DialogTitle>
          <DialogDescription className="sr-only">
            Search pages, bikes and workshop actions.
          </DialogDescription>
          <Command>
            <Command.Input
              aria-label="Search commands"
              placeholder="Search pages, bikes, actions…"
              className="my-2 h-11 w-full rounded border bg-background px-3 outline-none"
            />
            <Command.List className="max-h-80 overflow-y-auto">
              <Command.Empty className="p-3 text-muted-foreground">
                No matching commands.
              </Command.Empty>
              {[
                ["Dashboard", "/dashboard"],
                ["Garage", "/bikes"],
                ["History", "/history"],
                ["Settings", "/settings"],
                ...bikes.map((b) => [b.name, "/bikes/" + b.id]),
              ].map(([name, path]) => (
                <Command.Item
                  key={path}
                  onSelect={() => run(() => navigate(path))}
                  className="cursor-pointer rounded px-3 py-2 data-[selected=true]:bg-secondary"
                >
                  {name}
                </Command.Item>
              ))}
              {["log", "mileage"].map((kind) => (
                <Command.Item
                  key={kind}
                  onSelect={() =>
                    run(() => open({ kind: kind as "log" | "mileage" }))
                  }
                  className="cursor-pointer rounded px-3 py-2 data-[selected=true]:bg-secondary"
                >
                  {kind === "log" ? "Log service" : "Update mileage"}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
