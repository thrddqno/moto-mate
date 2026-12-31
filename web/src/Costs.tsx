import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Fuel } from "lucide-react";
import { useApp, within } from "./app-context";
import { Button } from "./components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { sum, visitsOf, workText } from "./display";
import { date, money, number, shortDate, today } from "./format";
import { average, economy, type Economy } from "./fuel";
import { BikeScope } from "./History";
import { LoadError, NoBike } from "./Maintenance";
import { PageHeader, PageLoading } from "./page";
import { useBikeName, useHistory } from "./queries";
import { Empty, Rows, Section } from "./ui";
import { usePhone } from "./use-phone";
import { MonthChart, Panel } from "./visuals";
import type { FuelFill } from "./types";

const oneDecimal = (v: number) => v.toFixed(1);
const shownAtOnce = 30;

export function Costs() {
  const { bike } = useApp(),
    history = useHistory(),
    phone = usePhone(),
    bikeName = useBikeName(),
    [chosen, setAll] = useState(false),
    [shown, show] = useState(shownAtOnce),
    all = chosen || !bike;
  const inScope = (x: { motorcycleId: string }) =>
      all || x.motorcycleId === bike.id,
    visits = (history.data ? visitsOf(history.data) : []).filter(inScope),
    fills = (history.data?.fuel ?? []).filter(inScope).sort(
      (a, b) =>
        // The reverse of the order they are measured in.
        b.dateFilled.localeCompare(a.dateFilled) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt),
    ),
    // Each bike by itself: one's tank says nothing about another's.
    measured = [...new Set(fills.map((f) => f.motorcycleId))].map((id) => ({
      id,
      results: economy(fills.filter((f) => f.motorcycleId === id)),
    })),
    results = new Map(measured.flatMap((m) => [...m.results])),
    averages = measured.flatMap(({ id, results }) => {
      const found = average(results.values());
      return found ? [{ id, ...found }] : [];
    }),
    paid = visits.filter((v) => v.total != null),
    year = today().slice(0, 4),
    fuelYear = sum(
      fills.filter((f) => f.dateFilled.startsWith(year)).map((f) => f.paid),
    ),
    serviceYear = sum(
      paid.filter((v) => v.date.startsWith(year)).map((v) => v.total),
    );
  const list = { fills: fills.slice(0, shown), results, naming: all };
  return (
    <>
      <PageHeader title="Fuel & costs" bike />
      {!history.data ? (
        history.error ? (
          <LoadError retry={() => history.refetch()} />
        ) : (
          <PageLoading card="h-40" />
        )
      ) : (
        <>
          <div className="mb-4 md:w-56">
            <BikeScope all={all} onChange={setAll} />
          </div>
          {!bike && !visits.length && !fills.length ? (
            <NoBike />
          ) : !paid.length && !fills.length ? (
            <Empty icon={Fuel}>
              No fuel or costs yet. Log a fill-up, or add what you paid to a
              service.
            </Empty>
          ) : (
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="grid min-w-0 gap-6">
                <Panel>
                  {averages.map((a) => (
                    <div key={a.id} className="mb-4">
                      <p className="font-display text-4xl text-foreground tabular-nums">
                        {oneDecimal(a.kmPerLitre)}{" "}
                        <span className="text-xl text-muted-foreground">
                          km/L
                        </span>
                      </p>
                      <p className="text-sm">
                        {all && bikeName(a.id) + ", "}
                        {all ? "average" : "Average"} of {a.tanks} full{" "}
                        {a.tanks === 1 ? "tank" : "tanks"}
                      </p>
                    </div>
                  ))}
                  {!averages.length && (
                    <p className="mb-4">
                      No fuel economy yet. It needs two full tanks in a row.
                    </p>
                  )}
                  <p className="flex items-baseline justify-between gap-3 border-t pt-4">
                    This year
                    <span className="font-display text-2xl text-foreground tabular-nums">
                      {money(sum([fuelYear, serviceYear]))}
                    </span>
                  </p>
                  <p className="mb-5 text-sm">
                    Fuel {money(fuelYear)} · Services {money(serviceYear)}
                  </p>
                  <MonthChart
                    spend
                    series={[
                      {
                        name: "Fuel",
                        color: "var(--chart-fuel)",
                        rows: fills.map((f) => ({
                          date: f.dateFilled,
                          amount: f.paid,
                        })),
                      },
                      {
                        name: "Services",
                        color: "var(--chart-service)",
                        rows: visits.map((v) => ({
                          date: v.date,
                          amount: v.total,
                        })),
                      },
                    ]}
                  />
                </Panel>
              </div>
              <div className="grid min-w-0 gap-6">
                <Section title="Fill-ups">
                  {!fills.length ? (
                    <Empty icon={Fuel}>No fill-ups yet.</Empty>
                  ) : phone ? (
                    <FillList {...list} />
                  ) : (
                    <FillTable {...list} />
                  )}
                  {fills.length > shown && (
                    <Button
                      variant="secondary"
                      className="mx-auto mt-4 flex max-md:h-12"
                      onClick={() => show(shown + shownAtOnce)}
                    >
                      Show {Math.min(shownAtOnce, fills.length - shown)} more
                    </Button>
                  )}
                </Section>
                {paid.length > 0 && (
                  <Section title="Services paid for">
                    <div className="md:rounded-lg md:border">
                      <Rows>
                        {paid.map((v) => (
                          <li key={v.id} className="bg-card">
                            <Link
                              to={"/maintenance/history/" + v.id}
                              state={within}
                              className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-accent/60"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block font-medium">
                                  {date(v.date)}
                                </span>
                                <span className="block truncate text-sm text-muted-foreground">
                                  {number(v.mileage)} km · {workText(v)}
                                  {all && " · " + bikeName(v.motorcycleId)}
                                </span>
                              </span>
                              <span>{money(v.total)}</span>
                              <ChevronRight className="-mr-1 size-5 text-muted-foreground" />
                            </Link>
                          </li>
                        ))}
                      </Rows>
                    </div>
                  </Section>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

type FillProps = {
  /** Latest first. */
  fills: FuelFill[];
  results: Map<string, Economy>;
  /** Says which bike each one is about. */
  naming: boolean;
};
/** Opens a fill-up, unless its bike was removed: those are only kept to read. */
function useOpenFill() {
  const { open, bikes } = useApp();
  return (f: FuelFill) =>
    bikes.some((b) => b.id === f.motorcycleId)
      ? () => open({ kind: "fuel", bike: f.motorcycleId, fuel: f })
      : undefined;
}

function FillList({ fills, results, naming }: FillProps) {
  const opener = useOpenFill(),
    bikeName = useBikeName();
  return (
    <Rows>
      {fills.map((f) => {
        const result = results.get(f.id)!,
          onOpen = opener(f),
          Box = onOpen ? "button" : "div";
        return (
          <li key={f.id} className="bg-card">
            <Box
              onClick={onOpen}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">
                    {date(f.dateFilled)}
                    <span className="ml-3 font-normal text-muted-foreground">
                      {number(f.mileage)} km
                    </span>
                  </span>
                  {"km" in result && (
                    <span>{oneDecimal(result.kmPerLitre)} km/L</span>
                  )}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {[
                    f.litres + " L",
                    f.paid != null && money(f.paid),
                    naming && bikeName(f.motorcycleId),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {"reason" in result && (
                  <span className="block text-sm text-muted-foreground">
                    {result.reason}
                  </span>
                )}
              </span>
              {onOpen && (
                <ChevronRight className="-mr-1 size-5 text-muted-foreground" />
              )}
            </Box>
          </li>
        );
      })}
    </Rows>
  );
}

function FillTable({ fills, results, naming }: FillProps) {
  const opener = useOpenFill(),
    bikeName = useBikeName();
  return (
    <div className="rounded-lg border bg-card">
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            {naming && <TableHead>Bike</TableHead>}
            {["Odometer", "Litres", "Paid", "₱ per litre", "Distance"].map(
              (name) => (
                <TableHead key={name} className="text-right">
                  {name}
                </TableHead>
              ),
            )}
            <TableHead className="text-right">km/L</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fills.map((f) => {
            const result = results.get(f.id)!,
              onOpen = opener(f);
            return (
              <TableRow
                key={f.id}
                className={onOpen && "cursor-pointer"}
                onClick={onOpen}
              >
                <TableCell className="h-10" title={date(f.dateFilled)}>
                  {onOpen ? (
                    <button
                      className="hover:underline"
                      onClick={(click) => {
                        click.stopPropagation();
                        onOpen();
                      }}
                    >
                      {shortDate(f.dateFilled)}
                    </button>
                  ) : (
                    shortDate(f.dateFilled)
                  )}
                </TableCell>
                {naming && (
                  <TableCell>
                    <span className="block max-w-32 truncate">
                      {bikeName(f.motorcycleId)}
                    </span>
                  </TableCell>
                )}
                <TableCell className="text-right">
                  {number(f.mileage)} km
                </TableCell>
                <TableCell className="text-right">{f.litres}</TableCell>
                <TableCell className="text-right">
                  {f.paid != null && money(f.paid)}
                </TableCell>
                <TableCell className="text-right">
                  {f.paid != null && money(f.paid / f.litres)}
                </TableCell>
                <TableCell className="text-right">
                  {"km" in result && number(result.km) + " km"}
                </TableCell>
                <TableCell className="text-right whitespace-normal">
                  {"km" in result ? (
                    oneDecimal(result.kmPerLitre)
                  ) : (
                    <span className="block min-w-28 text-sm text-muted-foreground">
                      {result.reason}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
