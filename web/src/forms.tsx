import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { all, request, type ApiError } from "./api";
import { Button } from "./components/ui/button";
import { Label } from "./components/ui/label";
import { logFields, odometerFields, readFields } from "./fields";
import { number, today } from "./format";
import { doubt, readOn, type Dated, type Doubt } from "./odometer";
import { useDated } from "./queries";
import { FieldInput } from "./settings";
import type {
  CreateServiceLogRequest,
  Motorcycle,
  OdometerReading,
  Schedule,
  ServiceLog,
} from "./types";
import { Ask, Confirm, ErrorState, FormSelect, Loading } from "./ui";

/** Opens another entry instead, such as an earlier reading that was the wrong one. */
export type EditEntry = (e: {
  kind: "log" | "mileage";
  bike: string;
  log?: ServiceLog;
  reading?: OdometerReading;
}) => void;
const editDated = (edit: EditEntry, bike: string, e: Dated) =>
  edit({
    kind: e.log ? "log" : "mileage",
    bike,
    log: e.log,
    reading: e.reading,
  });

/** Saves or deletes one history entry, and asks when another device got there first. */
function useEntry({
  kind,
  bikeId,
  entry,
  done,
  close,
}: {
  kind: "logs" | "readings";
  bikeId: string;
  entry?: { id: string; updatedAt: string };
  done: string;
  close: () => void;
}) {
  const qc = useQueryClient(),
    // Made once per form, so saving again after a lost answer cannot add a second entry.
    [id] = useState(() => entry?.id ?? crypto.randomUUID()),
    // The version on screen, even if a sync replaces it meanwhile.
    [base] = useState(entry?.updatedAt);
  const path = (force: boolean) => {
    const query = new URLSearchParams({
      ...(base && { base }),
      ...(force && { force: "true" }),
    });
    return `/motorcycles/${bikeId}/${kind}/${id}?${query}`;
  };
  const finish = async (message?: string) => {
    if (message) toast.success(message);
    close();
    await qc.invalidateQueries();
  };
  const save = useMutation({
    mutationFn: ({ body, force = false }: { body: unknown; force?: boolean }) =>
      request(path(force), "PUT", body),
    onSuccess: () => finish(done),
  });
  const remove = useMutation({
    mutationFn: (force: boolean) => request(path(force), "DELETE"),
    onSuccess: () => finish("Deleted"),
  });
  const conflict = (m: { error: Error | null }) =>
    (m.error as ApiError | null)?.status === 409;
  return {
    id,
    save,
    remove,
    conflicts: conflict(save) ? (
      <Ask
        title="Deleted on another device"
        close={save.reset}
        first={{ label: "Leave deleted", onClick: () => void finish() }}
        second={{
          label: "Restore with my changes",
          onClick: () =>
            save.variables && save.mutate({ ...save.variables, force: true }),
        }}
      >
        {save.error!.message}. Your changes are still here.
      </Ask>
    ) : conflict(remove) ? (
      <Ask
        title="Changed on another device"
        close={remove.reset}
        first={{ label: "Keep it", onClick: () => void finish() }}
        second={{ label: "Delete anyway", onClick: () => remove.mutate(true) }}
      >
        This entry was changed after you opened it. Nothing was deleted.
      </Ask>
    ) : null,
    saveError: !conflict(save) && save.error,
    removeError: conflict(remove) ? null : remove.error,
  };
}

/** What both forms share: the bike, doubts about the odometer, conflicts, deleting and the buttons. */
function EntryForm({
  bikes,
  bikeId,
  setBike,
  entry,
  existing,
  standalone,
  read,
  edit,
  close,
  action,
  deleting,
  children,
}: {
  bikes: Motorcycle[];
  bikeId: string;
  setBike: (id: string) => void;
  entry: ReturnType<typeof useEntry>;
  existing: boolean;
  standalone: boolean;
  read: (form: FormData) => { date: string; mileage: number; body: unknown };
  edit: EditEntry;
  close: () => void;
  action: string;
  /** What deleting does. */
  deleting: string;
  children: ReactNode;
}) {
  const dated = useDated(bikeId),
    [asking, ask] = useState<{ doubt: Doubt; body: unknown } | null>(null),
    [confirming, confirm] = useState(false),
    { save, remove } = entry;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { date, mileage, body } = read(new FormData(e.currentTarget)),
      found = doubt(dated.data ?? [], {
        id: entry.id,
        date,
        mileage,
        standalone,
      });
    if (found) ask({ doubt: found, body });
    else save.mutate({ body });
  }
  const fix = asking?.doubt.fix;
  return (
    <>
      {entry.conflicts}
      {asking && (
        <Ask
          title="Check the odometer"
          close={() => ask(null)}
          first={
            fix
              ? {
                  label:
                    "Fix the " +
                    (fix.reading?.source === "IMPORTED"
                      ? "earlier"
                      : readOn(fix)) +
                    (fix.log ? " service" : " reading"),
                  onClick: () => editDated(edit, bikeId, fix),
                }
              : { label: "Change it", onClick: () => ask(null) }
          }
          second={{
            label: fix ? "Save it anyway" : "Yes, save it",
            onClick: () => {
              ask(null);
              save.mutate({ body: asking.body });
            },
          }}
        >
          {asking.doubt.text}
        </Ask>
      )}
      <Confirm
        open={confirming && !entry.conflicts}
        onOpenChange={confirm}
        title="Delete this entry?"
        description={deleting}
        action="Delete"
        destructive
        pending={remove.isPending}
        error={entry.removeError}
        onConfirm={() => remove.mutate(false)}
      />
      <form onSubmit={submit}>
        {!existing && bikes.length > 1 && (
          <Label>
            Bike
            <FormSelect
              value={bikeId}
              required
              onChange={(e) => setBike(e.target.value)}
            >
              {bikes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </FormSelect>
          </Label>
        )}
        {children}
        {entry.saveError && (
          <ErrorState
            error={entry.saveError}
            retry={() => save.variables && save.mutate(save.variables)}
          />
        )}
        <footer>
          {existing && (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive md:mr-auto"
              onClick={() => confirm(true)}
            >
              <Trash2 />
              Delete
            </Button>
          )}
          <Button
            variant="outline"
            type="button"
            className="max-md:hidden"
            onClick={close}
          >
            Cancel
          </Button>
          {/* Without the other readings, a mistyped one would be saved without asking. */}
          <Button disabled={save.isPending || dated.isPending}>
            {save.isPending ? "Saving…" : action}
          </Button>
        </footer>
      </form>
    </>
  );
}

