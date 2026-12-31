import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { all, request, type ApiError } from "./api";
import type { Editor } from "./app-context";
import { Button } from "./components/ui/button";
import { Label } from "./components/ui/label";
import { Switch } from "./components/ui/switch";
import { dropDraft, keepDraft, readDraft } from "./drafts";
import { fuelFields, logFields, odometerFields, readFields } from "./fields";
import { date, number, today } from "./format";
import { doubt, readOn, type Dated, type Doubt } from "./odometer";
import { useDated, useSchedules } from "./queries";
import { FieldInput } from "./settings";
import type {
  CreateServiceLogRequest,
  FuelFill,
  Motorcycle,
  OdometerReading,
  SaveFuelRequest,
  Schedule,
  ServiceLog,
} from "./types";
import { Ask, Confirm, ErrorState, FormSelect, Loading } from "./ui";

type Edit = (e: Editor) => void;
type Kind = Editor["kind"];
const paths = { log: "logs", mileage: "readings", fuel: "fuel" };
const editDated = (edit: Edit, bike: string, e: Dated) =>
  edit({
    kind: e.log ? "log" : e.fuel ? "fuel" : "mileage",
    bike,
    log: e.log,
    reading: e.reading,
    fuel: e.fuel,
  });
type Saved = { id: string; updatedAt: string };

