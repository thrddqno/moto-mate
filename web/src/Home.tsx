import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Bike, ChevronRight, CircleCheck } from "lucide-react";
import { isApp } from "./api";
import { useApp } from "./app-context";
import { Button } from "./components/ui/button";
import {
  byUrgency,
  dueText,
  leftText,
  limits,
  statusColor,
  used,
} from "./display";
import { ago, date, number, shortDate } from "./format";
import { BikeStatus, PageHeader, PageLoading } from "./page";
import { useBikes, useDated, useItems } from "./queries";
import { Empty, ErrorState, Status } from "./ui";
import type { DashboardItem, Motorcycle } from "./types";

const SyncNote = isApp
  ? lazy(() =>
      import("./local/PhoneSettings").then((x) => ({ default: x.SyncNote })),
    )
  : null;
/** From this age on, distances may be too far behind to trust. */
const oldReading = 14;

export function Home() {
  const { bikes, bike } = useApp(),
    items = useItems(),
    all = useBikes();
  return (
    <>
      <PageHeader title="Home" bike />
      {isApp ? (
        SyncNote && (
          <Suspense>
            <SyncNote />
          </Suspense>
        )
      ) : (
        <Unreachable />
      )}
      {!bike ? (
        <div className="rounded-lg bg-card p-4 max-md:rounded-3xl md:border">
          <Empty
            icon={Bike}
            action={
              <Button asChild>
                <Link to="/settings/bikes/new">Add bike</Link>
              </Button>
            }
          >
            Add your bike to see what it needs next.
          </Empty>
        </div>
      ) : items.data ? (
        <Overview
          bike={bike}
          others={bikes.filter((b) => b !== bike)}
          items={items.data}
        />
      ) : items.error ? (
        <ErrorState
          error={new Error("Couldn’t load your records.")}
          retry={() => {
            void items.refetch();
            void all.refetch();
          }}
        />
      ) : (
        <PageLoading card="h-56" />
      )}
    </>
  );
}

/** On the site: the server can't be asked, so what shows is from before. */
function Unreachable() {
  const { error, data, fetchStatus, dataUpdatedAt, refetch } = useItems();
  if (!data || (!error && fetchStatus !== "paused")) return null;
  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-2 max-md:rounded-2xl"
    >
      <p className="text-sm">
        Can’t reach the server. Showing records from{" "}
        {new Intl.DateTimeFormat("en-PH", { timeStyle: "short" }).format(
          dataUpdatedAt,
        )}
        .
      </p>
      <Button variant="outline" onClick={() => refetch()}>
        Retry
      </Button>
    </div>
  );
}

