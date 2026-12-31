import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Gauge,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useApp, useUp, within, type Editor } from "./app-context";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { visitsOf, workText, type Visit } from "./display";
import { date, money, number, shortDate } from "./format";
import { LoadError, MaintenanceTabs, NoBike } from "./Maintenance";
import { PageHeader, PageLoading } from "./page";
import { useBikeName, useHistory } from "./queries";
import { SettingsRow } from "./settings";
import { Empty, FormSelect, Overlay, Rows } from "./ui";
import { usePhone } from "./use-phone";
import { MonthChart, OdometerChart, Panel } from "./visuals";
import type { History, Motorcycle, OdometerReading } from "./types";

/** One line of the history: a visit or an odometer reading. */
type Entry = {
  id: string;
  motorcycleId: string;
  date: string;
  enteredAt: string;
  mileage: number;
  visit?: Visit;
  reading?: OdometerReading;
};
const entriesOf = (h: History): Entry[] =>
  [
    ...visitsOf(h).map((visit) => ({
      id: visit.id,
      motorcycleId: visit.motorcycleId,
      date: visit.date,
      enteredAt: visit.enteredAt,
      mileage: visit.mileage,
      visit,
    })),
    ...h.readings.map((reading) => ({
      id: reading.id,
      motorcycleId: reading.motorcycleId,
      date: reading.dateRead,
      enteredAt: reading.createdAt,
      mileage: reading.mileage,
      reading,
    })),
  ].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      Date.parse(b.enteredAt) - Date.parse(a.enteredAt),
  );
const notesOf = (v: Visit) =>
  [...v.logs, ...v.others, v]
    .map((x) => x.notes)
    .filter(Boolean)
    .join("; ");
const readingName = (r: OdometerReading) =>
  r.source === "STARTING" ? "Starting odometer" : "Odometer";

const noFilters = { task: "", kind: "", from: "", to: "" };
type Filters = typeof noFilters & { all: boolean };
const matches = (e: Entry, f: Filters, bikeId?: string) =>
  (f.all || e.motorcycleId === bikeId) &&
  (!f.kind || (f.kind === "services") === !!e.visit) &&
  (!f.from || e.date >= f.from) &&
  (!f.to || e.date <= f.to) &&
  (!f.task ||
    (!!e.visit &&
      [workText(e.visit), notesOf(e.visit)].some((w) =>
        w.toLowerCase().includes(f.task.trim().toLowerCase()),
      )));

/** Whether to look at the chosen bike or at every bike there ever was. */
export function BikeScope({
  all,
  onChange,
}: {
  all: boolean;
  onChange: (all: boolean) => void;
}) {
  const { bike, bikes } = useApp(),
    { data } = useHistory();
  if (bikes.length + (data?.removedBikes.length ?? 0) < 2) return null;
  return (
    <FormSelect
      aria-label="Bikes"
      value={all ? "all" : "one"}
      onChange={(e) => onChange(e.target.value === "all")}
    >
      {bike && <option value="one">{bike.name}</option>}
      <option value="all">All bikes</option>
    </FormSelect>
  );
}

const shownAtOnce = 60;

