import { useCallback, useState, type ReactNode } from "react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "./components/ui/tooltip";
import { Empty } from "./ui";
import { date, money, number, today } from "./format";
import { datedEntries, type Dated } from "./odometer";
import type { History, ServiceLog } from "./types";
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
    <section
      className={
        "min-w-0 rounded-lg border bg-card p-4 max-md:rounded-3xl max-md:border-0 " +
        className
      }
    >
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
  history,
  bikeIds,
  name,
}: {
  history: History;
  bikeIds: string[];
  name: (bikeId: string) => string;
}) {
  if (!bikeIds.length) return <Empty>No odometer readings yet.</Empty>;
  return (
    <div className="space-y-3">
      {bikeIds.map((id) => (
        <OdometerLine
          key={id}
          name={name(id)}
          rows={datedEntries(history, id).reverse()}
        />
      ))}
    </div>
  );
}
function OdometerLine({ name, rows }: { name: string; rows: Dated[] }) {
  const [box, width] = useWidth(),
    readings = rows.map((r) => r.mileage),
    min = Math.min(...readings),
    max = Math.max(...readings),
    first = rows[0].date,
    last = rows.at(-1)!.date,
    left = 52,
    right = width - 8,
    start = Date.parse(first),
    span = Math.max(1, Date.parse(last) - start);
  const points = rows.map((r) => ({
    x: left + ((Date.parse(r.date) - start) / span) * (right - left),
    y: 88 - ((r.mileage - min) / Math.max(1, max - min)) * 68,
    label: date(r.date) + ": " + number(r.mileage) + " km",
  }));
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{name}</span>
        <span className="shrink-0 text-muted-foreground">km</span>
      </div>
      <div ref={box} className="w-full min-w-0">
        <svg
          data-chart
          viewBox={"0 0 " + width + " 116"}
          className="block h-auto w-full max-w-full min-w-0"
          role="group"
          aria-label={
            name +
            ": " +
            number(min) +
            " to " +
            number(max) +
            " km from " +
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
            values
              .map((v, i) => monthName(months[i]) + ": " + amount(v))
              .join("; ")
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
      <p className="mt-2 text-sm">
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
