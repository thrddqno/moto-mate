import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Bike, Check, ChevronDown, Settings2 } from "lucide-react";
import { useApp, useUp } from "./app-context";
import { Button } from "./components/ui/button";
import { Skeleton } from "./components/ui/skeleton";
import { number } from "./format";
import { useItems } from "./queries";
import { Overlay, Status } from "./ui";
import type { DashboardItem } from "./types";

/** "2 overdue", "1 due soon" or "On track". */
export function BikeStatus({ items }: { items: DashboardItem[] }) {
  for (const status of ["OVERDUE", "DUE_SOON"]) {
    const n = items.filter((i) => i.status === status).length;
    if (n) return <Status value={status} count={n} />;
  }
  return items.length ? <Status value="UPCOMING" /> : null;
}

/** The bike every page and form is about. With one bike it only shows the name. */
export function BikeSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const { bikes, bike, selectBike } = useApp(),
    items = useItems(),
    navigate = useNavigate(),
    [choosing, choose] = useState(false);
  const name = (
    <span className="min-w-0 truncate text-lg font-semibold max-md:text-2xl">
      {bike?.name ?? "Moto Mate"}
    </span>
  );
  if (bikes.length < 2)
    return collapsed ? (
      <span
        title={bike?.name}
        className="flex min-h-11 items-center justify-center"
      >
        <Bike className="size-5 text-muted-foreground" />
      </span>
    ) : (
      <div className="flex min-h-12 min-w-0 items-center md:px-3">{name}</div>
    );
  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label={"Bike: " + bike?.name + ". Choose another"}
        title={collapsed ? bike?.name : undefined}
        onClick={() => choose(true)}
        className={
          "flex min-h-12 max-w-full min-w-0 items-center gap-1.5 rounded-lg text-left hover:bg-accent md:w-full md:px-3 " +
          (collapsed ? "justify-center" : "")
        }
      >
        {collapsed ? <Bike className="size-5" /> : name}
        {!collapsed && (
          <ChevronDown className="size-5 text-muted-foreground md:ml-auto" />
        )}
      </button>
      {choosing && (
        <Overlay title="Choose a bike" close={() => choose(false)}>
          {(close) => (
            <div className="grid gap-1">
              {bikes.map((b) => (
                <button
                  key={b.id}
                  aria-pressed={b.id === bike?.id}
                  onClick={() => {
                    selectBike(b.id);
                    close();
                  }}
                  className="grid min-h-16 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-3 py-2 text-left hover:bg-accent aria-pressed:bg-secondary max-md:rounded-2xl"
                >
                  {b.id === bike?.id ? <Check className="size-5" /> : <span />}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {b.name}
                    </span>
                    <BikeStatus
                      items={(items.data ?? []).filter(
                        (i) => i.motorcycleId === b.id,
                      )}
                    />
                  </span>
                  <span className="text-muted-foreground">
                    {number(b.currentMileage)} km
                  </span>
                </button>
              ))}
              <Button
                variant="ghost"
                className="mt-2 h-12 justify-start gap-3"
                onClick={() => {
                  close();
                  navigate("/settings/bikes");
                }}
              >
                <Settings2 />
                Manage bikes
              </Button>
            </div>
          )}
        </Overlay>
      )}
    </>
  );
}

/** What to log, in the header on desktop. Phones have it on Home, in reach of the thumb. */
function Actions() {
  const { bike, open } = useApp();
  if (!bike) return null;
  return (
    <div className="flex shrink-0 gap-2">
      <Button
        variant="outline"
        onClick={() => open({ kind: "mileage", bike: bike.id })}
      >
        Update odometer
      </Button>
      <Button
        variant="outline"
        onClick={() => open({ kind: "log", bike: bike.id })}
      >
        Log service
      </Button>
      <Button onClick={() => open({ kind: "fuel", bike: bike.id })}>
        Log fuel
      </Button>
    </div>
  );
}

/** The top of every page: the bike on phones, where the page is known from the bar below, and its title on desktop. */
export function PageHeader({
  title,
  bike = false,
  up = false,
  children,
}: {
  title: string;
  /** The page is about the chosen bike. */
  bike?: boolean;
  /** Shows the way to the page above. */
  up?: boolean;
  children?: ReactNode;
}) {
  const goUp = useUp();
  const back = up && (
    <Button
      variant="ghost"
      size="icon"
      className="-ml-2 max-md:size-12"
      aria-label="Back"
      onClick={goUp}
    >
      <ArrowLeft className="max-md:size-6" />
    </Button>
  );
  return (
    <header className="flex min-h-12 items-center gap-2 max-md:mb-4 md:sticky md:top-0 md:z-10 md:-mx-6 md:-mt-2 md:mb-5 md:min-h-[76px] md:gap-4 md:border-b md:bg-background md:px-6 lg:-mx-7 lg:px-7">
      {back}
      {bike && (
        <div className="min-w-0 md:hidden">
          <BikeSwitcher />
        </div>
      )}
      <h1
        className={"mr-auto min-w-0 truncate " + (bike ? "max-md:sr-only" : "")}
        title={title}
      >
        {title}
      </h1>
      {children}
      {bike && (
        <div className="max-md:hidden">
          <Actions />
        </div>
      )}
    </header>
  );
}

/** Stands in for a list while it loads. */
export function PageLoading({ card = "" }: { card?: string }) {
  return (
    <div role="status" aria-label="Loading">
      {card && (
        <Skeleton className={"mb-6 rounded-lg max-md:rounded-3xl " + card} />
      )}
      <div className="grid gap-0.5 overflow-hidden rounded-lg max-md:rounded-3xl">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </div>
  );
}
