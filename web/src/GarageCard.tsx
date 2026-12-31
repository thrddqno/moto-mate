import { Link } from "react-router-dom";
import { Button } from "./components/ui/button";
import { Panel, BikeOdometer } from "./visuals";
import { Status } from "./ui";
import { date } from "./format";
import { lastServiceDate } from "./display";
import type { Motorcycle, DashboardItem, ServiceLog } from "./types";
export function GarageCard({
  bike: b,
  items,
  logs,
  onLog,
  onMileage,
  onEdit,
}: {
  bike: Motorcycle;
  items: DashboardItem[];
  logs: ServiceLog[];
  onLog: () => void;
  onMileage: () => void;
  onEdit: () => void;
}) {
  const facts = [
    ["VIN", b.vin],
    ["Notes", b.notes],
  ].filter(([, value]) => value);
  return (
    <Panel className="relative min-w-0 transition-colors @container hover:border-input">
      <Link
        to={"/bikes/" + b.id}
        aria-label={"Open " + b.name}
        className="absolute inset-0 rounded-lg focus-visible:outline-ring"
      />
      <div className="pointer-events-none relative grid min-w-0 gap-4 @[720px]:grid-cols-2">
        <div>
          <BikeOdometer bike={b} />
          <p className="mt-2">
            {[b.year, b.make, b.model].filter(Boolean).join(" ")}
          </p>
          <div className="my-3 flex flex-wrap gap-3">
            {["OVERDUE", "DUE_SOON", "UPCOMING"].map((s) => (
              <span key={s}>
                <Status value={s} />{" "}
                <b>
                  {
                    items.filter(
                      (i) => i.motorcycleId === b.id && i.status === s,
                    ).length
                  }
                </b>
              </span>
            ))}
          </div>
          <p className="text-sm">
            Last service: {date(lastServiceDate(logs, b.id))}
          </p>
          <div className="pointer-events-auto mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onLog()}>
              Log service
            </Button>
            <Button size="sm" variant="outline" onClick={() => onMileage()}>
              Update odometer
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onEdit()}>
              Edit
            </Button>
          </div>
        </div>
        {facts.length > 0 && (
          <dl className="grid min-w-0 content-start gap-3">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="break-words whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Panel>
  );
}
