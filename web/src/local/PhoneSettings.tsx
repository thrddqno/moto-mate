import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BellRing,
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
import type { Field, FieldValues } from "../fields";
import {
  EditFieldSheet,
  SettingsFields,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
} from "../settings";
import { Confirm, Empty, ErrorState, Loading } from "../ui";
import { phoneStore, syncNow } from "./app";
import { remindersOn, setReminders } from "./reminders";
import type { Op } from "./store";
import { serverUrl } from "./sync";

const labels: Record<Op["type"], string> = {
  CREATE_BIKE: "New bike",
  UPDATE_BIKE: "Bike details",
  UPDATE_MILEAGE: "Mileage update",
  DELETE_BIKE: "Bike removal",
  CREATE_SCHEDULE: "New schedule",
  UPDATE_SCHEDULE: "Schedule change",
  DELETE_SCHEDULE: "Schedule removal",
  CREATE_LOG: "Service log",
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
        refused = outbox.filter((r) => r.error);
      return {
        meta: await store.meta(),
        refused,
        waiting: outbox.length - refused.length,
        reminders: await remindersOn(store),
      };
    },
  });

export function HomeServerRow() {
  const { data, error } = usePhoneStatus();
  return (
    <SettingsRow
      icon={Server}
      label="Home server"
      detail={
        error?.message ||
        (data?.meta.lastSync && "Synced " + time(data.meta.lastSync))
      }
      value={
        !data
          ? undefined
          : data.refused.length
            ? data.refused.length + " couldn’t sync"
            : !data.meta.url
              ? "Not connected"
              : data.waiting
                ? data.waiting + " waiting"
                : undefined
      }
      alert={!!data?.refused.length}
      to="/settings/server"
    />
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
  const { meta, refused, waiting } = phone.data;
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
          {sync.error && (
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
      {refused.length > 0 && (
        <SettingsSection
          title="Couldn’t sync"
          note="The server refused these changes, so they exist only on this phone."
        >
          {refused.map((r) => (
            <SettingsRow
              key={r.seq}
              icon={TriangleAlert}
              label={labels[r.op.type]}
              detail={time(r.op.occurredAt) + ": " + r.error}
            >
              <Button
                variant="secondary"
                className="-mr-1"
                onClick={() => setDiscarding(r.seq)}
              >
                Discard
              </Button>
            </SettingsRow>
          ))}
        </SettingsSection>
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