export function HistoryPage({ visitId }: { visitId?: string }) {
  const { bike } = useApp(),
    history = useHistory(),
    phone = usePhone(),
    up = useUp(),
    // Without a bike in use, only removed ones have a history.
    [chosen, choose] = useState<Filters>({ ...noFilters, all: false }),
    filters = { ...chosen, all: chosen.all || !bike },
    [filtering, showFilters] = useState(false),
    [shown, show] = useState(shownAtOnce),
    bikeName = useBikeName();
  const entries = history.data ? entriesOf(history.data) : [],
    found = entries.filter((e) => matches(e, filters, bike?.id)),
    narrowed = !!(filters.task || filters.kind || filters.from || filters.to),
    visit = entries.find(
      (e) =>
        e.visit &&
        (e.id === visitId || e.visit.logs.some((l) => l.id === visitId)),
    )?.visit,
    gone = <Empty>This visit was deleted.</Empty>;
  if (phone && visitId)
    return (
      <>
        <PageHeader title={visit ? "Visit, " + date(visit.date) : "Visit"} up />
        {visit ? (
          <VisitPage visit={visit} />
        ) : history.data ? (
          gone
        ) : (
          <PageLoading />
        )}
      </>
    );
  const set = (changed: Partial<Filters>) => {
    choose({ ...chosen, ...changed });
    show(shownAtOnce);
  };
  const clear = (
    <Button variant="ghost" onClick={() => set(noFilters)}>
      Clear filters
    </Button>
  );
  const list = {
    entries: found.slice(0, shown),
    naming: filters.all,
  };
  const inScope = (x: { motorcycleId: string }) =>
    filters.all || x.motorcycleId === bike?.id;
  const charts = history.data && (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Odometer over time">
        <OdometerChart
          history={history.data}
          bikeIds={[
            ...new Set(entries.filter(inScope).map((e) => e.motorcycleId)),
          ]}
          name={bikeName}
        />
      </Panel>
      <Panel title="Services per month">
        <MonthChart
          series={[
            {
              name: "Services",
              color: "var(--chart-service)",
              rows: history.data.serviceLogs
                .filter(inScope)
                .map((l) => ({ date: l.dateOfService, amount: 1 })),
            },
          ]}
        />
      </Panel>
    </div>
  );
  return (
    <>
      <PageHeader title="Maintenance" bike />
      <MaintenanceTabs at="history" />
      {!history.data ? (
        history.error ? (
          <LoadError retry={() => history.refetch()} />
        ) : (
          <PageLoading />
        )
      ) : !entries.length ? (
        bike ? (
          <Empty icon={BookOpen}>
            Nothing logged yet. Services and odometer readings appear here.
          </Empty>
        ) : (
          <NoBike />
        )
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-2 md:gap-3">
            <div className="relative min-w-0 flex-1 md:max-w-60">
              <Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground md:left-2.5 md:size-4" />
              <Input
                type="search"
                aria-label="Search history"
                placeholder="Search tasks and notes"
                className="max-md:h-12 max-md:rounded-full max-md:pl-12 md:pl-8"
                value={filters.task}
                onChange={(e) => set({ task: e.target.value })}
              />
            </div>
            <Button
              variant="secondary"
              size="icon"
              className="size-12 md:hidden"
              aria-label="Filters"
              aria-expanded={filtering}
              onClick={() => showFilters(!filtering)}
            >
              <SlidersHorizontal className="size-5" />
            </Button>
            {(!phone || filtering) && (
              <div className="grid basis-full grid-cols-2 items-end gap-2 md:flex md:basis-auto md:gap-3 md:[&_input]:w-38">
                <BikeScope all={filters.all} onChange={(all) => set({ all })} />
                <FormSelect
                  aria-label="Kind"
                  value={filters.kind}
                  onChange={(e) => set({ kind: e.target.value })}
                >
                  <option value="">Everything</option>
                  <option value="services">Services</option>
                  <option value="readings">Odometer readings</option>
                </FormSelect>
                {(["from", "to"] as const).map((k) => (
                  <Label key={k} className="grid gap-1">
                    {k === "from" ? "From" : "To"}
                    <Input
                      type="date"
                      value={filters[k]}
                      onChange={(e) => set({ [k]: e.target.value })}
                    />
                  </Label>
                ))}
                {narrowed && clear}
              </div>
            )}
          </div>
          {!found.length ? (
            <Empty action={narrowed && clear}>
              {narrowed
                ? "Nothing matches these filters."
                : "Nothing logged for this bike yet."}
            </Empty>
          ) : phone ? (
            <PhoneList {...list} />
          ) : (
            <Ledger {...list} />
          )}
          {found.length > shown && (
            <Button
              variant="secondary"
              className="mx-auto mt-4 flex max-md:h-12"
              onClick={() => show(shown + shownAtOnce)}
            >
              Show {Math.min(shownAtOnce, found.length - shown)} more
            </Button>
          )}
          {phone ? (
            <details className="group/fold mt-6">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-1">
                <h2>Trends</h2>
                <ChevronDown className="size-5 text-muted-foreground transition-transform group-open/fold:rotate-180" />
              </summary>
              {charts}
            </details>
          ) : (
            <div className="mt-6">{charts}</div>
          )}
        </>
      )}
      {visitId && history.data && (
        <Overlay
          side
          title={visit ? "Visit, " + date(visit.date) : "Visit"}
          close={up}
        >
          {() => (visit ? <VisitPage visit={visit} /> : gone)}
        </Overlay>
      )}
    </>
  );
}
/** Opens an entry, unless its bike was removed: those are only kept to read. */
function useOpenEntry() {
  const { open, bikes } = useApp(),
    navigate = useNavigate();
  return (e: Entry) =>
    e.visit
      ? () => navigate("/maintenance/history/" + e.visit!.id, { state: within })
      : bikes.some((b) => b.id === e.motorcycleId)
        ? () =>
            open({
              kind: "mileage",
              bike: e.motorcycleId,
              reading: e.reading,
            })
        : undefined;
}
type ListProps = {
  entries: Entry[];
  /** Says which bike each entry is about. */
  naming: boolean;
};
const yearOf = (e?: Entry) => e?.date.slice(0, 4);
/** Tasks logged more than once in a visit. */
function twice(v: Visit) {
  const seen = new Set<string>();
  return v.logs.some((l) => {
    const key = l.templateId || l.templateName.trim().toLowerCase();
    return seen.has(key) || !seen.add(key);
  });
}
const Twice = () => (
  <Badge variant="secondary" className="font-normal">
    logged twice
  </Badge>
);

