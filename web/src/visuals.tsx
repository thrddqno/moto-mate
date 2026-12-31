import { useCallback, useState, type ReactNode } from "react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "./components/ui/tooltip";
import { sum } from "./display";
import { Empty } from "./ui";
import { date, money, number, today } from "./format";
import { datedEntries, type Dated } from "./odometer";
import type { History } from "./types";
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
            stroke="var(--chart-fuel)"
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
                  className="fill-(--chart-fuel) stroke-(--chart-fuel) stroke-0 transition-[stroke-width] group-focus-within:stroke-4 group-hover:stroke-4"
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
export type Series = {
  name: string;
  color: string;
  /** A missing amount was not recorded. */
  rows: { date: string; amount: number | null }[];
};
/** Twelve months of bars, each made up of its series from the bottom up. */
export function MonthChart({
  series,
  spend = false,
}: {
  series: Series[];
  spend?: boolean;
}) {
  const [box, width] = useWidth(),
    now = today().slice(0, 7),
    amount = (v: number) =>
      spend ? money(v) : number(v) + (v === 1 ? " service" : " services"),
    months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now + "-01T12:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - 11 + i);
      const month = d.toISOString().slice(0, 7),
        parts = series.map((s) =>
          sum(
            s.rows.filter((r) => r.date.startsWith(month)).map((r) => r.amount),
          ),
        ),
        total = sum(parts);
      return {
        month,
        parts,
        total,
        label:
          monthName(month) +
          ": " +
          amount(total) +
          (series.length > 1 && total
            ? " (" +
              series
                .flatMap((s, i) =>
                  parts[i]
                    ? [s.name.toLowerCase() + " " + amount(parts[i])]
                    : [],
                )
                .join(", ") +
              ")"
            : ""),
      };
    }),
    rows = series.flatMap((s) => s.rows),
    max = Math.max(...months.map((m) => m.total), 1),
    missing = rows.filter((r) => r.amount == null).length,
    step = width / 12,
    bar = Math.min(24, step * 0.62);
  if (!rows.length && !spend) return <Empty>No services logged yet.</Empty>;
  if (spend && !rows.some((r) => r.amount != null))
    return <p>No costs logged yet. Add what you paid when logging.</p>;
  const bars = months.map(({ parts }, i) => {
    let y = 95;
    return parts.flatMap((v, s) => {
      if (!v) return [];
      // Two pixels apart, so the parts can be told apart without their colour.
      const height = Math.max(2, (v / max) * 72 - (y < 95 ? 2 : 0));
      y -= height + (y < 95 ? 2 : 0);
      return [
        <rect
          key={s}
          x={i * step + (step - bar) / 2}
          y={y}
          width={bar}
          height={height}
          rx="2"
          style={{ fill: series[s].color }}
          className="transition-opacity group-focus-within:opacity-75 group-hover:opacity-75"
        />,
      ];
    });
  });
  return (
    <>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
          {series.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-xs"
                style={{ background: s.color }}
              />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="w-full min-w-0">
        <svg
          data-chart
          viewBox={"0 0 " + width + " 116"}
          role="group"
          aria-label={
            (spend ? "Spending per month" : "Services per month") +
            ", " +
            monthName(months[0].month) +
            " to " +
            monthName(now) +
            ". " +
            months.map((m) => m.label).join("; ")
          }
          className="block h-auto w-full max-w-full min-w-0"
        >
          <text x="0" y="12" {...axisText}>
            Most in a month: {amount(max)}
          </text>
          {months.map((m, i) => (
            <Mark
              key={m.month}
              x={i * step}
              width={step}
              height={96}
              label={m.label + (m.month === now ? ", to date" : "")}
            >
              {bars[i]}
            </Mark>
          ))}
          <path d={`M0 96H${width}`} stroke="var(--border)" />
          <text x="0" y="112" {...axisText}>
            {monthName(months[0].month)}
          </text>
          <text x={width} y="112" textAnchor="end" {...axisText}>
            {monthName(now)} to date
          </text>
        </svg>
      </div>
      <p className="mt-2 text-sm">
        {amount(sum(months.map((m) => m.total)))} in these 12 months.
        {spend &&
          missing > 0 &&
          " " +
            missing +
            (missing === 1 ? " entry has no cost." : " entries have no cost.")}
      </p>
    </>
  );
}
