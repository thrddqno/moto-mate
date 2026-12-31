import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Bike,
  BookOpen,
  Check,
  ChevronDown,
  Gauge,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Skeleton } from "./components/ui/skeleton";
import {
  byUrgency,
  groupVisits,
  limits,
  lastServiceDate,
  statusColor,
  statuses,
  used,
} from "./display";
import { bikeFields, bikeValues, type FieldValues } from "./fields";
import { date, money, number, shortDate } from "./format";
import { SettingsFields, SettingsSection } from "./settings";
import { Empty, Rows, Section, Status } from "./ui";
import { Headline, MonthChart, OdometerChart, Panel } from "./visuals";
import type {
  DashboardItem,
  Motorcycle,
  MotorcycleDetail,
  Schedule,
  ServiceLog,
} from "./types";

const shownOnTrack = 4;

const dueText = (i: DashboardItem) => {
  const due = limits(i)
    .map((d) => d.due)
    .filter(Boolean);
  return due.length ? "Due " + due.join(" or ") : "No target yet";
};

/** The page title, with room for one or two actions. */
export function PhoneHeader({
  title,
  detail,
  back,
  children,
}: {
  title: string;
  detail?: string;
  back?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-5 flex min-h-12 items-center gap-2">
      {back && (
        <Button asChild variant="ghost" size="icon" className="-ml-2 size-12">
          <Link to={back} aria-label="Back">
            <ArrowLeft className="size-6" />
          </Link>
        </Button>
      )}
      <div className="mr-auto min-w-0">
        <h1 className="truncate text-[32px] tracking-tight">{title}</h1>
        {detail && <p className="truncate text-sm">{detail}</p>}
      </div>
      {children}
    </header>
  );
}
/** Stands in for a page while it loads: its main card, if it has one, and a list. */
export function PhoneLoading({ card = "" }: { card?: string }) {
  return (
    <div role="status" aria-label="Loading">
      {card && <Skeleton className={"mb-7 rounded-4xl " + card} />}
      <div className="grid gap-0.5 overflow-hidden rounded-3xl">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[74px]" />
        ))}
      </div>
    </div>
  );
}
/** The one action every record page shares. */
export function LogFab({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="press fixed bottom-[calc(96px+var(--safe-bottom))] right-4 z-10 flex h-16 items-center gap-2 rounded-[20px] bg-brand pl-5 pr-6 text-lg font-semibold text-brand-foreground shadow-lg shadow-black/30 active:rounded-4xl"
    >
      <Plus className="size-6" />
      Log
    </button>
  );
}
function MileageButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      aria-label="Update odometer"
      onClick={onClick}
      className="press flex h-12 shrink-0 items-center gap-2 rounded-full bg-raised px-4 font-display text-xl active:rounded-2xl"
    >
      <Gauge className="size-5 text-primary" />
      {children}
    </button>
  );
}