function PhoneList({ entries, naming }: ListProps) {
  const opener = useOpenEntry(),
    bikeName = useBikeName();
  const years = [...new Set(entries.map(yearOf))];
  return (
    <div className="grid gap-5">
      {years.map((year) => (
        <section key={year}>
          <h2 className="mb-2 px-1 font-display text-2xl">{year}</h2>
          <Rows>
            {entries
              .filter((e) => yearOf(e) === year)
              .map((e) => {
                const onOpen = opener(e),
                  Box = onOpen ? "button" : "div";
                return (
                  <li key={e.id} className="bg-card">
                    <Box
                      onClick={onOpen}
                      className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-accent"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="font-semibold">
                            {shortDate(e.date)}
                            <span className="ml-3 font-normal text-muted-foreground">
                              {number(e.mileage)} km
                            </span>
                          </span>
                          {e.visit?.total != null && (
                            <span>{money(e.visit.total)}</span>
                          )}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {e.visit
                            ? workText(e.visit)
                            : readingName(e.reading!)}
                          {naming && " · " + bikeName(e.motorcycleId)}
                        </span>
                        {e.visit && twice(e.visit) && <Twice />}
                      </span>
                      {onOpen && (
                        <ChevronRight className="-mr-1 size-5 text-muted-foreground" />
                      )}
                    </Box>
                  </li>
                );
              })}
          </Rows>
        </section>
      ))}
    </div>
  );
}

