import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { ErrorState } from "../ui";
import { Panel } from "../visuals";
import { phoneStore, syncNow } from "./app";
import { remindersAllowed, scheduleReminders } from "./reminders";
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
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));

export default function PhoneSettings() {
  const phone = useQuery({
    queryKey: ["phone"],
    queryFn: async () => {
      const store = await phoneStore();
      return {
        meta: await store.meta(),
        outbox: await store.outbox(),
        reminders: await remindersAllowed(),
      };
    },
  });
  const sync = useMutation({
    mutationFn: syncNow,
    onSuccess: () => toast.success("Synced"),
  });
  const connect = useMutation({
    mutationFn: async (f: FormData) => {
      const store = await phoneStore();
      await store.setMeta({
        url: serverUrl(String(f.get("url"))),
        token: String(f.get("token")).trim(),
      });
    },
    onSuccess: async () => {
      await phone.refetch();
      sync.mutate();
    },
  });
  const allow = useMutation({
    mutationFn: async () => {
      if (!(await remindersAllowed(true)))
        throw new Error(
          "Notifications are blocked. Allow them for Moto Mate in Android settings.",
        );
      await scheduleReminders(await phoneStore());
    },
    onSuccess: () => {
      void phone.refetch();
      toast.success("Reminders are on");
    },
  });
  const discard = useMutation({
    mutationFn: async (seq: number) => (await phoneStore()).discard(seq),
    onSuccess: () => phone.refetch(),
  });
  if (phone.error)
    return <ErrorState error={phone.error} retry={() => phone.refetch()} />;
  if (!phone.data) return null;
  const { meta, outbox, reminders } = phone.data,
    refused = outbox.filter((r) => r.error),
    waiting = outbox.length - refused.length,
    error = connect.error || sync.error;
  return (
    <>
      <Panel title="Home server">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            connect.mutate(new FormData(e.currentTarget));
          }}
        >
          <Label className="grid gap-2">
            Server address
            <Input
              name="url"
              defaultValue={meta.url}
              placeholder="192.168.1.5"
              autoCapitalize="none"
              autoCorrect="off"
              inputMode="url"
              required
            />
          </Label>
          <Label className="grid gap-2">
            Sync token
            <Input
              name="token"
              type="password"
              defaultValue={meta.token}
              autoComplete="off"
              required
            />
          </Label>
          <p>
            {meta.lastSync
              ? "Last synced " + time(meta.lastSync)
              : "Never synced"}
            {waiting ? `. ${waiting} waiting to send.` : "."}
          </p>
          {error && <p role="alert">{error.message}</p>}
          <footer>
            {meta.url && (
              <Button
                type="button"
                variant="outline"
                disabled={sync.isPending}
                onClick={() => sync.mutate()}
              >
                {sync.isPending ? "Syncing…" : "Sync now"}
              </Button>
            )}
            <Button disabled={connect.isPending}>Save server</Button>
          </footer>
        </form>
        {refused.length > 0 && (
          <div className="mt-4 grid gap-2 border-t pt-4">
            <h3>Couldn’t sync</h3>
            {refused.map((r) => (
              <div
                key={r.seq}
                className="flex items-center justify-between gap-3"
              >
                <p className="text-sm">
                  {labels[r.op.type]}, {time(r.op.occurredAt)}: {r.error}
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={discard.isPending}
                  onClick={() => discard.mutate(r.seq)}
                >
                  Discard
                </Button>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <Panel title="Phone reminders">
        <div className="grid gap-4">
          <p>
            {reminders
              ? "On. You get one summary a day while something needs attention."
              : "Off. Turn on a daily summary of maintenance that needs attention."}
          </p>
          {allow.error && <p role="alert">{allow.error.message}</p>}
          {!reminders && (
            <Button disabled={allow.isPending} onClick={() => allow.mutate()}>
              Turn on reminders
            </Button>
          )}
        </div>
      </Panel>
    </>
  );
}
