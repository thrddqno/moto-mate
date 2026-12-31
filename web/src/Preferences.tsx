import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlarmClock,
  Bike,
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
import { settingsPages } from "./settings-pages";
import { useApp } from "./app-context";
import { BikeList, BikeSettings } from "./Bikes";
import { PageHeader, PageLoading } from "./page";
import { useProfile } from "./queries";
import { Empty, ErrorState, Rows } from "./ui";
import { usePhone } from "./use-phone";
import type { UserProfile } from "./types";

type Props = {
  /** The part of the address after /settings. */
  page?: string;
  sub?: string;
  theme: string;
  onTheme: () => void;
};
const phoneOnly = (name: "HomeServer" | "SyncStatus" | "ReminderToggle") =>
  isApp
    ? lazy(() =>
        import("./local/PhoneSettings").then((x) => ({ default: x[name] })),
      )
    : null;
const HomeServer = phoneOnly("HomeServer"),
  SyncStatus = phoneOnly("SyncStatus"),
  ReminderToggle = phoneOnly("ReminderToggle");

function Reminders({ profile }: { profile: UserProfile }) {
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
      {isApp ? (
        <SettingsRow
          icon={AlarmClock}
          label="Reminder time"
          value={profile.reminderDigestTime?.slice(0, 5) || "Not recorded"}
        />
      ) : (
        <SettingsRow
          icon={AlarmClock}
          label="Daily reminder"
          detail="Reminders are sent by the phone app."
        />
      )}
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

function LastBackup({ profile }: { profile: UserProfile }) {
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

function Data({ profile }: { profile: UserProfile }) {
  return (
    <>
      <LastBackup profile={profile} />
      <SettingsRow
        icon={HardDrive}
        label="Your records"
        detail={
          isApp
            ? "Kept on this phone, and sent only to your home server if you connect one."
            : "Kept in the database of your own Moto Mate server."
        }
      />
      {!isApp && (
        <SettingsRow
          icon={LockOpen}
          label="No sign-in"
          detail="Anyone who can open this page can see and change your records."
        />
      )}
    </>
  );
}

const version = import.meta.env.VITE_APP_VERSION as string | undefined;
function About() {
  return (
    <>
      {isApp && (
        <SettingsRow
          icon={Tag}
          label="Version"
          value={version || "Development build"}
        />
      )}
      <SettingsRow
        icon={Rocket}
        label="What’s new"
        detail={isApp ? undefined : "Release notes and the Android app."}
        to="https://github.com/thrddqno/moto-mate/releases"
      />
    </>
  );
}

function Content({
  id,
  title,
  note,
  sub,
  theme,
  onTheme,
}: Omit<Props, "page"> & (typeof settingsPages)[number]) {
  const { bikes } = useApp(),
    profile = useProfile();
  if (id === "bikes") {
    const bike = bikes.find((b) => b.id === sub);
    if (bike) return <BikeSettings key={bike.id} bike={bike} />;
    if (sub && sub !== "new")
      return <Empty icon={Bike}>That bike was removed.</Empty>;
    return <BikeList adding={sub === "new"} />;
  }
  if (id === "sync")
    return (
      HomeServer && (
        <Suspense fallback={<PageLoading />}>
          <HomeServer />
        </Suspense>
      )
    );
  const needsProfile = id === "reminders" || id === "data";
  if (needsProfile && !profile.data)
    return profile.error ? (
      <ErrorState
        error={new Error("Couldn’t load your settings.")}
        retry={() => profile.refetch()}
      />
    ) : (
      <PageLoading />
    );
  return (
    <SettingsSection page title={title} note={note}>
      {id === "reminders" ? (
        <Reminders profile={profile.data!} />
      ) : id === "data" ? (
        <Data profile={profile.data!} />
      ) : id === "about" ? (
        <About />
      ) : (
        <>
          <SettingsToggleRow
            icon={Moon}
            label="Dark mode"
            checked={theme === "dark"}
            onChange={onTheme}
          />
          <SettingsRow
            icon={Ruler}
            label="Units"
            detail="Distances are in km and costs in pesos."
          />
        </>
      )}
    </SettingsSection>
  );
}

/** A list of pages: beside the chosen one on desktop, and by itself first on phones. */
export function Preferences({ page, ...props }: Props) {
  const phone = usePhone(),
    { bikes } = useApp(),
    current = settingsPages.find((p) => p.id === page);
  if (phone && !current)
    return (
      <>
        <PageHeader title="Settings" />
        <Rows>
          {settingsPages.map(({ id, title, icon }) => (
            <SettingsRow
              key={id}
              icon={icon}
              label={title}
              to={"/settings/" + id}
              value={
                id === "bikes" ? (
                  bikes.length + (bikes.length === 1 ? " bike" : " bikes")
                ) : id === "appearance" ? (
                  props.theme === "dark" ? (
                    "Dark"
                  ) : (
                    "Light"
                  )
                ) : id === "about" ? (
                  version
                ) : id === "sync" && SyncStatus ? (
                  <Suspense>
                    <SyncStatus />
                  </Suspense>
                ) : undefined
              }
            />
          ))}
        </Rows>
      </>
    );
  const shown = current ?? settingsPages[0];
  if (phone)
    return (
      <>
        <PageHeader title={shown.title} up />
        <div className="*:first:mt-0">
          <Content {...shown} {...props} />
        </div>
      </>
    );
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[200px_minmax(0,42rem)] lg:gap-8">
        <nav
          aria-label="Settings"
          className="flex flex-wrap gap-1 max-lg:border-b max-lg:pb-3 lg:sticky lg:top-24 lg:flex-col"
        >
          {settingsPages.map(({ id, title, icon: Icon }) => (
            <Link
              key={id}
              to={"/settings/" + id}
              aria-current={id === shown.id ? "page" : undefined}
              className="flex min-h-10 items-center gap-2.5 rounded-md px-3 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground"
            >
              <Icon className="size-4" />
              {title}
            </Link>
          ))}
        </nav>
        <div className="min-w-0">
          <Content {...shown} {...props} />
        </div>
      </div>
    </>
  );
}
