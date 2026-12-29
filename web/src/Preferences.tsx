import { lazy, Suspense } from "react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { isApp, request } from "./api";
import { Panel } from "./visuals";
import { Label } from "./components/ui/label";
import { Input } from "./components/ui/input";
import { Button } from "./components/ui/button";
import { ErrorState } from "./ui";
import type { UserProfile } from "./types";
const PhoneSettings = isApp
  ? lazy(() => import("./local/PhoneSettings"))
  : null;
export function Preferences({ profile }: { profile: UserProfile }) {
  const qc = useQueryClient(),
    m = useMutation({
      mutationFn: (body: unknown) =>
        request("/users/me/notification-settings", "PUT", body),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["profile"] });
        toast.success("Preferences saved");
      },
    });
  return (
    <div className="mb-4 grid items-start gap-4 lg:grid-cols-2">
      {PhoneSettings && (
        <Suspense>
          <PhoneSettings />
        </Suspense>
      )}
      <Panel title="Display preferences">
        <div className="grid gap-4 max-md:gap-2">
          {[
            ["Units", "Kilometres (km)"],
            [
              "Digest time (read-only)",
              profile.reminderDigestTime?.slice(0, 5) || "Not recorded",
            ],
          ].map(([label, value]) => (
            <Label
              key={label}
              className="grid gap-2 max-md:grid-cols-[1fr_auto] max-md:items-center"
            >
              {label}
              <Input
                readOnly
                value={value}
                className="max-md:field-sizing-content max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:dark:bg-transparent max-md:text-right max-md:text-muted-foreground"
              />
            </Label>
          ))}
        </div>
      </Panel>
      <Panel title="Reminder thresholds">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            m.mutate({
              reminderThresholdDays: Number(f.get("days")),
              reminderThresholdPercent: Number(f.get("percent")),
            });
          }}
        >
          <Label className="grid gap-2">
            Days before due
            <Input
              name="days"
              type="number"
              min="1"
              max="30"
              defaultValue={profile.reminderThresholdDays}
              required
            />
          </Label>
          <p>Include date-based tasks within this many days of their target.</p>
          <Label className="grid gap-2">
            Mileage interval remaining (%)
            <Input
              name="percent"
              type="number"
              min="1"
              max="50"
              defaultValue={profile.reminderThresholdPercent}
              required
            />
          </Label>
          <p>
            Include mileage tasks when this percentage of their interval
            remains.
          </p>
          <p>
            These settings affect reminders. Due-soon indicators on Dashboard
            and bike details currently follow different rules.
          </p>
          {m.error && (
            <ErrorState
              error={m.error}
              retry={() => m.variables && m.mutate(m.variables)}
            />
          )}
          <footer>
            <Button disabled={m.isPending}>Save preferences</Button>
          </footer>
        </form>
      </Panel>
    </div>
  );
}
