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
import {
  byUrgency,
  leftText,
  limits,
  sum,
  workText,
  type Visit,
} from "./display";
import { fuelFields, odometerFields, readFields, visitFields } from "./fields";
import { date, money, number, shortDate, today } from "./format";
import { doubt, readOn, type Dated, type Doubt } from "./odometer";
import { useDated, useItems, useSchedules } from "./queries";
import { FieldInput } from "./settings";
import type {
  FuelFill,
  Motorcycle,
  OdometerReading,
  SaveFuelRequest,
  SaveVisitRequest,
  Schedule,
} from "./types";
import { Ask, Confirm, ErrorState, FormSelect, Loading } from "./ui";

type Edit = (e: Editor) => void;
type Kind = Editor["kind"];
const paths = { log: "visits", mileage: "readings", fuel: "fuel" };
const editDated = (edit: Edit, bike: string, e: Dated) =>
  edit({
    kind: e.visit ? "log" : e.fuel ? "fuel" : "mileage",
    bike,
    visit: e.visit,
    reading: e.reading,
    fuel: e.fuel,
  });
type Saved = { id: string; updatedAt?: string };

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
  done: (body: unknown) => string | Promise<string>;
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
    onSuccess: async (saved, { body }) => {
      if (entry) return finish("Saved");
      const text = await done(body);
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
  what,
  deleting,
  removing = false,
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
  /** Names the entry, to ask whether to delete it. */
  what: string;
  /** What deleting does. */
  deleting: string;
  /** Opened only to delete it. */
  removing?: boolean;
  children: ReactNode;
}) {
  const dated = useDated(bikeId),
    [asking, ask] = useState<{ doubt: Doubt; body: unknown } | null>(null),
    [confirming, confirm] = useState(removing),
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
      const values = Object.fromEntries(
        Object.entries(mine.values).filter(
          ([name]) => !/^(task|id|cost|note):/.test(name),
        ),
      );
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
                    (fix.visit
                      ? " service"
                      : fix.fuel
                        ? " fill-up"
                        : " reading"),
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
        onOpenChange={removing ? close : confirm}
        title={`Delete ${what}?`}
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
      what="this reading"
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
                    {e.visit && ", " + workText(e.visit)}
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
      what="this fill-up"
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
async function logged(bikeId: string, body: SaveVisitRequest) {
  const { services, otherItems } = body;
  if (services.length + otherItems.length > 1)
    return services.length + otherItems.length + " services logged";
  const s = await all<Schedule>("/motorcycles/" + bikeId + "/schedules")
    .then((list) => list.find((s) => s.id === services[0]?.scheduleId))
    .catch(() => undefined);
  const at = [
    s?.intervalType !== "DATE" &&
      s?.nextDueMileage != null &&
      "at " + number(s.nextDueMileage) + " km",
    s?.intervalType !== "MILEAGE" && s?.nextDueDate && date(s.nextDueDate),
  ].filter(Boolean);
  return "Service logged" + (at.length ? ". Next " + at.join(" or ") : "");
}
type ServiceProps = FormProps & {
  /** Tasks to start with. */
  scheduleIds?: string[];
  visit?: Visit;
  remove?: boolean;
};
export function ServiceForm(props: ServiceProps) {
  const dated = useDated(props.bikeId),
    schedules = useSchedules(props.bikeId);
  if (schedules.isPending || dated.isPending) return <Loading />;
  if (schedules.error)
    return (
      <ErrorState error={schedules.error} retry={() => schedules.refetch()} />
    );
  return <VisitForm {...props} schedules={schedules.data} dated={dated.data} />;
}
/** Fields by name. "task:", "id:", "cost:" and "note:" are followed by the key of a row, "other…:" by a number. */
type Values = Record<string, string>;
const text = (v: string | number | null | undefined) => String(v ?? "");
function startValues(
  { visit, scheduleIds }: ServiceProps,
  readToday: number | undefined,
  draft: Values | undefined,
): Values {
  const v: Values = visit
    ? {
        dateOfService: visit.date,
        mileage: text(visit.mileage),
        notes: text(visit.notes),
      }
    : { dateOfService: today(), mileage: text(readToday), ...draft };
  for (const l of visit?.logs ?? [])
    Object.assign(v, {
      ["task:" + l.id]: "on",
      ["id:" + l.id]: l.id,
      ["cost:" + l.id]: text(l.cost),
      ["note:" + l.id]: text(l.notes),
    });
  visit?.others.forEach((o, i) =>
    Object.assign(v, {
      ["other:" + i]: o.name,
      ["othercost:" + i]: text(o.cost),
      ["othernote:" + i]: text(o.notes),
    }),
  );
  if (visit) {
    const items = visit.logs.length + visit.others.length,
      itemised = sum([...visit.logs, ...visit.others].map((x) => x.cost));
    if (items === 1 || visit.total !== itemised) v.total = text(visit.total);
  }
  for (const id of scheduleIds ?? []) v["task:" + id] = "on";
  for (const name of Object.keys(v))
    if (name.startsWith("task:"))
      v[name.replace("task:", "id:")] ||= crypto.randomUUID();
  return v;
}

function VisitForm({
  schedules,
  dated,
  ...props
}: ServiceProps & { schedules: Schedule[]; dated?: Dated[] }) {
  const { bikes, bikeId, scheduleIds = [], visit, edit, close } = props,
    items = useItems(),
    entry = useEntry({
      kind: "log",
      bikeId,
      entry: visit,
      done: (body) => logged(bikeId, body as SaveVisitRequest),
      close,
    }),
    // Read today already, so it is almost certainly the same.
    readToday = dated?.find((e) => e.date === today())?.mileage,
    [v, set] = useState(() =>
      startValues(props, readToday, entry.draft?.values),
    );
  const dueOf = (s: Schedule) => items.data?.find((i) => i.scheduleId === s.id),
    [order] = useState(scheduleIds),
    rows = [
      ...(visit?.logs ?? []).map((l) => ({
        key: l.id,
        scheduleId: l.scheduleId,
        name:
          l.templateName +
          (schedules.some((s) => s.id === l.scheduleId) ? "" : " (removed)"),
        detail: "",
      })),
      ...schedules
        .filter((s) => !visit?.logs.some((l) => l.scheduleId === s.id))
        .map((s) => ({ s, due: dueOf(s) }))
        .sort(
          (a, b) =>
            Number(order.includes(b.s.id)) - Number(order.includes(a.s.id)) ||
            Number(!a.due) - Number(!b.due) ||
            (a.due && b.due ? byUrgency(a.due, b.due) : 0) ||
            a.s.templateName.localeCompare(b.s.templateName),
        )
        .map(({ s, due }) => {
          const [first] = due ? limits(due) : [];
          return {
            key: s.id,
            scheduleId: s.id,
            name: s.templateName,
            detail: !s.isActive ? "Paused" : first ? leftText(first) : "",
          };
        }),
    ];
  const chosen = rows.filter((r) => v["task:" + r.key]),
    lastOther = Object.keys(v)
      .filter((name) => name.startsWith("other:") && v[name].trim())
      .map((name) => Number(name.slice(6)))
      .reduce((a, b) => Math.max(a, b), -1),
    // One more than are filled in, so there is always an empty one.
    otherRows = Array.from({ length: lastOther + 2 }, (_, i) => i),
    others = otherRows.filter((i) => v["other:" + i]?.trim()),
    count = chosen.length + others.length,
    amount = (name: string) => (v[name] ? Number(v[name]) : undefined),
    details = [
      ...chosen.map((r) => ({
        key: r.key,
        name: r.name,
        cost: "cost:" + r.key,
        note: "note:" + r.key,
      })),
      ...others.map((i) => ({
        key: "o" + i,
        name: v["other:" + i],
        cost: "othercost:" + i,
        note: "othernote:" + i,
      })),
    ],
    itemised = sum(details.map((d) => amount(d.cost))),
    total = amount("total");
  const body = (): SaveVisitRequest => {
    // The total of a single item is its cost, which its task then shows too.
    const about = (cost: string, note: string) => ({
      cost: count === 1 ? total : amount(cost),
      notes: v[note] || undefined,
    });
    return {
      dateOfService: v.dateOfService,
      mileage: Number(v.mileage),
      total: count === 1 ? undefined : total,
      notes: v.notes || undefined,
      services: chosen.map((r) => ({
        id: v["id:" + r.key],
        scheduleId: r.scheduleId,
        ...about("cost:" + r.key, "note:" + r.key),
      })),
      otherItems: others.map((i) => ({
        name: v["other:" + i].trim(),
        ...about("othercost:" + i, "othernote:" + i),
      })),
    };
  };
  const {
    dateOfService,
    mileage,
    total: totalField,
    cost,
    notes,
  } = visitFields;
  return (
    <EntryForm
      {...{ bikes, bikeId, entry, edit, close }}
      removing={props.remove}
      standalone={false}
      read={() => ({
        body: body(),
        mileage: Number(v.mileage),
        date: v.dateOfService,
      })}
      action={
        visit
          ? "Save visit"
          : count > 1
            ? `Save ${count} services`
            : "Save service"
      }
      what={"the " + (visit ? shortDate(visit.date) : "") + " visit"}
      deleting={`What was done (${visit ? workText(visit) : ""}) will no longer count, so what is due next may change.`}
    >
      <div
        className="contents"
        onChange={(e) => {
          const { name, type, checked, value } =
              e.target as unknown as HTMLInputElement,
            id = name.replace("task:", "id:"),
            fresh = crypto.randomUUID();
          if (!name) return;
          set((old) => ({
            ...old,
            [name]: type === "checkbox" ? (checked ? "on" : "") : value,
            ...(name.startsWith("task:") && { [id]: old[id] || fresh }),
          }));
        }}
      >
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-medium">What was done?</legend>
          <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border max-md:rounded-2xl">
            {rows.map((r) => (
              <li key={r.key}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-accent/60">
                  <input
                    type="checkbox"
                    name={"task:" + r.key}
                    defaultChecked={!!v["task:" + r.key]}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">{r.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {r.detail}
                  </span>
                </label>
                {v["task:" + r.key] && (
                  <input
                    type="hidden"
                    name={"id:" + r.key}
                    value={v["id:" + r.key]}
                  />
                )}
              </li>
            ))}
          </ul>
        </fieldset>
        {otherRows.map((i) => (
          <FieldInput
            key={i}
            field={{
              name: "other:" + i,
              label: i ? "More other work" : "Other work",
              placeholder: "Not on the schedule, such as a puncture repair",
              maxLength: 255,
            }}
            value={v["other:" + i]}
          />
        ))}
        <div className="grid grid-cols-2 gap-4">
          <FieldInput
            field={{ ...mileage, hint: lastRead(dated, visit?.id) }}
            value={v.mileage}
            autoFocus={scheduleIds.length > 0 && !v.mileage}
          />
          <FieldInput
            field={{
              ...totalField,
              hint:
                count < 2 || !itemised
                  ? undefined
                  : total == null
                    ? money(itemised) + " from the items below"
                    : total > itemised
                      ? money(sum([total, -itemised])) + " not itemised"
                      : total < itemised
                        ? "The items add up to " + money(itemised)
                        : undefined,
            }}
            value={v.total}
          />
        </div>
        <More
          label={
            count > 1 ? "More: date, cost per item, notes" : "More: date, notes"
          }
          open={!!visit || (!!entry.draft && v.dateOfService !== today())}
        >
          <FieldInput field={dateOfService} value={v.dateOfService} />
          {details.map((d) =>
            count > 1 ? (
              <fieldset key={d.key} className="grid grid-cols-2 gap-4">
                <legend className="mb-1.5 text-sm font-medium">{d.name}</legend>
                <FieldInput
                  field={{ ...cost, name: d.cost }}
                  value={v[d.cost]}
                />
                <FieldInput
                  field={{ name: d.note, label: "Note" }}
                  value={v[d.note]}
                />
              </fieldset>
            ) : (
              <FieldInput
                key={d.key}
                field={{ ...notes, name: d.note }}
                value={v[d.note]}
              />
            ),
          )}
          {(count !== 1 || v.notes) && (
            <FieldInput
              field={{ ...notes, label: "Notes about the visit" }}
              value={v.notes}
            />
          )}
        </More>
      </div>
    </EntryForm>
  );
}