function Overview({
  bike,
  others,
  items,
}: {
  bike: Motorcycle;
  others: Motorcycle[];
  items: DashboardItem[];
}) {
  const { open, selectBike } = useApp(),
    dated = useDated(bike.id),
    last = dated.data?.[0],
    stale = !!last && daysSince(last.date) >= oldReading,
    mine = items
      .filter((i) => i.motorcycleId === bike.id && limits(i).length)
      .sort(byUrgency),
    overdue = mine.filter((i) => i.status === "OVERDUE"),
    soon = mine.filter((i) => i.status === "DUE_SOON"),
    next = mine.find((i) => i.status === "UPCOMING"),
    neverLogged = !!dated.data && !dated.data.some((e) => e.visit),
    // The card holds everything overdue, or else the first task that is due soon.
    due = overdue.length ? overdue : soon.slice(0, 1),
    listed = (overdue.length ? soon : soon.slice(1)).slice(0, 3),
    update = () => open({ kind: "mileage", bike: bike.id }),
    needy = others
      .map((b) => ({
        b,
        items: items.filter((i) => i.motorcycleId === b.id),
      }))
      .filter((o) => o.items.some((i) => i.status !== "UPCOMING"));
  return (
    <div className="grid items-start gap-x-6 gap-y-4 pb-20 md:pb-0 lg:grid-cols-[minmax(0,1fr)_320px] xl:max-w-[1200px]">
      <aside className="grid gap-4 lg:order-2">
        <section
          aria-label="Odometer"
          className="md:rounded-lg md:border md:bg-card md:p-4"
        >
          <h2 className="max-md:sr-only">Odometer</h2>
          <button
            onClick={update}
            aria-label={
              "Odometer: " + number(bike.currentMileage) + " km. Update it"
            }
            className="-mx-2 flex min-h-12 items-baseline gap-2 rounded-xl px-2 text-left font-display text-4xl tabular-nums hover:bg-accent"
          >
            {number(bike.currentMileage)}
            <span className="text-xl text-muted-foreground">km</span>
          </button>
          {last && (
            <p className="text-sm">
              {last.reading?.source === "IMPORTED"
                ? "Date of reading unknown"
                : "Read " + ago(last.date)}
            </p>
          )}
        </section>
        {needy.map(({ b, items }) => (
          <button
            key={b.id}
            onClick={() => selectBike(b.id)}
            className="hidden min-h-14 items-center gap-3 rounded-lg border bg-card px-4 text-left hover:bg-accent lg:flex"
          >
            <OtherBike bike={b} items={items} />
          </button>
        ))}
      </aside>
      <div className="grid min-w-0 gap-4">
        {stale && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 max-md:rounded-3xl">
            <p>Distances may be behind.</p>
            <Button variant="secondary" onClick={update}>
              Update odometer
            </Button>
          </section>
        )}
        {due.length ? (
          <DueCard items={due} basedOn={stale ? last!.date : undefined} />
        ) : (
          <Calm bike={bike} next={next} neverLogged={neverLogged} />
        )}
        {listed.length > 0 && (
          <section className="mt-2">
            <h2 className="mb-1 px-1">Next</h2>
            <ul className="divide-y">
              {listed.map((i) => (
                <DueRow key={i.scheduleId} item={i} />
              ))}
            </ul>
          </section>
        )}
        <Link
          to="/maintenance"
          className="flex min-h-12 items-center gap-1 self-start font-medium text-primary"
        >
          See full schedule
          <ChevronRight className="size-4" />
        </Link>
        {needy.map(({ b, items }) => (
          <button
            key={b.id}
            onClick={() => selectBike(b.id)}
            className="flex min-h-14 items-center gap-3 rounded-2xl bg-card px-4 text-left active:bg-accent lg:hidden"
          >
            <OtherBike bike={b} items={items} />
          </button>
        ))}
      </div>
    </div>
  );
}
const daysSince = (day: string) => (Date.now() - Date.parse(day)) / 86400000;

const OtherBike = ({
  bike,
  items,
}: {
  bike: Motorcycle;
  items: DashboardItem[];
}) => (
  <>
    <span className="min-w-0 flex-1 truncate font-medium">{bike.name}</span>
    <BikeStatus items={items} />
    <ChevronRight className="size-5 text-muted-foreground" />
  </>
);

