import { used, remainder, statusColor, groupVisits } from "./display";

import { useCallback, useState, type ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { Link } from "react-router-dom";
import {
  Tooltip,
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
  showBike,
  onLog,
}: {
  items: DashboardItem[];
  showBike: boolean;
  onLog: (i: DashboardItem) => void;
}) {
  return (
    <div>
      {["OVERDUE", "DUE_SOON", "UPCOMING"].map((status) => {
        const rows = items.filter((i) => i.status === status);
        return rows.length ? (
          <div key={status}>
            <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1.5">
              <Status value={status} />
              <span className="text-sm text-muted-foreground">
                {rows.length}
              </span>
            </div>
            <div className="divide-y">
              {rows.map((i) => (
                <RunwayRow
                  key={i.scheduleId}
                  item={i}
                  detail={
                    showBike && (
                      <p className="truncate text-sm">{i.motorcycleName}</p>
                    )
                  }
                  onClick={() => onLog(i)}
                />
              ))}
            </div>
          </div>
        ) : null;
      })}
    </div>
  );
}
export function RunwayRow({
  item: i,
  detail,
  onClick,
}: {
  item: DashboardItem;
  /** A second line below the task. */
  detail?: ReactNode;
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
      title="Log this service"
      className="grid min-h-13 w-full grid-cols-[minmax(100px,1fr)_minmax(120px,1fr)_auto] items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:-outline-offset-2"
    >
      <div className="min-w-0">
        <h3 className="truncate" title={i.templateName}>
          {i.templateName}
        </h3>
        {detail}
      </div>
      <div className="grid gap-1">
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
                    title={"Mark: " + number(d.threshold) + " " + d.unit + " to go"}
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
      <div className="min-w-[118px] text-right whitespace-nowrap">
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
        {["OVERDUE", "DUE_SOON", "UPCOMING"]
          .filter((s) => items.some((i) => i.status === s))
          .map((s) => (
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
/** Charts are drawn at their real width, so their text keeps its size. */
function useWidth() {
  const [width, setWidth] = useState(340);
  const ref = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const seen = new ResizeObserver(([e]) =>
      setWidth(Math.max(200, Math.round(e.contentRect.width))),
    );
    seen.observe(box);
    return () => seen.disconnect();
  }, []);
  return [ref, width] as const;
}
const axisText = { fontSize: 13, fill: "var(--muted-foreground)" };
/** A chart column that tells its value on hover and focus. */
function Mark({
  x,
  width,
  height,
  label,
  children,
}: {
  x: number;
  width: number;
  height: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <g className="group">
      {children}
      <foreignObject x={x} y="0" width={width} height={height}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              aria-label={label}
              className="block h-full w-full cursor-default rounded-sm focus-visible:-outline-offset-2"
            />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </foreignObject>
    </g>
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
      // Tasks done in one visit share a reading.
      rows: groupVisits(logs.filter((l) => l.motorcycleId === b.id))
        .map(([l]) => l)
        .sort((a, b) => a.dateOfService.localeCompare(b.dateOfService)),
    }))
    .filter((x) => x.rows.length);
  if (!groups.length) return <Empty>No service odometer readings yet.</Empty>;
  return (
    <div className="space-y-3">
      {groups.map(({ b, rows }) => (
        <OdometerLine key={b.id} bike={b} rows={rows} />
      ))}
      <p className="text-xs">
        Service readings only; not a complete riding timeline.
      </p>
    </div>
  );
}
function OdometerLine({ bike: b, rows }: { bike: Motorcycle; rows: ServiceLog[] }) {
  const [box, width] = useWidth(),
    readings = rows.map((r) => r.mileageAtService),
    min = Math.min(...readings),
    max = Math.max(...readings),
    first = rows[0].dateOfService,
    last = rows.at(-1)!.dateOfService,
    left = 52,
    right = width - 8,
    start = Date.parse(first),
    span = Math.max(1, Date.parse(last) - start);
  const points = rows.map((r) => ({
    x: left + ((Date.parse(r.dateOfService) - start) / span) * (right - left),
    y: 88 - ((r.mileageAtService - min) / Math.max(1, max - min)) * 68,
    label: date(r.dateOfService) + ": " + number(r.mileageAtService) + " km",
  }));
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{b.name}</span>
        <span className="shrink-0 text-muted-foreground">km at service</span>
      </div>
      <div ref={box} className="w-full min-w-0">
        <svg
          data-chart
          viewBox={"0 0 " + width + " 116"}
          className="block h-auto w-full max-w-full min-w-0"
          role="group"
          aria-label={
            b.name +
            ": " +
            number(min) +
            " to " +
            number(max) +
            " km at service from " +
            date(first) +
            " to " +
            date(last)
          }
        >
          <path
            d={`M${left - 10} 10V96H${width}`}
            fill="none"
            stroke="var(--border)"
          />
          <text x="0" y="24" {...axisText}>
            {number(max)}
          </text>
          {min < max && (
            <text x="0" y="92" {...axisText}>
              {number(min)}
            </text>
          )}
          <polyline
            points={points.map((p) => p.x + "," + p.y).join(" ")}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2"
          />
          {points.map((p, i) => {
            const from = i ? (points[i - 1].x + p.x) / 2 : p.x - 8,
              to = points[i + 1] ? (p.x + points[i + 1].x) / 2 : p.x + 8;
            return (
              <Mark
                key={i}
                x={from}
                width={to - from}
                height={96}
                label={p.label}
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4"
                  className="fill-primary stroke-primary stroke-0 transition-[stroke-width] group-focus-within:stroke-4 group-hover:stroke-4"
                />
              </Mark>
            );
          })}
          <text x={left - 10} y="112" {...axisText}>
            {date(first)}
          </text>
          {first !== last && (
            <text x={width} y="112" textAnchor="end" {...axisText}>
              {date(last)}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}
const monthName = (month: string) =>
  new Date(month + "-01T12:00:00Z").toLocaleString("en-PH", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Manila",
  });
export function MonthChart({
  logs,
  spend = false,
}: {
  logs: ServiceLog[];
  spend?: boolean;
}) {
  const [box, width] = useWidth(),
    now = today().slice(0, 7),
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
    missing = logs.filter((l) => l.cost == null).length,
    step = width / 12,
    bar = Math.min(36, step * 0.62),
    amount = (v: number) =>
      spend ? money(v) : number(v) + (v === 1 ? " service" : " services");
  if (!logs.length && !spend) return <Empty>No services logged yet.</Empty>;
  if (spend && !logs.some((l) => l.cost != null))
    return (
      <p>
        No costs logged yet.{" "}
        <span className="text-sm">Add cost when logging.</span>
      </p>
    );
  return (
    <>
      <div ref={box} className="w-full min-w-0">
        <svg
          data-chart
          viewBox={"0 0 " + width + " 116"}
          role="group"
          aria-label={
            (spend ? "Monthly spending PHP" : "Services per month") +
            ", " +
            monthName(months[0]) +
            " to " +
            monthName(now) +
            ". " +
            values.map((v, i) => monthName(months[i]) + ": " + amount(v)).join("; ")
          }
          className="block h-auto w-full max-w-full min-w-0"
        >
          <text x="0" y="12" {...axisText}>
            {spend ? "PHP" : "Services"} · max {number(max)}
          </text>
          {values.map((v, i) => (
            <Mark
              key={i}
              x={i * step}
              width={step}
              height={96}
              label={
                monthName(months[i]) +
                ": " +
                amount(v) +
                (months[i] === now ? ", to date" : "")
              }
            >
              <rect
                x={i * step + (step - bar) / 2}
                y={95 - (v / max) * 72}
                width={bar}
                height={(v / max) * 72}
                rx="3"
                className="fill-primary transition-opacity group-focus-within:opacity-75 group-hover:opacity-75"
              />
            </Mark>
          ))}
          <path d={`M0 96H${width}`} stroke="var(--border)" />
          <text x="0" y="112" {...axisText}>
            {monthName(months[0])}
          </text>
          <text x={width} y="112" textAnchor="end" {...axisText}>
            {monthName(now)} to date
          </text>
        </svg>
      </div>
      <p className="mt-1 text-xs">
        {spend
          ? money(values.reduce((a, b) => a + b, 0)) +
            " recorded; " +
            missing +
            (missing === 1 ? " record has no cost." : " records have no cost.")
          : amount(values.reduce((a, b) => a + b, 0)) +
            " in the last 12 months."}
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
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words">{bike.name}</h3>
        {bike.licensePlate && (
          <Badge variant="secondary">{bike.licensePlate}</Badge>
        )}
      </div>
      <div>
        <Headline value={bike.currentMileage} />
        <span className="ml-2 text-muted-foreground">km</span>
      </div>
      <p className="text-xs">Updated {date(bike.updatedAt)}</p>
    </div>
  );
}