/** The last reading, for below an empty odometer field. */
const lastRead = (entries: Dated[] | undefined, except?: string) => {
  const last = entries?.find((e) => e.id !== except);
  return last && `Last: ${number(last.mileage)} km (${readOn(last)})`;
};
type FormProps = {
  bikes: Motorcycle[];
  bikeId?: string;
  edit: EditEntry;
  close: () => void;
};

export function OdometerForm({
  bikes,
  bikeId: initial,
  reading,
  edit,
  close,
}: FormProps & { reading?: OdometerReading }) {
  const [bikeId, setBike] = useState(initial || bikes[0]?.id || ""),
    dated = useDated(bikeId),
    entry = useEntry({
      kind: "readings",
      bikeId,
      entry: reading,
      done: "Odometer updated",
      close,
    });
  return (
    <EntryForm
      {...{ bikes, bikeId, setBike, entry, edit, close }}
      existing={!!reading}
      standalone
      read={(form) => {
        const body = readFields(odometerFields, form) as {
          mileage: number;
          dateRead: string;
        };
        return { body, mileage: body.mileage, date: body.dateRead };
      }}
      action={reading ? "Save reading" : "Update odometer"}
      deleting="The bike’s odometer and what is due are worked out again from the entries that remain."
    >
      {odometerFields.map((f, i) => (
        <FieldInput
          key={f.name}
          field={
            i === 0 ? { ...f, hint: lastRead(dated.data, reading?.id) } : f
          }
          autoFocus={i === 0}
          value={
            i === 0
              ? reading?.mileage
              : reading && reading.source !== "IMPORTED"
                ? reading.dateRead
                : today()
          }
        />
      ))}
      {!reading && !!dated.data?.length && (
        <div>
          <p className="mb-1 text-sm font-medium">Recent readings</p>
          <ul className="divide-y rounded-lg border max-md:rounded-2xl">
            {dated.data.slice(0, 4).map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm hover:bg-accent/60"
                  onClick={() => editDated(edit, bikeId, e)}
                >
                  <span className="font-medium">{number(e.mileage)} km</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {readOn(e)}
                    {e.log && ", " + e.log.templateName}
                  </span>
                  <Pencil className="size-4 text-muted-foreground" />
                  <span className="sr-only">Edit</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </EntryForm>
  );
}

export function ServiceForm({
  bikes,
  bikeId: initial,
  scheduleId,
  log,
  edit,
  close,
}: FormProps & {
  /** The task to start with. */
  scheduleId?: string;
  log?: ServiceLog;
}) {
  const [bikeId, setBike] = useState(initial || bikes[0]?.id || ""),
    dated = useDated(bikeId),
    schedules = useQuery({
      queryKey: ["schedules", bikeId],
      queryFn: () => all<Schedule>("/motorcycles/" + bikeId + "/schedules"),
      enabled: !!bikeId,
    }),
    entry = useEntry({
      kind: "logs",
      bikeId,
      entry: log,
      done: log ? "Service saved" : "Service logged",
      close,
    });
  // Read today already, so it is almost certainly the same.
  const now = dated.data?.find((e) => e.date === today())?.mileage;
  const values: Record<string, string | number | null | undefined> = log
    ? { ...log }
    : { dateOfService: today(), mileageAtService: now };
  return (
    <EntryForm
      {...{ bikes, bikeId, setBike, entry, edit, close }}
      existing={!!log}
      standalone={false}
      read={(form) => {
        const body = {
          scheduleId: String(form.get("scheduleId")),
          ...readFields(logFields, form),
        } as unknown as CreateServiceLogRequest;
        return {
          body,
          mileage: body.mileageAtService,
          date: body.dateOfService,
        };
      }}
      action={log ? "Save service" : "Log service"}
      deleting={`The ${log?.templateName} service will no longer count, so its next due point changes.`}
    >
      {schedules.isPending || dated.isPending ? (
        <Loading />
      ) : schedules.error ? (
        <ErrorState error={schedules.error} retry={() => schedules.refetch()} />
      ) : (
        <>
          <Label>
            Task
            <FormSelect
              name="scheduleId"
              key={bikeId}
              required
              defaultValue={log?.scheduleId ?? scheduleId}
            >
              <option value="">Choose a task</option>
              {log && !schedules.data.some((s) => s.id === log.scheduleId) && (
                <option value={log.scheduleId}>
                  {log.templateName} (removed)
                </option>
              )}
              {schedules.data.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.templateName}
                  {s.isActive ? "" : " (paused)"}
                </option>
              ))}
            </FormSelect>
          </Label>
          <div className="grid gap-4 md:grid-cols-2">
            {logFields.map((f) => (
              <FieldInput
                key={bikeId + f.name}
                field={
                  f.name === "mileageAtService"
                    ? { ...f, hint: lastRead(dated.data, log?.id) }
                    : f
                }
                value={values[f.name]}
              />
            ))}
          </div>
        </>
      )}
    </EntryForm>
  );
}
