import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArchiveRestore,
  BellRing,
  ChevronRight,
  Clock,
  Globe,
  KeyRound,
  RefreshCw,
  Server,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { useApp } from "../app-context";
import { draftOf, keepDraft, withoutTasks } from "../drafts";
import type { Field, FieldValues } from "../fields";
import {
  EditFieldSheet,
  SettingsFields,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
} from "../settings";
import { Confirm, Empty, ErrorState, Loading } from "../ui";
import { phoneStore, send, syncNow } from "./app";
import { date, money, number } from "../format";
import type {
  FuelFill,
  OdometerReading,
  SaveVisitRequest,
  ServiceLog,
} from "../types";
import { remindersOn, setReminders } from "./reminders";
import {
  describe,
  type Op,
  type OutboxRow,
  type SavedCopy,
  type Unmatched,
} from "./store";
import { sendRecords, serverUrl, takeRecords } from "./sync";

const labels: Record<Op["type"], string> = {
  CREATE_BIKE: "New bike",
  UPDATE_BIKE: "Bike details",
  UPDATE_MILEAGE: "Mileage update",
  DELETE_BIKE: "Bike removal",
  CREATE_SCHEDULE: "New schedule",
  UPDATE_SCHEDULE: "Schedule change",
  DELETE_SCHEDULE: "Schedule removal",
  CREATE_LOG: "Service log",
  SAVE_LOG: "Service",
  DELETE_LOG: "Service deletion",
  SAVE_READING: "Odometer reading",
  DELETE_READING: "Reading deletion",
  SAVE_FUEL: "Fill-up",
  DELETE_FUEL: "Fill-up deletion",
  SAVE_VISIT: "Service visit",
  DELETE_VISIT: "Visit deletion",
  UPDATE_NOTIFICATION_SETTINGS: "Reminder settings",
};
const time = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

