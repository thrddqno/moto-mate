import { used, remainder, statusColor, groupVisits } from "./display";

import type { ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { Link } from "react-router-dom";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from "./components/ui/tooltip";
import { Badge } from "./components/ui/badge";

import { Status, Empty } from "./ui";
import { date, money, number, today } from "./format";
import type { DashboardItem, ServiceLog, Motorcycle } from "./types";
export function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"min-w-0 rounded-lg border bg-card p-4 max-md:rounded-3xl max-md:border-0 " + className}>
      {title && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Headline({ value }: { value: number | null | undefined }) {
  return value == null ? (
    <span>Not recorded</span>
  ) : (
    <NumberFlow
      className="font-display text-[38px] leading-none tabular-nums"
      value={value}
      locales="en-PH"
      respectMotionPreference
    />
  );
}
export function Runway({
  items,
  onLog,
}: {
  items: DashboardItem[];
  onLog: (i: DashboardItem) => void;
}) {
  return (
    <div>
      {["OVERDUE", "DUE_SOON", "UPCOMING"].map((status) => {
        const rows = items.filter((i) => i.status === status);
        return rows.length ? (
          <div key={status}>
            <div className="flex items-center justify-between border-b bg-muted/50 px-2 py-1.5">
              <Status value={status} />
              <span className="text-sm text-muted-foreground">
                {rows.length}
              </span>
            </div>
            {rows.map((i) => (
              <RunwayRow key={i.scheduleId} item={i} onClick={() => onLog(i)} />
            ))}
          </div>
        ) : null;
      })}
    </div>
  );
}
export function RunwayRow({
  item: i,
  onClick,
}: {
  item: DashboardItem;
  onClick: () => void;
}) {
  const dims = [
    {
      unit: "km",
      remaining: i.milesRemaining,
      interval: i.intervalMileage,
      target:
        i.nextDueMileage != null
          ? "Due at " + number(i.nextDueMileage) + " km"
          : "",
      threshold: 1000,
    },
    {
      unit: "days",
      remaining: i.daysRemaining,
      interval: i.intervalDays,
      target: i.nextDueDate ? "Due " + date(i.nextDueDate) : "",
      threshold: 7,
    },
  ].filter((d) => d.remaining != null);
  const fractions = dims.map((d) =>
      d.interval ? used(d.remaining!, d.interval) : 0,
    ),
    scores = dims.map((d) => (d.interval ? 1 - d.remaining! / d.interval : 0)),
    max = Math.max(...scores);
  return (
    <button
      onClick={onClick}
      className="grid min-h-14 w-full grid-cols-[minmax(100px,1fr)_minmax(120px,1fr)_135px] items-center gap-3 border-b px-2 py-2 text-left hover:bg-muted/70 max-sm:grid-cols-[1fr_auto]"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0">
          <h3 className="min-w-0 truncate" title={i.templateName}>
            {i.templateName}
          </h3>
          <Status value={i.status} />
        </div>
        <p className="truncate text-sm">{i.motorcycleName}</p>
      </div>
      <div className="grid gap-1 max-sm:col-span-2 max-sm:row-start-2">
        {dims.map((d, index) => (
          <div key={d.unit}>
            <div className="flex items-center gap-2">
              <span className="w-7 text-xs text-muted-foreground">
                {d.unit}
              </span>
              <div
                role="meter"
                aria-label={i.templateName + " interval used " + d.unit}
                aria-valuenow={Math.round(fractions[index] * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="relative h-1.5 flex-1 rounded bg-secondary"
              >
                <span
                  className="absolute inset-y-0 left-0 rounded"
                  style={{
                    width: fractions[index] * 100 + "%",
                    background:
                      dims.length === 1 || scores[index] === max
                        ? statusColor(i.status)
                        : "var(--neutral-bar)",
                    borderRight:
                      i.status === "OVERDUE" && scores[index] === max
                        ? "4px solid var(--foreground)"
                        : undefined,
                  }}
                />
                {d.interval && (
                  <span
                    title="Dashboard reference: 1,000 km / 7 days"
                    className="absolute -top-1 h-3.5 w-px bg-foreground/70"
                    style={{
                      left:
                        Math.max(0, 1 - d.threshold / d.interval) * 100 + "%",
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        ))}
        <p className="pl-9 text-xs">
          {dims
            .map((d) => d.target)
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="text-right">
        {dims.map((d, index) => (
          <p
            key={d.unit}
            className={
              dims.length === 1 || scores[index] === max
                ? "font-display text-xl text-foreground"
                : "font-display text-sm text-muted-foreground"
            }
          >
            {remainder(d.remaining!, d.unit)}
            {dims.length === 2 && scores[index] === max && (
              <span
                className="ml-1 text-xs"
                title="Limiting by interval used"
                aria-label="Limiting by interval used"
              >
                limiting
              </span>
            )}
          </p>
        ))}
      </div>
    </button>
  );
}
export function StatusSplit({ items }: { items: DashboardItem[] }) {
  return (
    <>
      <div
        className="mb-3 flex h-3 gap-1 overflow-hidden rounded"
        role="group"
        aria-label="Schedule status distribution"
      >
        {["OVERDUE", "DUE_SOON", "UPCOMING"].map((s) => (
          <span
            key={s}
            style={{
              flex: items.filter((i) => i.status === s).length,
              background: statusColor(s),
              borderRight:
                s === "OVERDUE" ? "4px solid var(--foreground)" : undefined,
            }}
          />
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        {["OVERDUE", "DUE_SOON", "UPCOMING"].map((s) => (
          <span key={s} className="flex gap-2">
            <Status value={s} />
            <b>{items.filter((i) => i.status === s).length}</b>
          </span>
        ))}
      </div>
    </>
  );
}
export function OdometerChart({
  logs,
  bikes,
}: {
  logs: ServiceLog[];
  bikes: Motorcycle[];
}) {
  const groups = bikes
    .map((b) => ({
      b,
      rows: logs
        .filter((l) => l.motorcycleId === b.id)
        .sort((a, b) => a.dateOfService.localeCompare(b.dateOfService)),
    }))
    .filter((x) => x.rows.length);
  if (!groups.length)
    return (
      <Empty action={<Link to="/history">View history</Link>}>
        No service odometer readings yet.
      </Empty>
    );
  return (
    <div className="space-y-3">
      {groups.map(({ b, rows }) => {
        const min = Math.min(...rows.map((r) => r.mileageAtService)),
          max = Math.max(...rows.map((r) => r.mileageAtService));
        const start = Date.parse(rows[0].dateOfService),
          end = Date.parse(rows.at(-1)!.dateOfService);
        const points = rows
          .map((r) =>
            [
              42 +
                ((Date.parse(r.dateOfService) - start) /
                  Math.max(1, end - start)) *
                  270,
              85 - ((r.mileageAtService - min) / Math.max(1, max - min)) * 60,
            ].join(","),
          )
          .join(" ");
        return (
          <div key={b.id}>
            <div className="flex justify-between text-sm">
              <span>{b.name}</span>
              <span className="text-muted-foreground">km at service</span>
            </div>
            <div className="min-w-0 w-full">
              <svg
                viewBox="0 0 340 115"
                className="block h-auto w-full min-w-0 max-w-full"
                role="group"
                aria-label={
                  b.name +
                  ": " +
                  number(min) +
                  " to " +
                  number(max) +
                  " km at service from " +
                  date(rows[0].dateOfService) +
                  " to " +
                  date(rows.at(-1)!.dateOfService)
                }
              >
                <path d="M42 15V90H320" fill="none" stroke="var(--border)" />
                <text x="0" y="24" fill="var(--muted-foreground)" fontSize="13">
                  {number(max)}
                </text>
                <text x="0" y="88" fill="var(--muted-foreground)" fontSize="13">
                  {number(min)}
                </text>
                <polyline
                  points={points}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="2"
                />
                {points.split(" ").map((p, index) => (
                  <foreignObject
                    key={index}
                    x={Number(p.split(",")[0]) - 6}
                    y={Number(p.split(",")[1]) - 6}
                    width="12"
                    height="12"
                  >
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            aria-label={
                              date(rows[index].dateOfService) +
                              ": " +
                              number(rows[index].mileageAtService) +
                              " km"
                            }
                            className="block size-3 rounded-full bg-primary"
                          />
                        </TooltipTrigger>
                        <TooltipContent>
                          {date(rows[index].dateOfService)} ·{" "}
                          {number(rows[index].mileageAtService)} km
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </foreignObject>
                ))}
                <text
                  x="42"
                  y="110"
                  fontSize="13"
                  fill="var(--muted-foreground)"
                >
                  {date(rows[0].dateOfService)}
                </text>
                <text
                  x="320"
                  y="110"
                  textAnchor="end"
                  fontSize="13"
                  fill="var(--muted-foreground)"
                >
                  {date(rows.at(-1)!.dateOfService)}
                </text>
              </svg>
            </div>

            <p className="text-xs">
              Service readings only; not a complete riding timeline.
            </p>
          </div>
        );
      })}
    </div>
  );
}
export function MonthChart({
  logs,
  spend = false,
}: {
  logs: ServiceLog[];
  spend?: boolean;
}) {
  const now = today().slice(0, 7),
    months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now + "-01T12:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - 11 + i);
      return d.toISOString().slice(0, 7);
    }),
    values = months.map((m) =>
      logs
        .filter(
          (l) => l.dateOfService.startsWith(m) && (!spend || l.cost != null),
        )
        .reduce((a, l) => a + (spend ? Number(l.cost) : 1), 0),
    ),
    max = Math.max(...values, 1),
    missing = logs.filter((l) => l.cost == null).length;
  if (spend && !logs.some((l) => l.cost != null))
    return (
      <p>
        No costs logged yet.{" "}
        <span className="text-sm">Add cost when logging.</span>
      </p>
    );
  return (
    <>
      <div className="min-w-0 w-full">
        <svg
          viewBox="0 0 340 110"
          role="group"
          aria-label={
            (spend ? "Monthly spending PHP" : "Services per month") +
            ", " +
            months[0] +
            " to " +
            now +
            ". " +
            values
              .map((v, i) => months[i] + ": " + (spend ? money(v) : number(v)))
              .join("; ")
          }
          className="block h-auto w-full min-w-0 max-w-full"
        >
          <text x="0" y="12" fontSize="13" fill="var(--muted-foreground)">
            {spend ? "PHP" : "Services"} · max {number(max)}
          </text>
          {values.map((v, i) => (
            <g key={i}>
              <rect
                x={i * 27 + 14}
                y={80 - (v / max) * 58}
                width="17"
                height={(v / max) * 58}
                rx="2"
                fill="var(--primary)"
              />
              <foreignObject x={i * 27 + 14} y="20" width="17" height="60">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        className="block h-full w-full"
                        aria-label={
                          months[i] +
                          ": " +
                          (spend ? money(v) : v + " services")
                        }
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      {months[i]}: {spend ? money(v) : v + " services"}
                      {months[i] === now ? " · to date" : ""}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </foreignObject>
            </g>
          ))}
          <path d="M10 81H335" stroke="var(--border)" />
          <text x="10" y="103" fontSize="13" fill="var(--muted-foreground)">
            {new Date(months[0] + "-01T12:00:00Z").toLocaleString("en-PH", {
              month: "short",
              timeZone: "Asia/Manila",
            }) +
              " " +
              months[0].slice(0, 4)}
          </text>
          <text
            x="335"
            y="103"
            textAnchor="end"
            fontSize="13"
            fill="var(--muted-foreground)"
          >
            {new Date(now + "-01T12:00:00Z").toLocaleString("en-PH", {
              month: "short",
              timeZone: "Asia/Manila",
            }) + " to date"}
          </text>
        </svg>
      </div>

      <p className="text-xs">
        {spend
          ? money(values.reduce((a, b) => a + b, 0)) +
            " recorded; " +
            missing +
            " records lack cost."
          : number(values.reduce((a, b) => a + b, 0)) +
            " services in loaded history over the last 12 months."}
      </p>
    </>
  );
}
function subtotal(rows: ServiceLog[]) {
  const recorded = rows.filter((l) => l.cost != null);
  return recorded.length
    ? money(recorded.reduce((a, l) => a + Number(l.cost), 0)) +
        (recorded.length < rows.length
          ? " · " + (rows.length - recorded.length) + " without cost"
          : "")
    : "—";
}
export { HistoryTable } from "./HistoryLedger";
export function Recent({
  logs,
  bikes,
}: {
  logs: ServiceLog[];
  bikes: Motorcycle[];
}) {
  return (
    <Panel
      title="Recent visits"
      action={
        <Link className="text-sm text-primary" to="/history">
          View all →
        </Link>
      }
    >
      {groupVisits(logs)
        .slice(0, 3)
        .map((v) => {
          const l = v[0],
            age = Math.floor(
              (Date.parse(today() + "T00:00:00Z") -
                Date.parse(l.dateOfService + "T00:00:00Z")) /
                86400000,
            );
          return (
            <div key={l.id} className="border-t py-3">
              <h3>
                {date(l.dateOfService)} · {v.length}{" "}
                {v.length === 1 ? "task" : "tasks"} ·{" "}
                {number(l.mileageAtService)} km
              </h3>
              <p className="text-sm">
                {bikes.find((b) => b.id === l.motorcycleId)?.name ||
                  "Removed bike"}{" "}
                ·{" "}
                {age === 0
                  ? "Today"
                  : age === 1
                    ? "1 day ago"
                    : age > 0
                      ? age + " days ago"
                      : "Future date"}
              </p>
              {v.some((l) => l.cost != null) && (
                <p className="text-sm">{subtotal(v)}</p>
              )}
            </div>
          );
        })}
      {!logs.length && <p>No service records yet.</p>}
    </Panel>
  );
}
export function BikeOdometer({ bike }: { bike: Motorcycle }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between">
        <h3>{bike.name}</h3>
        <Badge variant="secondary">{bike.licensePlate || "Plate —"}</Badge>
      </div>
      <div>
        <Headline value={bike.currentMileage} />
        <span className="ml-2 text-muted-foreground">km</span>
      </div>
      <p className="text-xs">Updated {date(bike.updatedAt)}</p>
    </div>
  );
}
