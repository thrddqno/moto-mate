import { lazy, Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlarmClock, HardDrive, Moon, Rocket, Ruler, Tag } from "lucide-react";
import { isApp, request } from "./api";
import { reminderFields, type FieldValues } from "./fields";
import {
  SettingsFields,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
} from "./settings";
import type { UserProfile } from "./types";
const phoneOnly = (name: "HomeServerRow" | "ReminderToggle") =>
  isApp
    ? lazy(() =>
        import("./local/PhoneSettings").then((x) => ({ default: x[name] })),
      )
    : null;
const HomeServerRow = phoneOnly("HomeServerRow"),
  ReminderToggle = phoneOnly("ReminderToggle");
export function Preferences({
  profile,
  theme,
  onTheme,
}: {
  profile: UserProfile;
  theme: string;
  onTheme: () => void;
}) {
  const qc = useQueryClient();
  const values: FieldValues = {
    reminderThresholdDays: profile.reminderThresholdDays,
    reminderThresholdPercent: profile.reminderThresholdPercent,
  };
  return (
    <div className="grid grid-cols-1 items-start gap-x-6 *:first:mt-0 lg:grid-cols-2 lg:*:nth-2:mt-0">
      {HomeServerRow && (
        <SettingsSection title="Sync">
          <Suspense>
            <HomeServerRow />
          </Suspense>
        </SettingsSection>
      )}
      <SettingsSection
        title="Reminders"
        note="Due-soon labels on the Dashboard and bike pages use their own limits."
      >
        {ReminderToggle && (
          <Suspense>
            <ReminderToggle />
          </Suspense>
        )}
        <SettingsRow
          icon={AlarmClock}
          label="Reminder time"
          value={profile.reminderDigestTime?.slice(0, 5) || "Not recorded"}
        />
        <SettingsFields
          fields={reminderFields}
          values={values}
          save={async (changed) => {
            await request("/users/me/notification-settings", "PUT", {
              ...values,
              ...changed,
            });
            await qc.invalidateQueries({ queryKey: ["profile"] });
          }}
        />
      </SettingsSection>
      <SettingsSection title="Preferences">
        <SettingsToggleRow
          icon={Moon}
          label="Dark mode"
          checked={theme === "dark"}
          onChange={onTheme}
        />
        <SettingsRow icon={Ruler} label="Units" value="Kilometres (km)" />
      </SettingsSection>
      {isApp && (
        <>
          <SettingsSection title="Privacy">
            <SettingsRow
              icon={HardDrive}
              label="Your records"
              detail="Kept on this phone, and sent only to your home server if you connect one."
            />
          </SettingsSection>
          <SettingsSection title="About">
            <SettingsRow
              icon={Tag}
              label="Version"
              value={import.meta.env.VITE_APP_VERSION || "Development build"}
            />
            <SettingsRow
              icon={Rocket}
              label="What’s new"
              to="https://github.com/thrddqno/moto-mate/releases"
            />
          </SettingsSection>
        </>
      )}
    </div>
  );
}