function Ledger({ entries, naming }: ListProps) {
  const opener = useOpenEntry(),
    bikeName = useBikeName();
  return (
    <div className="rounded-lg border bg-card">
      <Table className="table-fixed" style={{ minWidth: naming ? 860 : 700 }}>
        <colgroup>
          <col style={{ width: 110 }} />
          <col style={{ width: 120 }} />
          <col />
          <col style={{ width: "28%" }} />
          <col style={{ width: 120 }} />
          {naming && <col style={{ width: 160 }} />}
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">Odometer</TableHead>
            <TableHead className="pl-6">What</TableHead>
            <TableHead>Notes</TableHead>
            <TableHead className="text-right">Cost</TableHead>
            {naming && <TableHead>Bike</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.flatMap((e, i) => {
            const onOpen = opener(e),
              what = e.visit ? workText(e.visit) : readingName(e.reading!),
              notes = e.visit && notesOf(e.visit);
            const year = yearOf(e) !== yearOf(entries[i - 1]) && (
              <TableRow
                key={yearOf(e)}
                className="bg-muted/40 hover:bg-muted/40"
              >
                <TableCell
                  colSpan={naming ? 6 : 5}
                  className="py-1.5 text-sm font-semibold text-muted-foreground"
                >
                  {yearOf(e)}
                </TableCell>
              </TableRow>
            );
            return [
              year,
              <TableRow
                key={e.id}
                className={onOpen && "cursor-pointer"}
                onClick={onOpen}
              >
                <TableCell className="h-10" title={date(e.date)}>
                  {shortDate(e.date)}
                </TableCell>
                <TableCell className="text-right">
                  {number(e.mileage)} km
                </TableCell>
                <TableCell className="pl-6">
                  <span className="flex min-w-0 items-center gap-2">
                    {!e.visit && (
                      <Gauge className="size-4 text-muted-foreground" />
                    )}
                    {onOpen ? (
                      <button
                        className="min-w-0 truncate text-left hover:underline"
                        title={what}
                        onClick={(click) => {
                          click.stopPropagation();
                          onOpen();
                        }}
                      >
                        {what}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate" title={what}>
                        {what}
                      </span>
                    )}
                    {e.visit && twice(e.visit) && <Twice />}
                  </span>
                </TableCell>
                <TableCell>
                  <span
                    className="block truncate text-muted-foreground"
                    title={notes}
                  >
                    {notes}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  {e.visit?.total != null && money(e.visit.total)}
                </TableCell>
                {naming && (
                  <TableCell>
                    <span className="block truncate">
                      {bikeName(e.motorcycleId)}
                    </span>
                  </TableCell>
                )}
              </TableRow>,
            ];
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function VisitPage({ visit }: { visit: Visit }) {
  const { open, bikes } = useApp(),
    bikeName = useBikeName(),
    editable = bikes.some((b: Motorcycle) => b.id === visit.motorcycleId),
    change = (more?: Partial<Editor>) =>
      open({ kind: "log", bike: visit.motorcycleId, visit, ...more }),
    onClick = editable ? () => change() : undefined;
  return (
    <div className="grid gap-5">
      <div className="md:rounded-lg md:border">
        <Rows>
          <SettingsRow label="Bike" value={bikeName(visit.motorcycleId)} />
          <SettingsRow
            label="Date"
            value={date(visit.date)}
            onClick={onClick}
          />
          <SettingsRow
            label="Odometer"
            value={number(visit.mileage) + " km"}
            onClick={onClick}
          />
        </Rows>
      </div>
      <section>
        <h2 className="mb-2 px-1">Work done</h2>
        <div className="md:rounded-lg md:border">
          <Rows>
            {[
              ...visit.logs.map((l) => ({ ...l, name: l.templateName })),
              ...visit.others,
            ].map((x, i) => (
              <SettingsRow
                key={i}
                label={x.name}
                detail={x.notes}
                value={x.cost != null ? money(x.cost) : undefined}
                onClick={onClick}
              />
            ))}
            {visit.total != null && (
              <SettingsRow
                label="Total"
                detail={
                  visit.notItemised > 0 &&
                  money(visit.notItemised) + " not itemised"
                }
                value={money(visit.total)}
                onClick={onClick}
              />
            )}
            {visit.notes && (
              <SettingsRow
                label="Notes"
                detail={visit.notes}
                onClick={onClick}
              />
            )}
          </Rows>
        </div>
      </section>
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="max-md:h-12"
            onClick={() => change()}
          >
            Add a service
          </Button>
          {visit.updatedAt && (
            <Button
              variant="ghost"
              className="text-destructive max-md:h-12"
              onClick={() => change({ remove: true })}
            >
              Delete visit
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