const serverFields: Field[] = [
  {
    name: "url",
    label: "Server address",
    icon: Globe,
    required: true,
    placeholder: "192.168.1.5",
    inputMode: "url",
    autoCapitalize: "none",
    autoCorrect: "off",
    hint: "The address of your home server on your Wi-Fi.",
    show: (v) => v.replace(/^https?:\/\//, ""),
  },
  {
    name: "token",
    label: "Sync token",
    type: "password",
    icon: KeyRound,
    required: true,
    autoComplete: "off",
    hint: "SYNC_TOKEN from your server’s .env file.",
    show: () => "••••••••",
  },
];

const usePhoneStatus = () =>
  useQuery({
    queryKey: ["phone"],
    queryFn: async () => {
      const store = await phoneStore(),
        outbox = await store.outbox(),
        failed = outbox.filter((r) => r.error),
        conflicts = failed.filter((r) => r.op.conflict),
        refused = failed.filter((r) => !r.op.conflict);
      return {
        meta: await store.meta(),
        conflicts,
        refused,
        waiting: outbox.length - failed.length,
        reminders: await remindersOn(store),
      };
    },
  });

/** One word or two on how sync stands, for the list of settings. */
export function SyncStatus() {
  const { data } = usePhoneStatus();
  if (!data) return null;
  const { meta, conflicts, refused, waiting } = data,
    problem = meta.mismatch
      ? "Paused"
      : conflicts.length
        ? conflicts.length + " to decide"
        : refused.length
          ? refused.length + " couldn’t sync"
          : null;
  if (problem)
    return <span className="font-medium text-destructive">{problem}</span>;
  return !meta.url
    ? "Not connected"
    : waiting
      ? waiting + " waiting"
      : meta.lastSync
        ? time(meta.lastSync)
        : "Never synced";
}
/** On Home: what is waiting or needs a decision. Nothing while all is well. */
export function SyncNote() {
  const { data } = usePhoneStatus();
  if (!data) return null;
  const { meta, conflicts, refused, waiting } = data,
    changes = (n: number) => n + (n === 1 ? " change" : " changes"),
    problem = meta.mismatch
      ? "Sync is paused. This server doesn’t match your phone."
      : conflicts.length
        ? changes(conflicts.length) + " to decide on: which version to keep?"
        : refused.length
          ? changes(refused.length) + " couldn’t sync."
          : null;
  if (problem)
    return (
      <Link
        to="/settings/sync"
        className="mb-4 flex min-h-12 items-center gap-3 rounded-2xl border border-destructive/40 px-4 py-2 font-medium"
      >
        <TriangleAlert className="size-5 text-destructive" />
        <span className="flex-1">{problem}</span>
        <ChevronRight className="size-5 text-muted-foreground" />
      </Link>
    );
  if (!waiting || !meta.url) return null;
  return (
    <p className="mb-3 text-sm">
      Saved on this phone. {changes(waiting)} will sync at home.
    </p>
  );
}

export function ReminderToggle() {
  const phone = usePhoneStatus();
  const change = useMutation({
    mutationFn: async (on: boolean) => setReminders(await phoneStore(), on),
    onSettled: () => phone.refetch(),
  });
  return (
    <SettingsToggleRow
      icon={BellRing}
      label="Daily reminder"
      detail={
        change.error ? (
          <span role="alert" className="text-destructive">
            {change.error.message}
          </span>
        ) : (
          "One summary a day while something needs attention."
        )
      }
      checked={change.isPending ? change.variables : !!phone.data?.reminders}
      disabled={!phone.data || change.isPending}
      onChange={(on) => change.mutate(on)}
    />
  );
}

const facts = (x: object | null | undefined) => {
  const e = { ...x } as Partial<
      ServiceLog & OdometerReading & FuelFill & SaveVisitRequest
    >,
    km = e.mileageAtService ?? e.mileage,
    on = e.dateOfService ?? e.dateRead ?? e.dateFilled;
  return [
    e.templateName,
    e.services?.length &&
      e.services.length + (e.services.length === 1 ? " service" : " services"),
    ...(e.otherItems ?? []).map((o) => o.name),
    km != null && number(km) + " km",
    on && date(on),
    e.litres != null && e.litres + " L",
    (e.cost ?? e.paid ?? e.total) != null && money(e.cost ?? e.paid ?? e.total),
    e.notes,
  ]
    .filter(Boolean)
    .join(", ");
};
/** One entry changed here and deleted there, or the other way round. Both are kept until this is answered. */
function Conflict({ row, done }: { row: OutboxRow; done: () => unknown }) {
  const deletedHere = row.op.type.startsWith("DELETE_"),
    bikeGone = row.error?.includes("bike");
  const answer = useMutation({
    mutationFn: async (insist: boolean) => {
      const store = await phoneStore();
      await (insist ? store.insist(row.seq) : store.discard(row.seq));
    },
    onSuccess: done,
  });
  return (
    <section className="mt-7 grid gap-3 rounded-3xl border border-destructive/40 bg-card p-4">
      <h2>{labels[row.op.type]}: which one to keep?</h2>
      <p>
        {deletedHere
          ? "You deleted this entry here, but it was changed on another device."
          : bikeGone
            ? "You saved this entry here, but its bike was removed on another device."
            : "You changed this entry here, but it was deleted on another device."}
      </p>
      <p className="font-medium text-foreground">
        {deletedHere
          ? "There: " + facts(row.op.conflict?.current)
          : "Here: " + facts(row.op.body as object)}
      </p>
      {answer.error && (
        <p role="alert" className="text-destructive">
          {answer.error.message}
        </p>
      )}
      <Button
        className="h-12"
        disabled={answer.isPending}
        onClick={() => answer.mutate(false)}
      >
        {deletedHere ? "Keep it" : bikeGone ? "Leave removed" : "Leave deleted"}
      </Button>
      <Button
        variant="secondary"
        className="h-12"
        disabled={answer.isPending}
        onClick={() => answer.mutate(true)}
      >
        {deletedHere
          ? "Delete anyway"
          : bikeGone
            ? "Restore the bike with it"
            : "Restore with my changes"}
      </Button>
    </section>
  );
}

/** Nothing has changed on either side yet, and nothing does until one of these is chosen. */
function Mismatch({ lost, done }: { lost: Unmatched; done: () => void }) {
  const [confirming, confirm] = useState(false),
    behind = describe([...lost.missing, ...lost.older]);
  const give = useMutation({
    mutationFn: async () => sendRecords(await phoneStore(), send),
    onSuccess: done,
  });
  const take = useMutation({
    mutationFn: async () => takeRecords(await phoneStore(), send),
    onSuccess: () => {
      confirm(false);
      done();
    },
  });
  return (
    <section
      role="alert"
      className="grid gap-3 rounded-3xl border border-destructive/40 bg-card p-4"
    >
      <h2>This server doesn’t match your phone</h2>
      <p>
        It may be an older copy, or another server.
        {behind && " It lacks, or has older versions of: " + behind + "."}
        {lost.extra.length > 0 &&
          " It has " +
            describe(lost.extra) +
            " that this phone doesn’t, possibly deleted since."}{" "}
        Nothing was changed. Sync stays paused until you choose.
      </p>
      {give.error && <p className="text-destructive">{give.error.message}</p>}
      <Button
        className="h-auto min-h-12 whitespace-normal"
        onClick={() => toast.success("Nothing changed. Sync stays paused.")}
      >
        Keep my phone as it is
      </Button>
      <Button
        variant="secondary"
        className="h-auto min-h-12 whitespace-normal"
        disabled={give.isPending}
        onClick={() => give.mutate()}
      >
        {give.isPending ? "Sending…" : "Send the phone’s records to the server"}
      </Button>
      <Button
        variant="outline"
        className="h-auto min-h-12 whitespace-normal"
        onClick={() => confirm(true)}
      >
        Use the server’s records
      </Button>
      <Confirm
        open={confirming}
        onOpenChange={confirm}
        title="Replace this phone’s records?"
        description={
          (behind ? "This phone will lose " + behind + ". " : "") +
          "Changes waiting to be sent are dropped. A copy of this phone’s records is kept here first, so you can add them back."
        }
        action="Replace them"
        destructive
        pending={take.isPending}
        error={take.error}
        onConfirm={() => take.mutate()}
      />
    </section>
  );
}
function SavedCopyRow({ copy, done }: { copy: SavedCopy; done: () => void }) {
  const restore = useMutation({
    mutationFn: async () => {
      const store = await phoneStore();
      await sendRecords(store, send, copy);
      await store.setMeta({ savedCopy: "" });
    },
    onSuccess: done,
  });
  return (
    <SettingsSection
      title="Saved copy"
      note="Adds what the server lacks. Newer and deleted entries stay as they are."
    >
      <SettingsRow
        icon={ArchiveRestore}
        label="Records from before the switch"
        detail={restore.error?.message ?? time(copy.at)}
      >
        <Button
          variant="secondary"
          className="-mr-1"
          disabled={restore.isPending}
          onClick={() => restore.mutate()}
        >
          Add back
        </Button>
      </SettingsRow>
    </SettingsSection>
  );
}

/** What a refused change holds, so nothing typed is lost with it. */
function Refused({
  row: { op, error },
  discard,
}: {
  row: OutboxRow;
  discard: () => void;
}) {
  const { bikes, bike, open } = useApp(),
    copy = draftOf(op.type, op.body),
    own = bikes.find((b) => b.id === (op.bikeId ?? op.targetId)),
    to = own ?? bike,
    holds = facts(op.body as object);
  return (
    <li className="grid gap-3 bg-card px-4 py-3">
      <div>
        <p className="flex items-center gap-2 font-medium text-foreground">
          <TriangleAlert className="size-5 text-destructive" />
          {labels[op.type]}
        </p>
        {holds && <p className="break-words">{holds}</p>}
        <p className="text-sm">
          {time(op.occurredAt)}: {error}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {copy && to && (
          <Button
            variant="secondary"
            className="h-12"
            onClick={() => {
              const { kind, draft } = copy;
              keepDraft(kind, to.id, {
                ...draft,
                // Another bike has other tasks.
                values: own ? draft.values : withoutTasks(draft.values),
              });
              open({ kind, bike: to.id });
            }}
          >
            Copy to a new entry
          </Button>
        )}
        <Button
          variant="ghost"
          className="h-12 text-destructive"
          onClick={discard}
        >
          Discard
        </Button>
      </div>
    </li>
  );
}

export function HomeServer() {
  const phone = usePhoneStatus(),
    [connecting, connect] = useState(false),
    [discarding, setDiscarding] = useState<number | null>(null);
  const sync = useMutation({
    mutationFn: syncNow,
    onSuccess: () => toast.success("Synced", { id: "sync" }),
    onSettled: () => phone.refetch(),
  });
  const discard = useMutation({
    mutationFn: async (seq: number) => (await phoneStore()).discard(seq),
    onSuccess: async () => {
      await phone.refetch();
      setDiscarding(null);
    },
  });
  if (phone.error)
    return <ErrorState error={phone.error} retry={() => phone.refetch()} />;
  if (!phone.data) return <Loading />;
  const { meta, refused, waiting, conflicts } = phone.data;
  const save = async ({ url, token }: FieldValues) => {
    await (
      await phoneStore()
    ).setMeta({
      ...(url != null && { url: serverUrl(String(url)) }),
      ...(token != null && { token: String(token).trim() }),
    });
    await phone.refetch();
    sync.mutate();
  };
  return (
    <div className="max-w-2xl *:first:mt-0">
      {meta.url ? (
        <>
          {meta.mismatch && (
            <Mismatch
              lost={JSON.parse(meta.mismatch)}
              done={() => sync.mutate()}
            />
          )}
          <SettingsSection title="Status">
            <SettingsRow
              icon={Clock}
              label="Last synced"
              value={meta.lastSync ? time(meta.lastSync) : "Never"}
            />
            <SettingsRow
              icon={Upload}
              label="Waiting to send"
              value={waiting || "Nothing"}
            />
          </SettingsSection>
          {sync.error && !meta.mismatch && (
            <p role="alert" className="mt-3 px-4 text-sm text-destructive">
              {sync.error.message}
            </p>
          )}
          <Button
            className="mt-3 h-13 w-full"
            disabled={sync.isPending}
            onClick={() => sync.mutate()}
          >
            <RefreshCw className={sync.isPending ? "animate-spin" : ""} />
            {sync.isPending ? "Syncing…" : "Sync now"}
          </Button>
          <SettingsSection title="Connection">
            <SettingsFields fields={serverFields} values={meta} save={save} />
          </SettingsSection>
        </>
      ) : (
        <div className="rounded-4xl bg-card p-4">
          <Empty
            icon={Server}
            action={<Button onClick={() => connect(true)}>Connect</Button>}
          >
            Connect to your home server to keep this phone and your PC in step.
            Until then, everything stays on this phone.
          </Empty>
        </div>
      )}
      {conflicts.map((r) => (
        <Conflict
          key={r.seq}
          row={r}
          done={async () => {
            await phone.refetch();
          }}
        />
      ))}
      {refused.length > 0 && (
        <SettingsSection
          title="Couldn’t sync"
          note="The server refused these changes, so they exist only on this phone."
        >
          {refused.map((r) => (
            <Refused key={r.seq} row={r} discard={() => setDiscarding(r.seq)} />
          ))}
        </SettingsSection>
      )}
      {meta.savedCopy && (
        <SavedCopyRow
          copy={JSON.parse(meta.savedCopy)}
          done={() => sync.mutate()}
        />
      )}
      {connecting && (
        <EditFieldSheet
          title="Connect to home server"
          fields={serverFields}
          values={meta}
          save={save}
          action="Connect"
          close={() => connect(false)}
        />
      )}
      <Confirm
        open={discarding != null}
        onOpenChange={(v) => !v && setDiscarding(null)}
        title="Discard this change?"
        description="It never reached your server and can’t be recovered."
        action="Discard"
        destructive
        pending={discard.isPending}
        error={discard.error}
        onConfirm={() => discarding != null && discard.mutate(discarding)}
      />
    </div>
  );
}
