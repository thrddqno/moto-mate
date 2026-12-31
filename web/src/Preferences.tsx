import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlarmClock,
  DatabaseBackup,
  HardDrive,
  LockOpen,
  Moon,
  Rocket,
  Ruler,
  Tag,
} from "lucide-react";
import { isApp, request } from "./api";
import { date } from "./format";
import { reminderFields, type FieldValues } from "./fields";
import {
  SettingsFields,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
} from "./settings";
import { settingsPages, type SettingsPageId } from "./settings-pages";
import { usePhone } from "./use-phone";
import type { UserProfile } from "./types";

type Props = { profile: UserProfile; theme: string; onTheme: () => void };
const phoneOnly = (name: "HomeServerRow" | "ReminderToggle") =>
  isApp
    ? lazy(() =>
        import("./local/PhoneSettings").then((x) => ({ default: x[name] })),
      )
    : null;
const HomeServerRow = phoneOnly("HomeServerRow"),
  ReminderToggle = phoneOnly("ReminderToggle");

function Reminders({ profile }: Props) {
  const qc = useQueryClient();
  const values: FieldValues = {
    reminderThresholdDays: profile.reminderThresholdDays,
    reminderThresholdPercent: profile.reminderThresholdPercent,
  };
  return (
    <>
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
    </>
  );
}

function LastBackup({ profile }: Pick<Props, "profile">) {
  const at = profile.lastBackupAt,
    [now] = useState(Date.now),
    late = !at || now - Date.parse(at) > 48 * 60 * 60 * 1000;
  return (
    <SettingsRow
      icon={DatabaseBackup}
      label="Last server backup"
      value={at ? date(at) : isApp ? "None known" : "None yet"}
      detail={
        late && at
          ? "More than 2 days old. Check that the backup service is running."
          : isApp && at
            ? "As of the last sync."
            : undefined
      }
      alert={late && !isApp}
    />
  );
}

/** The rows of every category in settings-pages.ts. */
const rows: Record<SettingsPageId, (p: Props) => React.ReactNode> = {
  sync: () =>
    HomeServerRow && (
      <Suspense>
        <HomeServerRow />
      </Suspense>
    ),
  reminders: (p) => <Reminders {...p} />,
  preferences: ({ theme, onTheme }) => (
    <>
      <SettingsToggleRow
        icon={Moon}
        label="Dark mode"
        checked={theme === "dark"}
        onChange={onTheme}
      />
      <SettingsRow icon={Ruler} label="Units" value="Kilometres (km)" />
    </>
  ),
  privacy: ({ profile }) =>
    isApp ? (
      <>
        <SettingsRow
          icon={HardDrive}
          label="Your records"
          detail="Kept on this phone, and sent only to your home server if you connect one."
        />
        <LastBackup profile={profile} />
      </>
    ) : (
      <>
        <LastBackup profile={profile} />
        <SettingsRow
          icon={HardDrive}
          label="Your records"
          detail="Kept in the database of your own Moto Mate server."
        />
        <SettingsRow
          icon={LockOpen}
          label="No sign-in"
          detail="Anyone who can open this page can see and change your records."
        />
      </>
    ),
  about: () => (
    <>
      {isApp && (
        <SettingsRow
          icon={Tag}
          label="Version"
          value={import.meta.env.VITE_APP_VERSION || "Development build"}
        />
      )}
      <SettingsRow
        icon={Rocket}
        label="What’s new"
        detail={isApp ? undefined : "Release notes and the Android app."}
        to="https://github.com/thrddqno/moto-mate/releases"
      />
    </>
  ),
};

/** One category at a time beside a list of them, or everything on one page on phones. */
export function Preferences({ page, ...props }: Props & { page?: string }) {
  const phone = usePhone(),
    current = settingsPages.find((p) => p.id === page) || settingsPages[0];
  const section = ({ id, title, note }: (typeof settingsPages)[number]) => (
    <SettingsSection key={id} title={title} note={note}>
      {rows[id](props)}
    </SettingsSection>
  );
  if (phone)
    return <div className="*:first:mt-0">{settingsPages.map(section)}</div>;
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[200px_minmax(0,42rem)] lg:gap-8">
      <nav
        aria-label="Settings"
        className="flex gap-1 max-lg:border-b max-lg:pb-3 lg:sticky lg:top-24 lg:flex-col"
      >
        {settingsPages.map(({ id, title, icon: Icon }) => (
          <Link
            key={id}
            to={"/settings/" + id}
            aria-current={id === current.id ? "page" : undefined}
            className="flex min-h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-primary lg:min-h-10"
          >
            <Icon className="size-4" />
            {title}
          </Link>
        ))}
      </nav>
      {section(current)}
    </div>
  );
}
