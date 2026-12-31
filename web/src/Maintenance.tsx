import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Plus, Wrench } from "lucide-react";
import { toast } from "sonner";
import { request } from "./api";
import { useApp, useUp, within } from "./app-context";
import { Button } from "./components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import {
  byUrgency,
  dueText,
  everyText,
  leftText,
  limits,
  statuses,
  visitsOf,
} from "./display";
import { TaskForm } from "./EditForms";
import { date, money, number } from "./format";
import { PageHeader, PageLoading } from "./page";
import { useHistory, useItems, useRemove, useSchedules } from "./queries";
import { SettingsRow, SettingsToggleRow } from "./settings";
import {
  Confirm,
  Empty,
  ErrorState,
  Overlay,
  Rows,
  Section,
  Status,
} from "./ui";
import { usePhone } from "./use-phone";
import type { DashboardItem, Schedule } from "./types";

/** Schedule and History are two views of one page. */
export function MaintenanceTabs({ at }: { at: "schedule" | "history" }) {
  return (
    <nav
      aria-label="Maintenance"
      className="mb-5 flex w-full gap-1 rounded-full bg-secondary p-1 md:w-fit md:rounded-lg"
    >
      {(
        [
          ["schedule", "Schedule", "/maintenance"],
          ["history", "History", "/maintenance/history"],
        ] as const
      ).map(([id, label, to]) => (
        <Link
          key={id}
          to={to}
          aria-current={id === at ? "page" : undefined}
          className="flex min-h-12 flex-1 items-center justify-center rounded-full px-6 font-medium text-muted-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground md:min-h-9 md:rounded-md"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

type Task = { s: Schedule; item?: DashboardItem };

export function Maintenance({ taskId }: { taskId?: string }) {
  const { bike, bikes } = useApp(),
    phone = usePhone(),
    up = useUp(),
    schedules = useSchedules(bike?.id ?? ""),
    items = useItems();
  const tasks: Task[] = (schedules.data ?? []).map((s) => ({
      s,
      item: s.isActive
        ? items.data?.find((i) => i.scheduleId === s.id)
        : undefined,
    })),
    adding = taskId === "new",
    task = tasks.find((t) => t.s.id === taskId);
  const failed = schedules.error || items.error,
    ready = !!schedules.data && !!items.data;
  if (phone && taskId && !adding)
    return (
      <>
        <PageHeader title={task?.s.templateName ?? "Task"} up />
        {task ? (
          <TaskPage key={task.s.id} {...task} />
        ) : ready ? (
          <TaskGone />
        ) : failed ? (
          <LoadError retry={() => schedules.refetch()} />
        ) : (
          <PageLoading />
        )}
      </>
    );
  return (
    <>
      <PageHeader title="Maintenance" bike />
      <MaintenanceTabs at="schedule" />
      {!bikes.length ? (
        <NoBike />
      ) : ready ? (
        <ScheduleList tasks={tasks} />
      ) : failed ? (
        <LoadError
          retry={() => {
            void schedules.refetch();
            void items.refetch();
          }}
        />
      ) : (
        <PageLoading />
      )}
      {adding && bike && (
        <Overlay title="Add a task" close={up}>
          {(close) => <TaskForm bikeId={bike.id} close={close} />}
        </Overlay>
      )}
      {taskId && !adding && ready && (
        <Overlay side title={task?.s.templateName ?? "Task"} close={up}>
          {(close) =>
            task ? (
              <TaskPage key={task.s.id} {...task} close={close} />
            ) : (
              <TaskGone />
            )
          }
        </Overlay>
      )}
    </>
  );
}
export const NoBike = () => (
  <Empty
    icon={Wrench}
    action={
      <Button asChild>
        <Link to="/settings/bikes/new">Add bike</Link>
      </Button>
    }
  >
    Add a bike to see its maintenance here.
  </Empty>
);
export const LoadError = ({ retry }: { retry: () => void }) => (
  <ErrorState error={new Error("Couldn’t load your records.")} retry={retry} />
);
const TaskGone = () => (
  <Empty>This task was removed. Its past services are in History.</Empty>
);

const taskLink = (s: Schedule) => ({
  to: "/maintenance/tasks/" + s.id,
  state: within,
});
const lastDone = (s: Schedule, logged: boolean) => {
  if (!logged) return "Not logged";
  const parts = [
    s.lastServiceMileage != null && number(s.lastServiceMileage) + " km",
    s.lastServiceDate && date(s.lastServiceDate),
  ].filter(Boolean);
  return parts.join(", ") || "Not recorded";
};
/** Whether a task has services; without any it counts from when it was added. */
function useLogged() {
  const { data } = useHistory(),
    ids = new Set(data?.serviceLogs.map((l) => l.scheduleId));
  return (s: Schedule) => ids.has(s.id);
}

function ScheduleList({ tasks }: { tasks: Task[] }) {
  const phone = usePhone();
  const groups = [...statuses, "PAUSED"]
    .map((status) => ({
      status,
      tasks: tasks
        .filter((t) =>
          t.s.isActive
            ? (t.item?.status ?? "UPCOMING") === status
            : status === "PAUSED",
        )
        .sort((a, b) => (a.item && b.item ? byUrgency(a.item, b.item) : 0)),
    }))
    .filter((g) => g.tasks.length);
  const urgent = (status: string) => ["OVERDUE", "DUE_SOON"].includes(status);
  const add = (
    <Button asChild variant="secondary" className="max-md:h-12 max-md:w-full">
      <Link to="/maintenance/tasks/new" state={within}>
        <Plus />
        Add a task
      </Link>
    </Button>
  );
  if (!groups.length)
    return (
      <Empty icon={Wrench} action={add}>
        No tasks yet. Add what this bike needs regularly.
      </Empty>
    );
  return (
    <div className="grid grid-cols-1 justify-items-start gap-5 *:w-full md:*:last:w-auto">
      {phone ? (
        groups.map(({ status, tasks }) =>
          urgent(status) ? (
            <section key={status}>
              <h2 className="flex min-h-10 items-center px-1">
                <Status value={status} count={tasks.length} />
              </h2>
              <PhoneTasks tasks={tasks} />
            </section>
          ) : (
            <details
              key={status}
              className="group/fold"
              // Shown when nothing else needs attention.
              open={
                status === "UPCOMING" && !groups.some((g) => urgent(g.status))
              }
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-1">
                <h2 className="contents">
                  <Status value={status} count={tasks.length} />
                </h2>
                <ChevronDown className="size-5 text-muted-foreground transition-transform group-open/fold:rotate-180" />
              </summary>
              <PhoneTasks tasks={tasks} />
            </details>
          ),
        )
      ) : (
        <TaskTable groups={groups} />
      )}
      {add}
    </div>
  );
}

function PhoneTasks({ tasks }: { tasks: Task[] }) {
  return (
    <Rows>
      {tasks.map(({ s, item }) => (
        <li key={s.id} className="bg-card">
          <Link
            {...taskLink(s)}
            className="flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-accent"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                {s.templateName}
              </span>
              <span className="block text-sm text-muted-foreground">
                {item ? dueText(item) : "Every " + everyText(s)}
              </span>
            </span>
            {item && limits(item)[0] && (
              <span className="shrink-0 font-medium">
                {leftText(limits(item)[0])}
              </span>
            )}
            <ChevronRight className="-mr-1 size-5 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </Rows>
  );
}

function TaskTable({
  groups,
}: {
  groups: { status: string; tasks: Task[] }[];
}) {
  const navigate = useNavigate(),
    logged = useLogged();
  return (
    <div className="min-w-0 rounded-lg border bg-card">
      <Table className="table-fixed" style={{ minWidth: 760 }}>
        <colgroup>
          <col />
          <col style={{ width: 140 }} />
          <col style={{ width: 170 }} />
          <col style={{ width: 170 }} />
          <col style={{ width: 200 }} />
        </colgroup>
        <TableHeader>
          <TableRow>
            {["Task", "Left", "Due", "Every", "Last done"].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.flatMap(({ status, tasks }) => [
            <TableRow key={status} className="bg-muted/40 hover:bg-muted/40">
              <TableCell colSpan={5} className="py-1.5">
                <Status value={status} count={tasks.length} />
              </TableCell>
            </TableRow>,
            ...tasks.map(({ s, item }) => {
              const [first, second] = item ? limits(item) : [];
              const both = (text: (l: NonNullable<typeof first>) => string) =>
                first && (
                  <>
                    {text(first)}
                    {second && (
                      <span className="block text-sm text-muted-foreground">
                        {text(second)}
                      </span>
                    )}
                  </>
                );
              return (
                <TableRow
                  key={s.id}
                  className="cursor-pointer"
                  onClick={(e) => {
                    // The link itself already goes there.
                    if (!(e.target as Element).closest("a"))
                      navigate(taskLink(s).to, { state: within });
                  }}
                >
                  <TableCell className="h-10">
                    <Link
                      {...taskLink(s)}
                      title={s.templateName}
                      className="block truncate font-medium hover:underline"
                    >
                      {s.templateName}
                    </Link>
                  </TableCell>
                  <TableCell>{both(leftText) ?? "Paused"}</TableCell>
                  <TableCell>
                    {both((l) => (l.due ? l.due.replace(/^at /, "") : "–")) ??
                      "–"}
                  </TableCell>
                  <TableCell>{everyText(s)}</TableCell>
                  <TableCell>{lastDone(s, logged(s))}</TableCell>
                </TableRow>
              );
            }),
          ])}
        </TableBody>
      </Table>
    </div>
  );
}

function TaskPage({ s, item, close }: Task & { close?: () => void }) {
  const { open } = useApp(),
    up = useUp(),
    qc = useQueryClient(),
    history = useHistory(),
    [editing, edit] = useState(false),
    [removing, askRemove] = useState(false),
    path = "/motorcycles/" + s.motorcycleId + "/schedules/" + s.id,
    [first] = item ? limits(item) : [],
    visits = history.data ? visitsOf(history.data) : [],
    past = (history.data?.serviceLogs ?? [])
      .filter((l) => l.scheduleId === s.id)
      .sort((a, b) => b.dateOfService.localeCompare(a.dateOfService));
  const track = useMutation({
    mutationFn: (isActive: boolean) => request(path, "PUT", { isActive }),
    onSuccess: async (_, on) => {
      await qc.invalidateQueries();
      toast.success(on ? "Tracking again" : "Paused");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useRemove(
    path,
    "Task removed. Its past services stay in History.",
    () => {
      askRemove(false);
      (close ?? up)();
    },
  );
  const list = (children: ReactNode) => (
    <div className="md:rounded-lg md:border">
      <Rows>{children}</Rows>
    </div>
  );
  return (
    <div className="grid gap-5">
      <section className="rounded-lg bg-card max-md:rounded-3xl max-md:p-5">
        <Status value={item?.status ?? "PAUSED"} />
        {first && (
          <p className="font-display text-4xl text-foreground tabular-nums">
            {leftText(first)}
          </p>
        )}
        {item && <p className="text-sm">{dueText(item)}</p>}
        <Button
          className="mt-4 max-md:h-14 max-md:w-full"
          onClick={() =>
            open({ kind: "log", bike: s.motorcycleId, scheduleIds: [s.id] })
          }
        >
          Log this service
        </Button>
      </section>
      {list(
        <>
          <SettingsRow
            label="Every"
            value={everyText(s)}
            onClick={() => edit(true)}
          />
          <SettingsRow label="Last done" value={lastDone(s, past.length > 0)} />
          <SettingsToggleRow
            label="Tracking"
            detail="Off hides the task from Home and stops its reminders."
            checked={track.isPending ? track.variables : s.isActive}
            disabled={track.isPending}
            onChange={(on) => track.mutate(on)}
          />
        </>,
      )}
      <Section title="Past services">
        {past.length ? (
          list(
            past.map((l) => (
              <SettingsRow
                key={l.id}
                label={date(l.dateOfService)}
                detail={number(l.mileageAtService) + " km"}
                value={l.cost != null ? money(l.cost) : undefined}
                onClick={() =>
                  open({
                    kind: "log",
                    bike: l.motorcycleId,
                    visit: visits.find((v) => v.logs.includes(l)),
                  })
                }
              />
            )),
          )
        ) : (
          <p className="px-1">None logged yet.</p>
        )}
      </Section>
      <Button
        variant="ghost"
        className="justify-self-start text-destructive max-md:h-12"
        onClick={() => askRemove(true)}
      >
        Remove task
      </Button>
      {editing && (
        <Overlay title={s.templateName} close={() => edit(false)}>
          {(close) => (
            <TaskForm bikeId={s.motorcycleId} task={s} close={close} />
          )}
        </Overlay>
      )}
      <Confirm
        open={removing}
        onOpenChange={askRemove}
        title={"Remove " + s.templateName + "?"}
        description="It will no longer be tracked. Its past services stay in History."
        action="Remove task"
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
