import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Fuel } from "lucide-react";
import { useApp, within } from "./app-context";
import { visitsOf, workText } from "./display";
import { date, money, number, today } from "./format";
import { BikeScope } from "./History";
import { LoadError, NoBike } from "./Maintenance";
import { PageHeader, PageLoading } from "./page";
import { useBikeName, useHistory } from "./queries";
import { SettingsRow } from "./settings";
import { Empty, Rows, Section } from "./ui";
import { MonthChart, Panel } from "./visuals";

export function Costs() {
  const { bike, bikes, open } = useApp(),
    history = useHistory(),
    bikeName = useBikeName(),
    [chosen, setAll] = useState(false),
    all = chosen || !bike;
  const visits = (history.data ? visitsOf(history.data) : []).filter(
      (v) => all || v.motorcycleId === bike.id,
    ),
    fills = (history.data?.fuel ?? [])
      .filter((f) => all || f.motorcycleId === bike.id)
      .sort(
        (a, b) =>
          b.dateFilled.localeCompare(a.dateFilled) || b.mileage - a.mileage,
      ),
    paid = visits.filter((v) => v.total != null),
    year = today().slice(0, 4),
    thisYear = paid
      .filter((v) => v.date.startsWith(year))
      .reduce((sum, v) => sum + v.total!, 0);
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
          {!bike && !visits.length ? (
            <NoBike />
          ) : !paid.length && !fills.length ? (
            <Empty icon={Fuel}>
              No fuel or costs yet. Log a fill-up, or add what you paid to a
              service.
            </Empty>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Panel>
                <p>Services in {year}</p>
                <p className="mb-4 font-display text-4xl text-foreground">
                  {money(thisYear)}
                </p>
                <MonthChart
                  spend
                  rows={visits.map((v) => ({ date: v.date, amount: v.total }))}
                />
              </Panel>
              <Section title="Fill-ups">
                {fills.length ? (
                  <div className="md:rounded-lg md:border">
                    <Rows>
                      {fills.map((f) => (
                        <SettingsRow
                          key={f.id}
                          label={
                            date(f.dateFilled) +
                            ", " +
                            number(f.mileage) +
                            " km"
                          }
                          detail={
                            f.litres +
                            " L" +
                            (f.fullTank ? "" : ", partial fill") +
                            (all ? " · " + bikeName(f.motorcycleId) : "")
                          }
                          value={f.paid == null ? undefined : money(f.paid)}
                          onClick={
                            bikes.some((b) => b.id === f.motorcycleId)
                              ? () =>
                                  open({
                                    kind: "fuel",
                                    bike: f.motorcycleId,
                                    fuel: f,
                                  })
                              : undefined
                          }
                        />
                      ))}
                    </Rows>
                  </div>
                ) : (
                  <Empty icon={Fuel}>No fill-ups yet.</Empty>
                )}
              </Section>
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
            </div>
          )}
        </>
      )}
    </>
  );
}
