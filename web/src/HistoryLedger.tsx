import { Fragment, type ReactNode } from "react";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "./components/ui/table";
import { Badge } from "./components/ui/badge";
import { groupVisits } from "./display";
import { date, shortDate, number, money } from "./format";
import { Empty } from "./ui";
import type { Motorcycle, ServiceLog } from "./types";
export function HistoryTable({
  logs,
  bikes,
  empty,
  onEdit,
}: {
  logs: ServiceLog[];
  bikes: Motorcycle[];
  /** Shown when there is nothing to list. */
  empty?: ReactNode;
  onEdit?: (log: ServiceLog) => void;
}) {
  const visits = groupVisits(logs),
    hasCost = logs.some((l) => l.cost != null),
    hasBike = bikes.length > 1,
    columns = 4 + Number(hasCost) + Number(hasBike);
  if (!logs.length)
    return empty || <Empty>No service records match these filters.</Empty>;
  return (
    <div>
      {!hasCost && (
        <p className="mb-3 text-xs">
          No costs recorded yet. Add cost when logging.
        </p>
      )}
      <Table
        className="table-fixed"
        style={{
          minWidth: 620 + Number(hasCost) * 110 + Number(hasBike) * 140,
        }}
      >
        <colgroup>
          <col style={{ width: 92 }} />
          <col style={{ width: 84 }} />
          <col style={{ width: 230 }} />
          <col />
          {hasCost && <col style={{ width: 110 }} />}
          {hasBike && <col style={{ width: 140 }} />}
        </colgroup>
        <TableHeader className="bg-card xl:sticky xl:top-[75px] xl:z-[1] xl:shadow-[0_1px_var(--border)]">
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">
              Odometer<span className="block text-xs">(km)</span>
            </TableHead>
            <TableHead>Task</TableHead>
            <TableHead>Notes</TableHead>
            {hasCost && <TableHead className="text-right">Cost</TableHead>}
            {hasBike && <TableHead>Bike</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visits.map((visit, visitIndex) => {
            const year = visit[0].dateOfService.slice(0, 4),
              showYear =
                visitIndex === 0 ||
                visits[visitIndex - 1][0].dateOfService.slice(0, 4) !== year;
            const seen = new Map<string, number>();
            return (
              <Fragment key={visit[0].id}>
                {showYear && (
                  <TableRow className="border-b-0 bg-muted/40 hover:bg-muted/40">
                    <TableCell
                      colSpan={columns}
                      className="py-1.5 text-xs font-semibold text-muted-foreground"
                    >
                      {year}
                    </TableCell>
                  </TableRow>
                )}
                {visit.map((log, index) => {
                  const taskKey =
                      log.templateId ||
                      (log.templateName || "")
                        .trim()
                        .toLocaleLowerCase("en-PH"),
                    count = seen.get(taskKey) || 0;
                  seen.set(taskKey, count + 1);
                  return (
                    <TableRow
                      key={log.id}
                      className={
                        "h-9 border-b-0 " +
                        (index === 0 && !showYear
                          ? "border-t border-border"
                          : "")
                      }
                    >
                      <TableCell
                        className="h-9 whitespace-nowrap py-1 text-sm"
                        title={date(log.dateOfService)}
                      >
                        {index === 0 ? shortDate(log.dateOfService) : ""}
                      </TableCell>
                      <TableCell className="h-9 whitespace-nowrap py-1 text-right text-sm">
                        {index === 0 ? number(log.mileageAtService) : ""}
                      </TableCell>
                      <TableCell className="h-9 py-1">
                        <div className="flex min-w-0 items-center gap-2">
                          {onEdit ? (
                            <button
                              type="button"
                              className="min-w-0 truncate text-left text-sm underline-offset-4 hover:underline"
                              title={"Edit " + log.templateName}
                              onClick={() => onEdit(log)}
                            >
                              {log.templateName || "Removed task"}
                            </button>
                          ) : (
                            <span
                              className="min-w-0 truncate text-sm"
                              title={log.templateName}
                            >
                              {log.templateName || "Removed task"}
                            </span>
                          )}
                          {count === 1 && (
                            <Badge
                              variant="secondary"
                              className="shrink-0 px-1.5 text-[11px] font-normal"
                            >
                              logged twice
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="h-9 py-1">
                        <span
                          className="block truncate text-sm text-muted-foreground"
                          title={log.notes || undefined}
                        >
                          {log.notes || "—"}
                        </span>
                      </TableCell>
                      {hasCost && (
                        <TableCell className="h-9 whitespace-nowrap py-1 text-right text-sm">
                          {log.cost == null ? "—" : money(log.cost)}
                        </TableCell>
                      )}
                      {hasBike && (
                        <TableCell className="h-9 py-1">
                          <span
                            className="block truncate text-sm"
                            title={
                              bikes.find((b) => b.id === log.motorcycleId)
                                ?.name || "Removed bike"
                            }
                          >
                            {index === 0
                              ? bikes.find((b) => b.id === log.motorcycleId)
                                  ?.name || "Removed bike"
                              : ""}
                          </span>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