/** What is overdue, worst first, or the one task that is due soon. */
function DueCard({
  items,
  basedOn,
}: {
  items: DashboardItem[];
  /** The day of an old reading that the distances rest on. */
  basedOn?: string;
}) {
  const { open } = useApp(),
    [first, ...rest] = items,
    [limit] = limits(first),
    share = used(limit.left, limit.interval) * 100,
    log = (...items: DashboardItem[]) =>
      open({
        kind: "log",
        bike: first.motorcycleId,
        scheduleIds: items.map((i) => i.scheduleId),
      });
  return (
    <section className="rounded-lg bg-card p-5 max-md:rounded-3xl md:border">
      <Status
        value={first.status}
        count={rest.length ? items.length : undefined}
      />
      <h2 className="mt-1 text-xl">{first.templateName}</h2>
      <p className="mt-1 font-display text-[56px] leading-none text-foreground tabular-nums md:text-[40px]">
        {leftText(limit)}
      </p>
      <div
        role="meter"
        aria-label="Interval used"
        aria-valuenow={Math.round(share)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="my-3 h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        <span
          className="block h-full rounded-full"
          style={{ width: share + "%", background: statusColor(first.status) }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-40 text-sm">
          {dueText(first)}
          {basedOn && limit.unit === "km" && (
            <span className="block">
              Based on the reading from {shortDate(basedOn)}
            </span>
          )}
        </p>
        <Button
          variant="secondary"
          className="max-md:h-12 max-md:px-6"
          onClick={() => log(first)}
        >
          Log this
        </Button>
      </div>
      {rest.length > 0 && (
        <ul className="mt-4 divide-y border-t">
          {rest.map((i) => (
            <li key={i.scheduleId} className="flex items-center gap-3 py-1">
              <span className="min-w-0 flex-1 truncate font-medium">
                {i.templateName}
              </span>
              <span className="text-sm text-muted-foreground">
                {leftText(limits(i)[0])}
              </span>
              <Button
                variant="ghost"
                className="max-md:h-12"
                aria-label={"Log " + i.templateName}
                onClick={() => log(i)}
              >
                Log
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <Button
          variant="secondary"
          className="mt-3 max-md:h-12 max-md:w-full"
          onClick={() => log(...items)}
        >
          Log these together
        </Button>
      )}
    </section>
  );
}

function DueRow({ item: i }: { item: DashboardItem }) {
  return (
    <li>
      <Link
        to={"/maintenance/tasks/" + i.scheduleId}
        className="flex min-h-14 items-center gap-3 px-1 py-2 hover:bg-accent/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{i.templateName}</span>
          <span className="block text-sm text-muted-foreground">
            {leftText(limits(i)[0])}, {limits(i)[0].due}
          </span>
        </span>
        <Status value={i.status} />
      </Link>
    </li>
  );
}

function Calm({
  bike,
  next,
  neverLogged,
}: {
  bike: Motorcycle;
  next?: DashboardItem;
  neverLogged: boolean;
}) {
  const { open } = useApp();
  return (
    <section className="relative overflow-hidden rounded-lg bg-card p-5 max-md:rounded-3xl md:border">
      <span className="cookie absolute -top-4 -right-4 flex size-24 items-center justify-center bg-secondary text-track md:hidden">
        <CircleCheck className="size-9" />
      </span>
      <h2 className="flex items-center gap-2 text-xl">
        <CircleCheck className="size-5 text-track max-md:hidden" />
        Nothing due{neverLogged ? " yet" : ""}
      </h2>
      {next && (
        <p className="mt-1 max-md:pr-20">
          Next: <b className="text-foreground">{next.templateName}</b>
          <span className="block">
            {leftText(limits(next)[0])}, {limits(next)[0].due}
          </span>
        </p>
      )}
      {!next && !neverLogged && (
        <p className="mt-1 max-md:pr-20">No task is being tracked.</p>
      )}
      {neverLogged && (
        <>
          <p className="mt-3">
            Counting from {number(bike.initialMileage)} km on{" "}
            {date(bike.createdAt)}, when you added this bike. Add past services
            to make this accurate.
          </p>
          <Button
            variant="secondary"
            className="mt-3 max-md:h-12"
            onClick={() => open({ kind: "log", bike: bike.id })}
          >
            Add a past service
          </Button>
        </>
      )}
    </section>
  );
}

/** The things done standing next to the bike, in reach of the thumb. */
export function QuickActions() {
  const { bike, open } = useApp();
  if (!bike) return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(76px+var(--safe-bottom))] z-10 flex gap-2 bg-background px-4 pt-2 pb-3 md:hidden">
      <Button
        className="h-14 flex-[1.2]"
        onClick={() => open({ kind: "fuel", bike: bike.id })}
      >
        Log fuel
      </Button>
      <Button
        variant="secondary"
        className="h-14 flex-1"
        onClick={() => open({ kind: "log", bike: bike.id })}
      >
        Service
      </Button>
      <Button
        variant="secondary"
        className="h-14 flex-1"
        onClick={() => open({ kind: "mileage", bike: bike.id })}
      >
        Odometer
      </Button>
    </div>
  );
}