function Hero({
  item: i,
  bike,
  onLog,
}: {
  item: DashboardItem;
  bike: boolean;
  onLog: () => void;
}) {
  const [first] = limits(i),
    calm = i.status === "UPCOMING";
  return (
    <section
      className={
        "relative overflow-hidden rounded-4xl p-6 " +
        (calm
          ? "bg-raised text-foreground"
          : i.status === "OVERDUE"
            ? "bg-overdue text-background"
            : "bg-brand text-brand-foreground")
      }
    >
      <span
        className={
          "cookie absolute -right-5 -top-5 flex size-32 items-center justify-center " +
          (calm ? "bg-brand text-brand-foreground" : "bg-current")
        }
      >
        {calm ? (
          <Check className="size-12" strokeWidth={2.5} />
        ) : (
          <Wrench
            className={
              "size-11 " +
              (i.status === "OVERDUE" ? "text-overdue" : "text-brand")
            }
          />
        )}
      </span>
      <p className="pr-28 font-medium text-current">
        {calm
          ? "All caught up. Next:"
          : i.status === "OVERDUE"
            ? "Overdue"
            : "Due soon"}
      </p>
      <h2 className="mt-1 min-h-14 pr-28 text-2xl leading-tight">
        {i.templateName}
      </h2>
      {first && (
        <>
          <p className="mt-3 flex items-baseline gap-2 text-current">
            <span className="font-display text-7xl leading-none tracking-tight">
              {number(Math.abs(first.left))}
            </span>
            <span className="text-xl font-medium">
              {first.unit} {first.left <= 0 ? "over" : "left"}
            </span>
          </p>
          <div
            role="meter"
            aria-label={i.templateName + " interval used"}
            aria-valuenow={Math.round(used(first.left, first.interval) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-4 flex h-3 items-center gap-1"
          >
            <span
              className={
                "wave h-3 min-w-6 " + (calm ? "bg-brand" : "bg-current")
              }
              style={{ width: used(first.left, first.interval) * 100 + "%" }}
            />
            <span className="h-1 flex-1 rounded-full bg-current opacity-30" />
          </div>
        </>
      )}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-sm text-current">
          {dueText(i)}
          {bike && <span className="block">{i.motorcycleName}</span>}
        </p>
        <button
          onClick={onLog}
          className="press h-12 shrink-0 rounded-full bg-background px-5 font-semibold text-foreground active:rounded-2xl"
        >
          Mark done
        </button>
      </div>
    </section>
  );
}

function TaskRow({
  item: i,
  bike,
  onClick,
  menu,
}: {
  item: DashboardItem;
  bike?: boolean;
  onClick: () => void;
  menu?: ReactNode;
}) {
  const [first] = limits(i);
  return (
    <li className="flex items-center bg-card">
      <button
        onClick={onClick}
        className="min-w-0 flex-1 px-4 py-3 text-left active:bg-accent"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-semibold">
            {i.templateName}
          </span>
          {first && (
            <span className="shrink-0 font-display text-xl">
              {number(Math.abs(first.left))} {first.unit}
              {first.left <= 0 && " over"}
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {dueText(i)}
          {bike && " · " + i.motorcycleName}
        </span>
        {first && (
          <span
            role="meter"
            aria-label={i.templateName + " interval used"}
            aria-valuenow={Math.round(used(first.left, first.interval) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 block h-1 rounded-full bg-secondary"
          >
            <span
              className="block h-full rounded-full"
              style={{
                width: used(first.left, first.interval) * 100 + "%",
                background: statusColor(i.status),
              }}
            />
          </span>
        )}
      </button>
      {menu && <span className="shrink-0 pr-2">{menu}</span>}
    </li>
  );
}

function BikeChips({
  bikes,
  filter,
  onFilter,
}: {
  bikes: Motorcycle[];
  filter: string;
  onFilter: (id: string) => void;
}) {
  if (bikes.length < 2) return null;
  return (
    <div
      role="group"
      aria-label="Filter bike"
      className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
    >
      {[{ id: "", name: "All bikes" }, ...bikes].map((b) => (
        <button
          key={b.id}
          aria-pressed={filter === b.id}
          onClick={() => onFilter(b.id)}
          className={
            "press h-11 shrink-0 px-4 font-medium " +
            (filter === b.id
              ? "rounded-2xl bg-brand text-brand-foreground"
              : "rounded-full bg-raised")
          }
        >
          {b.name}
        </button>
      ))}
    </div>
  );
}

export function PhoneDashboard({
  bikes,
  items,
  logs,
  filter,
  onFilter,
  onLog,
  onMileage,
  onAddSchedule,
  addBike,
}: {
  bikes: Motorcycle[];
  items: DashboardItem[];
  logs: ServiceLog[];
  filter: string;
  onFilter: (id: string) => void;
  onLog: (i: DashboardItem) => void;
  onMileage: (bike?: string) => void;
  onAddSchedule: () => void;
  addBike: ReactNode;
}) {
  const [all, showAll] = useState(false);
  const one =
      bikes.find((b) => b.id === filter) ||
      (bikes.length === 1 ? bikes[0] : undefined),
    mine = (id: string) => !filter || id === filter,
    [next, ...rest] = items.filter((i) => mine(i.motorcycleId)).sort(byUrgency),
    due = rest.filter((i) => i.status !== "UPCOMING"),
    onTrack = rest.filter((i) => i.status === "UPCOMING"),
    row = (i: DashboardItem) => (
      <TaskRow
        key={i.scheduleId}
        item={i}
        bike={!one}
        onClick={() => onLog(i)}
      />
    );
  return (
    <>
      <PhoneHeader title={one?.name || "Moto Mate"}>
        {bikes.length > 0 && (
          <MileageButton onClick={() => onMileage(one?.id)}>
            {one ? number(one.currentMileage) + " km" : "Mileage"}
          </MileageButton>
        )}
      </PhoneHeader>
      <BikeChips bikes={bikes} filter={filter} onFilter={onFilter} />
      {next ? (
        <Hero item={next} bike={!one} onLog={() => onLog(next)} />
      ) : (
        <div className="rounded-4xl bg-card p-4">
          {bikes.length ? (
            <Empty
              action={<Button onClick={onAddSchedule}>Add schedule</Button>}
            >
              No active schedules.
            </Empty>
          ) : (
            <Empty icon={Bike} action={addBike}>
              Add your bike to see what it needs next.
            </Empty>
          )}
        </div>
      )}
      {due.length > 0 && (
        <Section title="Also needs attention">
          <Rows>{due.map(row)}</Rows>
        </Section>
      )}
      {onTrack.length > 0 && (
        <Section title="Coming up">
          <Rows>
            {(all ? onTrack : onTrack.slice(0, shownOnTrack)).map(row)}
          </Rows>
          {onTrack.length > shownOnTrack && (
            <Button
              variant="ghost"
              className="mt-1 h-12 w-full"
              aria-expanded={all}
              onClick={() => showAll(!all)}
            >
              {all ? "Show fewer" : "Show all " + onTrack.length}
              <ChevronDown className={"press " + (all ? "rotate-180" : "")} />
            </Button>
          )}
        </Section>
      )}
      {bikes.length > 0 && (
        <Section
          title="Recent visits"
          action={
            <Link
              className="flex min-h-11 items-center font-medium text-primary"
              to="/history"
            >
              View all
            </Link>
          }
        >
          <Visits
            logs={logs.filter((l) => mine(l.motorcycleId))}
            bikes={bikes}
            limit={2}
          />
        </Section>
      )}
    </>
  );
}

function Visits({
  logs,
  bikes,
  limit,
  onEdit,
}: {
  logs: ServiceLog[];
  bikes: Motorcycle[];
  limit?: number;
  onEdit?: (log: ServiceLog) => void;
}) {
  const visits = groupVisits(logs).slice(0, limit);
  if (!visits.length)
    return (
      <div className="rounded-3xl bg-card p-4">
        <Empty icon={BookOpen}>No service records yet.</Empty>
      </div>
    );
  return (
    <ol className="grid gap-3">
      {visits.map((visit, index) => {
        const [first] = visit,
          year = first.dateOfService.slice(0, 4),
          [month, day] = [
            shortDate(first.dateOfService).replace(/[\d\s]/g, ""),
            Number(first.dateOfService.slice(8, 10)),
          ],
          costs = visit.filter((l) => l.cost != null);
        return (
          <li key={first.id}>
            {!limit &&
              year !== visits[index - 1]?.[0].dateOfService.slice(0, 4) && (
                <h2
                  className={
                    "mb-3 px-1 font-display text-3xl " + (index ? "mt-4" : "")
                  }
                >
                  {year}
                </h2>
              )}
            <div className="flex gap-4 rounded-3xl bg-card p-3">
              <time
                dateTime={first.dateOfService}
                className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-secondary"
              >
                <span className="font-display text-2xl leading-none">
                  {day}
                </span>
                <span className="text-sm text-muted-foreground">{month}</span>
              </time>
              <div className="min-w-0 flex-1 py-1">
                <p className="flex flex-wrap justify-between gap-x-3 text-sm">
                  <span>
                    {number(first.mileageAtService)} km
                    {bikes.length > 1 &&
                      " · " +
                        (bikes.find((b) => b.id === first.motorcycleId)?.name ||
                          "Removed bike")}
                  </span>
                  {costs.length > 0 && (
                    <span className="font-medium text-foreground">
                      {money(costs.reduce((a, l) => a + Number(l.cost), 0))}
                    </span>
                  )}
                </p>
                <ul className="mt-1 grid gap-1">
                  {visit.map((l) => (
                    <li key={l.id}>
                      {onEdit ? (
                        <button
                          type="button"
                          className="-mx-2 flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2 text-left font-medium active:bg-accent"
                          aria-label={"Edit " + l.templateName}
                          onClick={() => onEdit(l)}
                        >
                          {l.templateName || "Removed task"}
                          <Pencil className="size-4 shrink-0 text-muted-foreground" />
                        </button>
                      ) : (
                        <span className="font-medium">
                          {l.templateName || "Removed task"}
                        </span>
                      )}
                      {l.notes && (
                        <p className="break-words text-sm">{l.notes}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function PhoneGarage({
  bikes,
  items,
  logs,
  onMileage,
}: {
  bikes: Motorcycle[];
  items: DashboardItem[];
  logs: ServiceLog[];
  onMileage: (bike: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4">
      {bikes.map((b) => {
        const count = (s: string) =>
            items.filter((i) => i.motorcycleId === b.id && i.status === s)
              .length,
          attention = ["OVERDUE", "DUE_SOON"].filter(count),
          last = lastServiceDate(logs, b.id);
        return (
          <article
            key={b.id}
            className="press relative rounded-4xl bg-card p-5 active:scale-[0.98]"
          >
            <Link
              to={"/bikes/" + b.id}
              aria-label={"Open " + b.name}
              className="absolute inset-0 rounded-4xl"
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-2xl">{b.name}</h2>
                <p className="truncate">
                  {[b.year, b.make, b.model].filter(Boolean).join(" ")}
                </p>
              </div>
              {b.licensePlate && (
                <span className="shrink-0 rounded-lg border-2 border-foreground/70 px-2 py-0.5 font-display text-lg tracking-wide">
                  {b.licensePlate}
                </span>
              )}
            </div>
            <div className="my-5 flex items-baseline gap-2 *:first:text-6xl">
              <Headline value={b.currentMileage} />
              <span className="text-lg text-muted-foreground">km</span>
            </div>
            <div className="flex items-end justify-between gap-3">
              <div className="grid gap-1 text-sm">
                {attention.length ? (
                  attention.map((s) => (
                    <span key={s} className="flex items-center gap-1.5">
                      <Status value={s} /> <b>{count(s)}</b>
                    </span>
                  ))
                ) : count("UPCOMING") ? (
                  <Status value="UPCOMING" />
                ) : null}
                <span className="text-muted-foreground">
                  {last
                    ? "Last service " + date(last)
                    : "No services yet"}
                </span>
              </div>
              <Button
                variant="secondary"
                className="relative h-12 px-5"
                onClick={() => onMileage(b.id)}
              >
                Update odometer
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function PhoneBike({
  bike,
  items,
  logs,
  onLog,
  onMileage,
  onAddSchedule,
  onEdit,
  scheduleMenu,
}: {
  bike: MotorcycleDetail;
  items: DashboardItem[];
  logs: ServiceLog[];
  onLog: (s: Schedule) => void;
  onMileage: () => void;
  onAddSchedule: () => void;
  /** Saves the bike with some of its details changed. */
  onEdit: (changed: FieldValues) => Promise<unknown>;
  scheduleMenu: (s: Schedule) => ReactNode;
}) {
  const active = bike.schedules
      .flatMap((s) => {
        const item = s.isActive && items.find((i) => i.scheduleId === s.id);
        return item ? [{ s, item }] : [];
      })
      .sort((a, b) => byUrgency(a.item, b.item)),
    others = bike.schedules.filter((s) => !active.some((a) => a.s === s));
  return (
    <>
      <section className="flex items-end justify-between gap-3 rounded-4xl bg-raised p-5">
        <div>
          <p>Odometer</p>
          <div className="mt-1 flex items-baseline gap-2 *:first:text-6xl">
            <Headline value={bike.currentMileage} />
            <span className="text-lg text-muted-foreground">km</span>
          </div>
        </div>
        <Button
          aria-label="Update odometer"
          className="h-12 px-5"
          onClick={onMileage}
        >
          Update
        </Button>
      </section>
      <Section
        title="Schedules"
        action={
          <Button
            variant="secondary"
            className="h-11 bg-raised"
            onClick={onAddSchedule}
          >
            <Plus />
            Add
          </Button>
        }
      >
        {bike.schedules.length ? (
          <div className="grid gap-5">
            {statuses.map((status) => {
              const rows = active.filter((a) => a.item.status === status);
              return rows.length ? (
                <div key={status}>
                  <div className="mb-2 px-1">
                    <Status value={status} />
                  </div>
                  <Rows>
                    {rows.map(({ s, item }) => (
                      <TaskRow
                        key={s.id}
                        item={item}
                        onClick={() => onLog(s)}
                        menu={scheduleMenu(s)}
                      />
                    ))}
                  </Rows>
                </div>
              ) : null;
            })}
            {others.length > 0 && (
              <Rows>
                {others.map((s) => (
                  <li
                    key={s.id}
                    className="flex min-h-16 items-center gap-3 bg-card pl-4 pr-2"
                  >
                    <span className="mr-auto min-w-0 truncate font-semibold">
                      {s.templateName}
                    </span>
                    {s.isActive ? (
                      <span className="text-sm text-muted-foreground">
                        Status unavailable
                      </span>
                    ) : (
                      <Status value="PAUSED" />
                    )}
                    {scheduleMenu(s)}
                  </li>
                ))}
              </Rows>
            )}
          </div>
        ) : (
          <div className="rounded-3xl bg-card p-4">
            <Empty>No schedules yet.</Empty>
          </div>
        )}
      </Section>
      <Section title="Recent visits">
        <Visits logs={bike.recentServiceLogs} bikes={[]} limit={3} />
      </Section>
      <Panel title="Odometer over time" className="mt-7">
        <OdometerChart
          logs={logs.filter((l) => l.motorcycleId === bike.id)}
          bikes={[bike]}
        />
      </Panel>
      <SettingsSection title="Bike details">
        <SettingsFields
          fields={bikeFields}
          values={bikeValues(bike)}
          save={onEdit}
        />
      </SettingsSection>
    </>
  );
}

export function PhoneHistory({
  onEdit,
  clear,
  bikes,
  logs,
  visits,
  filter,
  onFilter,
  task,
  onTask,
  from,
  onFrom,
  to,
  onTo,
}: {
  onEdit: (log: ServiceLog) => void;
  /** Drops the search and every filter. */
  clear: () => void;
  bikes: Motorcycle[];
  /** Everything, for the charts. */
  logs: ServiceLog[];
  /** The searched list, or what to show while there is none. */
  visits: ServiceLog[] | ReactNode;
  filter: string;
  onFilter: (id: string) => void;
  task: string;
  onTask: (v: string) => void;
  from: string;
  onFrom: (v: string) => void;
  to: string;
  onTo: (v: string) => void;
}) {
  const [view, setView] = useState("Visits"),
    [dates, showDates] = useState(false),
    charted = logs.filter((l) => !filter || l.motorcycleId === filter);
  return (
    <>
      <div role="group" aria-label="View" className="mb-4 flex gap-1">
        {["Visits", "Trends"].map((v) => (
          <button
            key={v}
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={
              "press h-12 flex-1 font-semibold " +
              (view === v
                ? "rounded-3xl bg-brand text-brand-foreground"
                : "rounded-lg bg-raised first:rounded-l-3xl last:rounded-r-3xl")
            }
          >
            {v}
          </button>
        ))}
      </div>
      <BikeChips bikes={bikes} filter={filter} onFilter={onFilter} />
      {view === "Trends" ? (
        <div className="grid gap-4">
          <Panel title="Odometer timeline">
            <OdometerChart logs={charted} bikes={bikes} />
          </Panel>
          <Panel title="Services per month">
            <MonthChart logs={charted} />
          </Panel>
          <Panel title="Spend">
            <MonthChart logs={charted} spend />
          </Panel>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Task search"
                placeholder="Search tasks"
                className="h-12 rounded-full bg-card pl-12"
                value={task}
                onChange={(e) => onTask(e.target.value)}
              />
            </div>
            <Button
              variant={from || to ? "default" : "secondary"}
              size="icon"
              className={"size-12 " + (from || to ? "" : "bg-raised")}
              aria-label="Filter by date"
              aria-expanded={dates}
              onClick={() => showDates(!dates)}
            >
              <SlidersHorizontal className="size-5" />
            </Button>
          </div>
          {dates && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Label className="grid gap-1">
                From
                <Input
                  type="date"
                  value={from}
                  onChange={(e) => onFrom(e.target.value)}
                />
              </Label>
              <Label className="grid gap-1">
                To
                <Input
                  type="date"
                  value={to}
                  onChange={(e) => onTo(e.target.value)}
                />
              </Label>
            </div>
          )}
          {!Array.isArray(visits) ? (
            <div className="mt-4">{visits}</div>
          ) : !visits.length && (task || from || to || filter) ? (
            <div className="mt-4 rounded-3xl bg-card p-4">
              <Empty
                icon={Search}
                action={
                  <Button variant="secondary" onClick={clear}>
                    Clear filters
                  </Button>
                }
              >
                No service records match these filters.
              </Empty>
            </div>
          ) : (
            <div className="mt-4">
              <Visits
                logs={visits as ServiceLog[]}
                bikes={bikes}
                onEdit={onEdit}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