/** Saves or deletes one history entry, and asks when another device got there first. */
function useEntry<T extends Saved>({
  kind,
  bikeId,
  entry,
  done,
  close,
}: {
  kind: Kind;
  bikeId: string;
  /** The one being edited; without it a new one is added. */
  entry?: T;
  /** What to say after adding one. */
  done: (saved: T) => string | Promise<string>;
  close: () => void;
}) {
  const qc = useQueryClient(),
    [draft] = useState(() => (entry ? null : readDraft(kind, bikeId))),
    // Made once per form, so saving again after a lost answer cannot add a second entry.
    [id] = useState(() => entry?.id ?? draft?.id ?? crypto.randomUUID()),
    // The version on screen, even if a sync replaces it meanwhile.
    [base] = useState(entry?.updatedAt);
  const path = (force: boolean, base?: string) => {
    const query = new URLSearchParams({
      ...(base && { base }),
      ...(force && { force: "true" }),
    });
    return `/motorcycles/${bikeId}/${paths[kind]}/${id}?${query}`;
  };
  const finish = async (message?: string) => {
    if (message) toast.success(message);
    if (!entry) dropDraft(kind, bikeId);
    close();
    await qc.invalidateQueries();
  };
  /** The entry is as it was just saved, so undoing deletes exactly that. */
  const undo = async (saved: T) => {
    try {
      await request(path(false, saved.updatedAt), "DELETE");
      toast.success("Undone");
    } catch (e) {
      toast.error((e as Error).message);
    }
    await qc.invalidateQueries();
  };
  const save = useMutation({
    mutationFn: ({ body, force = false }: { body: unknown; force?: boolean }) =>
      request<T>(path(force, base), "PUT", body),
    onSuccess: async (saved) => {
      if (entry) return finish("Saved");
      const text = await done(saved);
      toast.success(text, {
        duration: 8000,
        action: { label: "Undo", onClick: () => void undo(saved) },
      });
      await finish();
    },
  });
  const remove = useMutation({
    mutationFn: (force: boolean) => request(path(force, base), "DELETE"),
    onSuccess: () => finish("Deleted"),
  });
  const conflict = (m: { error: Error | null }) =>
    (m.error as ApiError | null)?.status === 409;
  return {
    id,
    kind,
    draft,
    existing: !!entry,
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

/** What the forms share: the bike, the draft, doubts about the odometer, conflicts, deleting and the buttons. */
function EntryForm({
  bikes,
  bikeId,
  entry,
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
  entry: Omit<ReturnType<typeof useEntry>, "undo">;
  standalone: boolean;
  read: (form: FormData) => { date: string; mileage: number; body: unknown };
  edit: Edit;
  close: () => void;
  action: string;
  /** What deleting does. */
  deleting: string;
  children: ReactNode;
}) {
  const dated = useDated(bikeId),
    [asking, ask] = useState<{ doubt: Doubt; body: unknown } | null>(null),
    [confirming, confirm] = useState(false),
    { save, remove, kind, existing, draft } = entry,
    typed = useRef(!!draft);
  const keep = (form: HTMLFormElement) => {
    typed.current = true;
    keepDraft(kind, bikeId, {
      id: entry.id,
      at: new Date().toISOString(),
      values: Object.fromEntries(new FormData(form)) as Record<string, string>,
    });
  };
  /** Takes along what was typed, except tasks, which the other bike does not have. */
  const changeBike = (to: string) => {
    const mine = typed.current && readDraft(kind, bikeId);
    if (mine) {
      dropDraft(kind, bikeId);
      const { scheduleId, ...values } = mine.values;
      void scheduleId;
      keepDraft(kind, to, { ...mine, id: crypto.randomUUID(), values });
    }
    edit({ kind, bike: to });
  };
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
                    (fix.log ? " service" : fix.fuel ? " fill-up" : " reading"),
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
      <form
        onSubmit={submit}
        onChange={(e) => {
          // The bike has no name: it is not part of the entry.
          if (!existing && (e.target as unknown as HTMLInputElement).name)
            keep(e.currentTarget);
        }}
      >
        {draft && (
          <p className="flex items-center justify-between gap-3 text-sm">
            Unfinished from{" "}
            {new Intl.DateTimeFormat("en-PH", {
              ...(draft.at.slice(0, 10) !==
                new Date().toISOString().slice(0, 10) && {
                month: "short",
                day: "numeric",
              }),
              hour: "numeric",
              minute: "2-digit",
            }).format(new Date(draft.at))}
            .
            <Button
              type="button"
              variant="ghost"
              className="ml-auto text-primary max-md:h-12"
              onClick={() => {
                dropDraft(kind, bikeId);
                edit({ kind, bike: bikeId });
              }}
            >
              Start over
            </Button>
          </p>
        )}
        {!existing && bikes.length > 1 && (
          <Label>
            Bike
            <FormSelect
              value={bikeId}
              required
              onChange={(e) => changeBike(e.target.value)}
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
  bikeId: string;
  /** Opens this or another form anew, for another bike or an earlier entry that was the wrong one. */
  edit: Edit;
  close: () => void;
};

export function OdometerForm({
  bikes,
  bikeId,
  reading,
  edit,
  close,
}: FormProps & { reading?: OdometerReading }) {
  const dated = useDated(bikeId),
    entry = useEntry({
      kind: "mileage",
      bikeId,
      entry: reading,
      done: () => "Odometer updated",
      close,
    }),
    typed = entry.draft?.values;
  return (
    <EntryForm
      {...{ bikes, bikeId, entry, edit, close }}
      standalone
      read={(form) => {
        const body = readFields(odometerFields, form) as {
          mileage: number;
          dateRead: string;
        };
        return { body, mileage: body.mileage, date: body.dateRead };
      }}
      action={reading ? "Save reading" : "Save odometer"}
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
            typed?.[f.name] ??
            (i === 0
              ? reading?.mileage
              : reading && reading.source !== "IMPORTED"
                ? reading.dateRead
                : today())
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
                    {e.fuel && ", Fuel"}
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

function SwitchField({
  name,
  label,
  detail,
  on,
}: {
  name: string;
  label: string;
  detail?: string;
  on: boolean;
}) {
  const id = useId();
  return (
    <Label className="flex min-h-12 items-center justify-between gap-4">
      <span>
        {label}
        {detail && (
          <span
            id={id}
            className="mt-0.5 block text-sm font-normal text-muted-foreground"
          >
            {detail}
          </span>
        )}
      </span>
      <Switch
        name={name}
        aria-label={label}
        aria-describedby={detail && id}
        defaultChecked={on}
      />
    </Label>
  );
}
/** Fields that are rarely needed. Opens by itself when one of them is wrong. */
function More({
  label,
  open,
  children,
}: {
  label: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <details
      className="group/fold"
      open={open}
      onInvalidCapture={(e) => (e.currentTarget.open = true)}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">
        {label}
        <ChevronDown className="size-5 text-muted-foreground transition-transform group-open/fold:rotate-180" />
      </summary>
      <div className="grid gap-4 pt-1">{children}</div>
    </details>
  );
}

export function FuelForm({
  bikes,
  bikeId,
  fuel,
  edit,
  close,
}: FormProps & { fuel?: FuelFill }) {
  const dated = useDated(bikeId),
    entry = useEntry({
      kind: "fuel",
      bikeId,
      entry: fuel,
      done: () => "Fill-up logged",
      close,
    }),
    typed = entry.draft?.values,
    { mileage, litres, paid, dateFilled, notes } = fuelFields,
    on = (name: "fullTank" | "missedBefore", otherwise: boolean) =>
      typed ? name in typed : (fuel?.[name] ?? otherwise);
  return (
    <EntryForm
      {...{ bikes, bikeId, entry, edit, close }}
      standalone={false}
      read={(form) => {
        const body = {
          ...readFields(Object.values(fuelFields), form),
          fullTank: form.has("fullTank"),
          missedBefore: form.has("missedBefore"),
        } as unknown as SaveFuelRequest;
        return { body, mileage: body.mileage, date: body.dateFilled };
      }}
      action="Save fuel"
      deleting="Its fuel and cost no longer count, and the odometer is worked out again from the entries that remain."
    >
      <FieldInput
        field={{ ...mileage, hint: lastRead(dated.data, fuel?.id) }}
        value={typed?.mileage ?? fuel?.mileage}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-4">
        <FieldInput field={litres} value={typed?.litres ?? fuel?.litres} />
        <FieldInput field={paid} value={typed?.paid ?? fuel?.paid} />
      </div>
      <SwitchField
        name="fullTank"
        label="Full tank"
        on={on("fullTank", true)}
      />
      <More
        label="More: date, missed fill-up, notes"
        open={!!fuel || (!!typed && typed.dateFilled !== today())}
      >
        <FieldInput
          field={dateFilled}
          value={typed?.dateFilled ?? fuel?.dateFilled ?? today()}
        />
        <SwitchField
          name="missedBefore"
          label="I missed logging a fill-up before this"
          detail="Fuel economy starts again from here."
          on={on("missedBefore", false)}
        />
        <FieldInput field={notes} value={typed?.notes ?? fuel?.notes} />
      </More>
    </EntryForm>
  );
}

/** "Service logged. Next at 19,250 km" */
async function nextDue(bikeId: string, scheduleId: string) {
  const s = await all<Schedule>("/motorcycles/" + bikeId + "/schedules")
    .then((list) => list.find((s) => s.id === scheduleId))
    .catch(() => undefined);
  const at = [
    s?.intervalType !== "DATE" &&
      s?.nextDueMileage != null &&
      "at " + number(s.nextDueMileage) + " km",
    s?.intervalType !== "MILEAGE" && s?.nextDueDate && date(s.nextDueDate),
  ].filter(Boolean);
  return "Service logged" + (at.length ? ". Next " + at.join(" or ") : "");
}
export function ServiceForm({
  bikes,
  bikeId,
  scheduleId,
  log,
  edit,
  close,
}: FormProps & {
  /** The task to start with. */
  scheduleId?: string;
  log?: ServiceLog;
}) {
  const dated = useDated(bikeId),
    schedules = useSchedules(bikeId),
    entry = useEntry({
      kind: "log",
      bikeId,
      entry: log,
      done: (saved) => nextDue(bikeId, saved.scheduleId),
      close,
    });
  // Read today already, so it is almost certainly the same.
  const now = dated.data?.find((e) => e.date === today())?.mileage;
  const values: Record<string, string | number | null | undefined> = log
    ? { ...log }
    : {
        dateOfService: today(),
        mileageAtService: now,
        ...entry.draft?.values,
        ...(scheduleId && { scheduleId }),
      };
  return (
    <EntryForm
      {...{ bikes, bikeId, entry, edit, close }}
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
              required
              defaultValue={values.scheduleId as string | undefined}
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
                key={f.name}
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
