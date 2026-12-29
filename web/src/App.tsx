import { Sidebar } from "./Sidebar";
import { GarageCard } from "./GarageCard";
import { Preferences } from "./Preferences";
import {
  lazy,
  Suspense,
  useState,
  useEffect,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  useQuery,
  useQueryClient,
  useMutation,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  RefreshCw,
  Gauge,
  Wrench,
  Search,
  MoreHorizontal,
  ArrowLeft,
  Bike,
  Pause,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import { isApp, request, all } from "./api";
import {
  Overlay,
  Status,
  Empty,
  Loading,
  ErrorState,
  FormSelect,
  Confirm,
} from "./ui";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Switch } from "./components/ui/switch";
import {
  bikeFields,
  bikeValues,
  intervalFields,
  logFields,
  newBikeOdometer,
  readFields,
  type FieldValues,
} from "./fields";
import { FieldInput } from "./settings";
import { Tabs, TabsList, TabsTrigger } from "./components/ui/tabs";

import { TooltipProvider } from "./components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "./components/ui/dropdown-menu";
import {
  Panel,
  Headline,
  Runway,
  RunwayRow,
  StatusSplit,
  OdometerChart,
  MonthChart,
  Recent,
  HistoryTable,
  BikeOdometer,
} from "./visuals";
import { remainder } from "./display";
import { usePhone } from "./use-phone";
import {
  LogFab,
  PhoneBike,
  PhoneDashboard,
  PhoneGarage,
  PhoneHeader,
  PhoneHistory,
  PhoneLoading,
} from "./phone";

import { number, date, today } from "./format";
import type {
  Motorcycle,
  MotorcycleDetail,
  Schedule,
  ServiceLog,
  DashboardResponse,
  DashboardItem,
  MaintenanceTemplate,
  UserProfile,
  CursorPageResponse,
} from "./types";
type Editor = {
  kind: "bike" | "schedule" | "log" | "mileage";
  bike?: string;
  schedule?: Schedule;
  item?: DashboardItem;
  /** From the home screen widget: ask for the bike unless it is known. */
  choose?: boolean;
  /** From the widget too: first ask whether to log a service or mileage. */
  pick?: boolean;
};
const HomeServer = isApp
  ? lazy(() =>
      import("./local/PhoneSettings").then((x) => ({ default: x.HomeServer })),
    )
  : null;
const phonePage = "max-md:px-4 max-md:pt-[calc(16px+var(--safe-top))]";
export default function App() {
  const qc = useQueryClient(),
    location = useLocation(),
    navigate = useNavigate(),
    phone = usePhone();
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "dark"),
    [collapsed, collapse] = useState(false),
    [editor, setEditor] = useState<Editor | null>(null);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
    if (isApp) void import("./local/app").then((x) => x.matchSystemBars(theme));
  }, [theme]);
  useEffect(() => {
    if (
      ["/", "/sign-in", "/sign-up", "/welcome", "/profile-setup"].includes(
        location.pathname,
      )
    )
      navigate("/dashboard", { replace: true });
  }, [location.pathname, navigate]);
  useEffect(() => {
    if (!isApp) return;
    const listening = import("./local/widget").then((x) =>
      x.onWidgetTap(({ bike }) =>
        setEditor({ kind: "log", bike, choose: true, pick: true }),
      ),
    );
    return () => void listening.then((x) => x?.remove());
  }, []);
  useEffect(() => {
    if (!isApp) return;
    void import("./local/back").then((x) =>
      x.handleBack((path) => navigate(path, { replace: true })),
    );
  }, [navigate]);
  const session = useQuery({
      queryKey: ["session"],
      queryFn: () => request<{ email: string }>("/auth/session"),
      retry: false,
    }),
    authed = !!session.data;
  const bikes = useQuery({
    queryKey: ["bikes"],
    queryFn: () => all<Motorcycle>("/motorcycles"),
    enabled: authed,
  });
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => request<DashboardResponse>("/dashboard"),
    enabled: authed,
  });
  const parts = location.pathname.split("/"),
    bikeId = parts[1] === "bikes" && parts[2] !== "new" ? parts[2] : undefined;
  const detail = useQuery({
    queryKey: ["detail", bikeId],
    queryFn: () =>
      request<MotorcycleDetail>("/motorcycles/" + bikeId + "/detail"),
    enabled: authed && !!bikeId,
  });
  const [filter, setFilter] = useState(""),
    [task, setTask] = useState(""),
    [status, setStatus] = useState("all"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const history = useInfiniteQuery({
    queryKey: ["history", filter, task],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      request<CursorPageResponse<ServiceLog>>(
        "/service-logs?size=20" +
          (filter ? "&motorcycleId=" + encodeURIComponent(filter) : "") +
          (task ? "&templateName=" + encodeURIComponent(task) : "") +
          (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : ""),
      ),
    getNextPageParam: (p) => (p.hasMore ? p.nextCursor : undefined),
    enabled: authed,
  });
  const journal = useQuery({
    queryKey: ["journal"],
    queryFn: () => all<ServiceLog>("/service-logs"),
    enabled: authed,
  });
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: () => request<UserProfile>("/users/me"),
    enabled: authed,
  });
  const items = dashboard.data
    ? [
        ...dashboard.data.overdue,
        ...dashboard.data.dueSoon,
        ...dashboard.data.upcoming,
      ]
    : [];
  const bs = bikes.data || [],
    logs = journal.data || [],
    activeBike = bs.find((b) => b.id === (bikeId || filter)) || bs[0];
  const open = (e: Editor) => setEditor(e);
  const routeEditor: Editor | null =
    parts[1] === "bikes" && parts[2] === "new"
      ? { kind: "bike" }
      : parts[3] === "edit"
        ? { kind: "bike", bike: bikeId }
        : parts[4] === "new" || parts[5] === "edit"
          ? {
              kind: "schedule",
              bike: bikeId,
              schedule: detail.data?.schedules.find((s) => s.id === parts[4]),
            }
          : null;
  const close = () => {
    setEditor(null);
    if (routeEditor) navigate(bikeId ? "/bikes/" + bikeId : "/bikes");
  };
  const pause = useMutation({
    mutationFn: (s: Schedule) =>
      request("/motorcycles/" + s.motorcycleId + "/schedules/" + s.id, "PUT", {
        isActive: !s.isActive,
      }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Schedule updated");
    },
    onError: (e) => toast.error(e.message),
  });
  const saveBike = async (b: Motorcycle, changed: FieldValues) => {
    await request("/motorcycles/" + b.id, "PUT", {
      ...bikeValues(b),
      ...changed,
    });
    await qc.invalidateQueries();
  };
  if (session.isPending)
    return phone ? (
      <main className={phonePage}>
        <PhoneHeader title="Moto Mate" />
        <PhoneLoading card="h-72" />
      </main>
    ) : (
      <Loading />
    );
  if (!authed)
    return (
      <main className={"mx-auto max-w-lg p-6 " + phonePage}>
        <h1 className="mb-4 flex items-center gap-2">
          <Wrench />
          Moto Mate
        </h1>
        <p className="mb-4">
          {isApp
            ? "Your records could not be opened."
            : "Check that the local backend is running and its owner is configured."}
        </p>
        <ErrorState
          error={
            new Error(
              session.error?.message ||
                "The local owner is unavailable. Check SINGLE_OWNER_ENABLED and SINGLE_OWNER_USER_ID on the backend.",
            )
          }
          retry={() => session.refetch()}
        />
      </main>
    );
  const bike = bs.find((b) => b.id === bikeId),
    page = parts[1] || "dashboard",
    serverPage = isApp && parts[2] === "server",
    toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const header = (title: string, action?: ReactNode) => (
    <header className="mb-4 flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-3">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h1>{title}</h1>
        <span className="text-sm text-muted-foreground max-md:hidden">
          {date(today())}
        </span>
      </div>
      {action}
    </header>
  );
  const add = (
    <Button onClick={() => open({ kind: "bike" })}>
      <Plus />
      Add bike
    </Button>
  );
  const quick = (
    <div className="flex gap-2">
      <Button
        variant="outline"
        aria-label="Update mileage"
        onClick={() =>
          open({ kind: "mileage", bike: bikeId || filter || undefined })
        }
      >
        <Gauge className="md:hidden" />
        <span className="md:hidden text-xs">
          {!filter && bs.length > 1
            ? "Choose bike"
            : activeBike
              ? number(activeBike.currentMileage) + " km"
              : "Mileage"}
        </span>
        <span className="max-md:hidden">Update mileage</span>
      </Button>
      <Button
        onClick={() =>
          open({ kind: "log", bike: bikeId || filter || undefined })
        }
      >
        <Plus />
        <span className="max-md:hidden">Log service</span>
        <span className="md:hidden">Log</span>
      </Button>
    </div>
  );
  const bikeMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Bike actions"
          className="max-md:border-0 max-md:bg-raised"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => open({ kind: "bike", bike: bikeId })}>
          <Pencil className="md:hidden" />
          Edit bike
        </DropdownMenuItem>
        <div>
          <DeleteRecord
            menu
            path={"/motorcycles/" + bikeId}
            close={() => navigate("/bikes")}
          />
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const scheduleMenu = (s: Schedule) => (
    <ScheduleMenu
      schedule={s}
      pending={pause.isPending}
      onPause={() => pause.mutate(s)}
      onEdit={() => open({ kind: "schedule", bike: bikeId, schedule: s })}
    />
  );
  /** The phone's Log button asks what to log, like the home screen widget. */
  const logFab = bs.length > 0 && (
    <LogFab
      onClick={() =>
        open({
          kind: "log",
          bike: bikeId || filter || undefined,
          choose: true,
          pick: true,
        })
      }
    />
  );
  const found = history.data?.pages
    .flatMap((p) => p.content)
    .filter(
      (l) =>
        (!from || l.dateOfService >= from) && (!to || l.dateOfService <= to),
    );
  const loadMore = history.hasNextPage && (
    <Button
      variant="outline"
      disabled={history.isFetchingNextPage}
      onClick={() => history.fetchNextPage()}
    >
      Load more
    </Button>
  );
  const filtered = items.filter(
    (i) =>
      (!filter || i.motorcycleId === filter) &&
      (status === "all" || i.status === status),
  );
  const selectBike = (
    <FormSelect
      aria-label="Filter bike"
      value={filter}
      onChange={(e) => setFilter(e.target.value)}
    >
      <option value="">All bikes</option>
      {bs.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </FormSelect>
  );
  const stats = [
    {
      label: "Overdue",
      count: dashboard.data?.overdue.length,
      status: "OVERDUE",
      context: worst(dashboard.data?.overdue || []),
    },
    {
      label: "Due soon",
      count: dashboard.data?.dueSoon.length,
      status: "DUE_SOON",
      context: worst(dashboard.data?.dueSoon || []),
    },
    {
      label: "Active schedules",
      count: dashboard.data?.totalActiveSchedules,
      status: "all",
      context:
        number(dashboard.data?.totalBikes) +
        (dashboard.data?.totalBikes === 1
          ? " bike in the garage"
          : " bikes in the garage"),
    },
    {
      label: "Services this year",
      count: journal.data
        ? logs.filter((l) => l.dateOfService.startsWith(today().slice(0, 4)))
            .length
        : undefined,
      status: "history",
      context: "Recorded in " + today().slice(0, 4),
    },
  ];
  return (
    <TooltipProvider>
      <div
        className={
          "min-h-dvh w-full md:grid " +
          (collapsed
            ? "md:grid-cols-[76px_minmax(0,1fr)]"
            : "md:grid-cols-[210px_minmax(0,1fr)]")
        }
      >
        <Sidebar
          collapsed={collapsed}
          onCollapse={() => collapse(!collapsed)}
          theme={theme}
          onTheme={toggleTheme}
          bikes={bs}
          open={open}
        />
        {/* Keeps scrolled content from showing behind the status bar. */}
        <div className="fixed inset-x-0 top-0 z-10 h-[var(--safe-top)] bg-background md:hidden" />
        <main className={
            "min-w-0 px-6 pt-2 md:pb-6 lg:px-7 " +
            phonePage +
            // Clears the tab bar, and the Log button where there is one.
            (page === "settings" || (page === "bikes" && !bikeId)
              ? " max-md:pb-[calc(112px+var(--safe-bottom))]"
              : " max-md:pb-[calc(184px+var(--safe-bottom))]")
          }>
          {phone && page === "dashboard" ? (
            <>
              {dashboard.isPending || bikes.isPending ? (
                <>
                  <PhoneHeader title="Moto Mate" />
                  <PhoneLoading card="h-72" />
                </>
              ) : dashboard.error || bikes.error ? (
                <>
                  <PhoneHeader title="Moto Mate" />
                  <ErrorState
                    error={(dashboard.error || bikes.error)!}
                    retry={() => {
                      dashboard.refetch();
                      bikes.refetch();
                    }}
                  />
                </>
              ) : (
                <PhoneDashboard
                  bikes={bs}
                  items={items}
                  logs={logs}
                  filter={filter}
                  onFilter={setFilter}
                  onLog={(i) =>
                    open({ kind: "log", bike: i.motorcycleId, item: i })
                  }
                  onMileage={(bike) =>
                    open({ kind: "mileage", bike, choose: true })
                  }
                  onAddSchedule={() =>
                    open({ kind: "schedule", bike: activeBike?.id })
                  }
                  addBike={add}
                />
              )}
              {logFab}
            </>
          ) : phone && page === "bikes" && !bikeId ? (
            <>
              <PhoneHeader title="Garage">{bs.length > 0 && add}</PhoneHeader>
              {bikes.isPending ? (
                <PhoneLoading card="h-64" />
              ) : bikes.error ? (
                <ErrorState error={bikes.error} retry={() => bikes.refetch()} />
              ) : bs.length ? (
                <PhoneGarage
                  bikes={bs}
                  items={items}
                  logs={logs}
                  onMileage={(bike) => open({ kind: "mileage", bike })}
                />
              ) : (
                <div className="rounded-4xl bg-card p-4">
                  <Empty icon={Bike} action={add}>
                    No bikes yet. Add one to start its maintenance schedule.
                  </Empty>
                </div>
              )}
            </>
          ) : phone && page === "bikes" ? (
            <>
              <PhoneHeader
                back="/bikes"
                title={bike?.name || "Bike detail"}
                detail={[
                  [bike?.year, bike?.make, bike?.model]
                    .filter(Boolean)
                    .join(" "),
                  bike?.licensePlate,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {bike && bikeMenu}
              </PhoneHeader>
              {detail.isPending ? (
                <PhoneLoading card="h-36" />
              ) : detail.error ? (
                <ErrorState
                  error={detail.error}
                  retry={() => detail.refetch()}
                />
              ) : (
                <PhoneBike
                  onEdit={(changed) => saveBike(detail.data, changed)}
                  bike={detail.data}
                  items={items}
                  logs={logs}
                  onLog={(schedule) =>
                    open({ kind: "log", bike: bikeId, schedule })
                  }
                  onMileage={() => open({ kind: "mileage", bike: bikeId })}
                  onAddSchedule={() => open({ kind: "schedule", bike: bikeId })}
                  scheduleMenu={scheduleMenu}
                />
              )}
              {bike && logFab}
            </>
          ) : phone && page === "history" ? (
            <>
              <PhoneHeader title="History" />
              <PhoneHistory
                clear={() => {
                  setFilter("");
                  setTask("");
                  setFrom("");
                  setTo("");
                }}
                bikes={bs}
                logs={logs}
                visits={
                  history.error ? (
                    <ErrorState
                      error={history.error}
                      retry={() => history.refetch()}
                    />
                  ) : (
                    found || <PhoneLoading />
                  )
                }
                filter={filter}
                onFilter={setFilter}
                task={task}
                onTask={setTask}
                from={from}
                onFrom={setFrom}
                to={to}
                onTo={setTo}
              />
              <div className="mt-4 flex justify-center">{loadMore}</div>
              {logFab}
            </>
          ) : page === "dashboard" ? (
            <>
              {header("Dashboard", quick)}
              <div className="mb-4 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
                {stats.map((s) => (
                  <button
                    key={s.label}
                    className="flex min-h-28 flex-col items-start justify-between gap-1 rounded-lg border bg-card p-3 text-left hover:bg-muted/50"
                    onClick={() =>
                      s.status === "history"
                        ? navigate("/history")
                        : setStatus(s.status)
                    }
                  >
                    <span className="block text-sm text-muted-foreground">
                      {s.label}
                    </span>
                    <div className="flex h-10 shrink-0 items-center">
                      <Headline value={s.count} />
                    </div>
                    <p className="line-clamp-2 text-xs" title={s.context}>
                      {s.context}
                    </p>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_clamp(360px,30%,440px)]">
                <div className="min-w-0 space-y-4">
                  <Panel
                    title="Maintenance runway"
                    action={
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          dashboard.refetch();
                          journal.refetch();
                        }}
                      >
                        <RefreshCw className="size-3" />
                        Refresh{" "}
                        <span className="text-xs text-muted-foreground">
                          {dashboard.dataUpdatedAt
                            ? new Date(
                                dashboard.dataUpdatedAt,
                              ).toLocaleTimeString("en-PH", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Manila",
                              })
                            : ""}
                        </span>
                      </Button>
                    }
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <Tabs value={status} onValueChange={setStatus}>
                        <TabsList className="max-sm:h-auto max-sm:flex-wrap">
                          <TabsTrigger value="all">All</TabsTrigger>
                          <TabsTrigger value="OVERDUE">Overdue</TabsTrigger>
                          <TabsTrigger value="DUE_SOON">Due soon</TabsTrigger>
                          <TabsTrigger value="UPCOMING">On track</TabsTrigger>
                        </TabsList>
                      </Tabs>
                      <div className="w-36">{selectBike}</div>
                    </div>
                    <p className="mb-2 text-xs">
                      Limiting is derived from returned interval fractions, not
                      a backend field. Ticks: dashboard reference of 1,000 km /
                      7 days.
                    </p>{" "}
                    {dashboard.isPending ? (
                      <Loading />
                    ) : dashboard.error ? (
                      <ErrorState
                        error={dashboard.error}
                        retry={() => dashboard.refetch()}
                      />
                    ) : (
                      <Runway
                        items={filtered}
                        onLog={(i) =>
                          open({ kind: "log", bike: i.motorcycleId, item: i })
                        }
                      />
                    )}{" "}
                    {!filtered.length && !dashboard.isPending && (
                      <Empty
                        action={
                          dashboard.data?.totalBikes ? (
                            <Button
                              variant="outline"
                              onClick={() =>
                                open({ kind: "schedule", bike: activeBike?.id })
                              }
                            >
                              Add schedule
                            </Button>
                          ) : (
                            add
                          )
                        }
                      >
                        {items.length
                          ? "No tasks match these filters."
                          : "No active schedules."}
                      </Empty>
                    )}
                  </Panel>
                  {journal.error ? (
                    <ErrorState
                      error={journal.error}
                      retry={() => journal.refetch()}
                    />
                  ) : (
                    <Recent logs={logs} bikes={bs} />
                  )}
                </div>
                <div className="min-w-0 space-y-4">
                  {bs
                    .filter((b) => !filter || b.id === filter)
                    .map((b) => (
                      <Panel key={b.id}>
                        <BikeOdometer bike={b} />
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2"
                          onClick={() => open({ kind: "mileage", bike: b.id })}
                        >
                          Update mileage
                        </Button>
                      </Panel>
                    ))}
                  <Panel title="Status split">
                    <StatusSplit
                      items={items.filter(
                        (i) => !filter || i.motorcycleId === filter,
                      )}
                    />
                  </Panel>
                  <Panel title="Odometer over time">
                    <OdometerChart
                      logs={logs.filter(
                        (l) => !filter || l.motorcycleId === filter,
                      )}
                      bikes={bs}
                    />
                  </Panel>
                  <Panel title="Services per month">
                    <MonthChart logs={logs} />
                  </Panel>
                  <Panel title="Spend">
                    <MonthChart logs={logs} spend />
                  </Panel>
                </div>
              </div>
            </>
          ) : page === "bikes" ? (
            !bikeId ? (
              <>
                {header("Garage", add)}
                {bikes.isPending ? (
                  <Loading />
                ) : bikes.error ? (
                  <ErrorState
                    error={bikes.error}
                    retry={() => bikes.refetch()}
                  />
                ) : (
                  <div
                    className={
                      "grid gap-4 " + (bs.length > 1 ? "xl:grid-cols-2" : "")
                    }
                  >
                    {bs.map((b) => (
                      <GarageCard
                        key={b.id}
                        bike={b}
                        items={items}
                        logs={logs}
                        onLog={() => open({ kind: "log", bike: b.id })}
                        onMileage={() => open({ kind: "mileage", bike: b.id })}
                        onEdit={() => open({ kind: "bike", bike: b.id })}
                      />
                    ))}
                    <button
                      onClick={() => open({ kind: "bike" })}
                      className="flex min-h-24 items-center justify-center gap-2 rounded-lg border border-dashed text-muted-foreground hover:bg-card"
                    >
                      <Plus />
                      Add bike
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                {header(
                  bike?.name || "Bike detail",
                  <div className="flex items-center gap-2">
                    {quick}
                    {bikeMenu}
                  </div>,
                )}
                {detail.isPending ? (
                  <Loading />
                ) : detail.error ? (
                  <ErrorState
                    error={detail.error}
                    retry={() => detail.refetch()}
                  />
                ) : (
                  detail.data && (
                    <>
                      <div className="mb-4 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
                        <Panel>
                          <p className="text-sm">Odometer · km</p>
                          <Headline value={detail.data.currentMileage} />
                        </Panel>
                        {[
                          ["Overdue", detail.data.overdueCount],
                          ["Due soon", detail.data.dueSoonCount],
                          ["On track", detail.data.upcomingCount],
                        ].map(([s, n]) => (
                          <Panel key={s}>
                            <p className="text-sm">{s}</p>
                            <Headline value={n as number} />
                          </Panel>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                        <Panel
                          title="Schedules"
                          action={
                            <Button
                              size="sm"
                              onClick={() =>
                                open({ kind: "schedule", bike: bikeId })
                              }
                            >
                              <Plus />
                              Add schedule
                            </Button>
                          }
                        >
                          {detail.data.schedules.map((s) => {
                            const i = items.find((i) => i.scheduleId === s.id);
                            return (
                              <div
                                key={s.id}
                                className="grid grid-cols-[minmax(0,1fr)_40px] items-center border-b"
                              >
                                {i && s.isActive ? (
                                  <RunwayRow
                                    item={i}
                                    onClick={() =>
                                      open({
                                        kind: "log",
                                        bike: bikeId,
                                        schedule: s,
                                      })
                                    }
                                  />
                                ) : (
                                  <div className="flex items-center justify-between py-3">
                                    <h3>{s.templateName}</h3>
                                    {s.isActive ? (
                                      <span className="text-sm text-muted-foreground">
                                        Status unavailable
                                      </span>
                                    ) : (
                                      <Status value="PAUSED" />
                                    )}
                                  </div>
                                )}
                                {scheduleMenu(s)}
                              </div>
                            );
                          })}
                          {!detail.data.schedules.length && (
                            <Empty
                              action={
                                <Button
                                  onClick={() =>
                                    open({ kind: "schedule", bike: bikeId })
                                  }
                                >
                                  Add schedule
                                </Button>
                              }
                            >
                              No schedules yet.
                            </Empty>
                          )}
                        </Panel>
                        <div className="space-y-4">
                          <Recent
                            logs={detail.data.recentServiceLogs.slice(0, 10)}
                            bikes={bs}
                          />
                          <Panel title="Odometer over time">
                            <OdometerChart
                              logs={logs.filter(
                                (l) => l.motorcycleId === bikeId,
                              )}
                              bikes={bs}
                            />
                          </Panel>
                        </div>
                      </div>
                    </>
                  )
                )}
              </>
            )
          ) : page === "history" ? (
            <>
              {header(
                "History",
                <Button
                  onClick={() =>
                    open({ kind: "log", bike: filter || undefined })
                  }
                >
                  <Plus />
                  Log service
                </Button>,
              )}
              <div className="mb-4 grid gap-4 lg:grid-cols-2">
                <Panel title="Odometer timeline">
                  <OdometerChart
                    logs={logs.filter(
                      (l) => !filter || l.motorcycleId === filter,
                    )}
                    bikes={bs}
                  />
                </Panel>
                <Panel title="Services per month">
                  <MonthChart
                    logs={logs.filter(
                      (l) => !filter || l.motorcycleId === filter,
                    )}
                  />
                </Panel>
              </div>
              <Panel>
                <div className="mb-4 flex flex-wrap items-end gap-3">
                  <div className="w-40">
                    <Label>Bike</Label>
                    {selectBike}
                  </div>
                  <div className="w-48">
                    <Label htmlFor="task-search">Task search</Label>
                    <div className="relative min-w-0 @container">
                      <Search className="absolute left-2 top-3 size-4 text-muted-foreground" />
                      <Input
                        id="task-search"
                        className="pl-8"
                        value={task}
                        onChange={(e) => setTask(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="from">From</Label>
                    <Input
                      id="from"
                      className="w-40"
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="to">To</Label>
                    <Input
                      id="to"
                      className="w-40"
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                    />
                  </div>
                </div>
                {history.isPending ? (
                  <Loading />
                ) : history.error ? (
                  <ErrorState
                    error={history.error}
                    retry={() => history.refetch()}
                  />
                ) : (
                  <HistoryTable logs={found!} bikes={bs} />
                )}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-xs">
                    Date range filters loaded records. Records cannot be edited
                    or deleted.
                  </p>
                  {loadMore}
                </div>
              </Panel>
            </>
          ) : page === "settings" ? (
            <>
              {phone ? (
                <PhoneHeader
                  title={serverPage ? "Home server" : "Settings"}
                  back={serverPage ? "/settings" : undefined}
                />
              ) : serverPage ? (
                header(
                  "Home server",
                  <Button asChild variant="outline">
                    <Link to="/settings">
                      <ArrowLeft />
                      Settings
                    </Link>
                  </Button>,
                )
              ) : (
                header("Settings")
              )}
              {serverPage ? (
                HomeServer && (
                  <Suspense fallback={<PhoneLoading />}>
                    <HomeServer />
                  </Suspense>
                )
              ) : profile.isPending ? (
                <PhoneLoading />
              ) : profile.error ? (
                <ErrorState
                  error={profile.error}
                  retry={() => profile.refetch()}
                />
              ) : (
                profile.data && (
                  <Preferences
                    profile={profile.data}
                    theme={theme}
                    onTheme={toggleTheme}
                  />
                )
              )}
            </>
          ) : (
            <>
              {phone ? (
                <PhoneHeader title="Page not found" />
              ) : (
                header("Page not found")
              )}
              <Button asChild>
                <Link to="/dashboard">Back to Dashboard</Link>
              </Button>
            </>
          )}
        </main>
        {(editor ||
          (routeEditor && (parts[5] !== "edit" || routeEditor.schedule))) && (
          <Overlay
            side={
              (editor || routeEditor)!.kind === "bike" ||
              (editor || routeEditor)!.kind === "schedule"
            }
            title={
              editor?.pick
                ? "What do you want to log?"
                : {
                    bike: "Bike details",
                    schedule: "Maintenance schedule",
                    log: "Log service",
                    mileage: "Update mileage",
                  }[(editor || routeEditor)!.kind]
            }
            close={close}
          >
            {(close) =>
              editor?.pick ? (
                <div className="grid gap-2">
                  {bs.some((b) => b.id === editor.bike) && (
                    <p>For {bs.find((b) => b.id === editor.bike)!.name}</p>
                  )}
                  <Button
                    className="h-14"
                    onClick={() => open({ ...editor, pick: false })}
                  >
                    <Wrench />
                    Log service
                  </Button>
                  <Button
                    variant="outline"
                    className="h-14"
                    onClick={() =>
                      open({ ...editor, kind: "mileage", pick: false })
                    }
                  >
                    <Gauge />
                    Update mileage
                  </Button>
                </div>
              ) : editor?.choose && !bs.some((b) => b.id === editor.bike) ? (
                bikes.error ? (
                  <ErrorState error={bikes.error} retry={() => bikes.refetch()} />
                ) : bikes.isPending ? (
                  <Loading />
                ) : (
                  <BikeChoice
                    bikes={bs}
                    choose={(bike) => open({ ...editor, bike })}
                    add={add}
                  />
                )
              ) : (
                <EditorForm
                  key={editor?.choose ? editor.kind + editor.bike : undefined}
                  editor={(editor || routeEditor)!}
                  bikes={bs}
                  close={close}
                />
              )
            }
          </Overlay>
        )}
      </div>
    </TooltipProvider>
  );
}
function BikeChoice({
  bikes,
  choose,
  add,
}: {
  bikes: Motorcycle[];
  choose: (id: string) => void;
  add: ReactNode;
}) {
  const only = bikes.length === 1 ? bikes[0].id : undefined;
  useEffect(() => {
    if (only) choose(only);
  });
  if (only) return null;
  if (!bikes.length) return <Empty action={add}>No bikes yet.</Empty>;
  return (
    <div className="grid gap-2">
      <p>Which bike?</p>
      {bikes.map((b) => (
        <Button
          key={b.id}
          variant="outline"
          className="h-14 justify-between"
          onClick={() => choose(b.id)}
        >
          <span className="truncate">{b.name}</span>
          <span className="text-muted-foreground">
            {number(b.currentMileage)} km
          </span>
        </Button>
      ))}
    </div>
  );
}
function worst(items: DashboardItem[]) {
  const dimension = (i: DashboardItem) =>
    [
      { value: i.daysRemaining, interval: i.intervalDays, unit: "days" },
      { value: i.milesRemaining, interval: i.intervalMileage, unit: "km" },
    ]
      .filter((d) => d.value != null)
      .sort(
        (a, b) =>
          a.value! / Math.max(1, a.interval || 1) -
          b.value! / Math.max(1, b.interval || 1),
      )[0];
  const i = [...items].sort((a, b) => {
    const x = dimension(a),
      y = dimension(b);
    return (
      (x ? x.value! / Math.max(1, x.interval || 1) : Infinity) -
      (y ? y.value! / Math.max(1, y.interval || 1) : Infinity)
    );
  })[0];
  const d = i && dimension(i);
  return i
    ? i.templateName +
        ", " +
        (d ? remainder(d.value!, d.unit) : "target unavailable")
    : "No tasks in this group";
}
function EditorForm({
  editor,
  bikes,
  close,
}: {
  editor: Editor;
  bikes: Motorcycle[];
  close: () => void;
}) {
  const qc = useQueryClient(),
    b = bikes.find((b) => b.id === editor.bike),
    s = editor.schedule;
  const [bikeId, setBike] = useState(editor.bike || bikes[0]?.id || ""),
    [type, setType] = useState(s?.intervalType || "MILEAGE"),
    [correction, setCorrection] = useState<{
      path: string;
      method: string;
      body: unknown;
    } | null>(null);
  const templates = useQuery({
    queryKey: ["templates"],
    queryFn: () => all<MaintenanceTemplate>("/templates"),
    enabled: editor.kind === "schedule",
  });
  const schedules = useQuery({
    queryKey: ["schedules", bikeId],
    queryFn: () => all<Schedule>("/motorcycles/" + bikeId + "/schedules"),
    enabled: editor.kind === "log" && !!bikeId,
  });
  const mutation = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string;
      method: string;
      body: unknown;
    }) => request(path, method, body),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Workshop record saved");
      close();
    },
    onError: (e) =>
      toast.error(e.message, {
        action: {
          label: "Retry",
          onClick: () =>
            mutation.variables && mutation.mutate(mutation.variables),
        },
      }),
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      str = (k: string) => String(f.get(k) || ""),
      num = (k: string) => Number(f.get(k));
    let path = "",
      method = "POST",
      body: unknown;
    if (editor.kind === "bike") {
      path = "/motorcycles" + (b ? "/" + b.id : "");
      method = b ? "PUT" : "POST";
      body = readFields(bikeForm, f);
    }
    if (editor.kind === "mileage") {
      const current = bikes.find((b) => b.id === bikeId)?.currentMileage;
      if (current != null && num("mileage") < current) {
        setCorrection({
          path: "/motorcycles/" + bikeId + "/mileage",
          method: "PATCH",
          body: { mileage: num("mileage") },
        });
        return;
      }
      path = "/motorcycles/" + bikeId + "/mileage";
      method = "PATCH";
      body = { mileage: num("mileage") };
    }
    if (editor.kind === "log") {
      path = "/motorcycles/" + bikeId + "/logs";
      body = { scheduleId: str("scheduleId"), ...readFields(logFields, f) };
    }
    if (editor.kind === "schedule") {
      path = "/motorcycles/" + bikeId + "/schedules" + (s ? "/" + s.id : "");
      method = s ? "PUT" : "POST";
      body = {
        ...(s
          ? { isActive: f.get("isActive") === "on" }
          : { templateId: str("templateId") }),
        intervalType: type,
        intervalMileage: type === "DATE" ? null : num("intervalMileage"),
        intervalDays: type === "MILEAGE" ? null : num("intervalDays"),
      };
    }
    mutation.mutate({ path, method, body });
  }
  const bikeForm = bikeFields.flatMap((f) =>
    !b && f.name === "year" ? [f, newBikeOdometer] : [f],
  );
  return (
    <>
      <Confirm
        open={!!correction}
        onOpenChange={(v) => !v && setCorrection(null)}
        title="Lower odometer reading?"
        description="This is less than the current reading. Past services stay as they are."
        action="Save lower reading"
        pending={mutation.isPending}
        error={mutation.error}
        onConfirm={() => correction && mutation.mutate(correction)}
      />
      <form onSubmit={submit}>
        {["log", "mileage"].includes(editor.kind) && (
          <Label>
            Bike
            <FormSelect
              value={bikeId}
              required
              onChange={(e) => {
                setBike(e.target.value);
                setCorrection(null);
              }}
            >
              {bikes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </FormSelect>
          </Label>
        )}
        {editor.kind === "bike" && (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-4">
              {bikeForm.map((f) => (
                <FieldInput
                  key={f.name}
                  field={f}
                  value={b && bikeValues(b)[f.name]}
                />
              ))}
            </div>
            {!b && <p>New bikes start with a standard maintenance schedule.</p>}
          </>
        )}
        {editor.kind === "mileage" && (
          <>
            <FieldInput
              field={{ ...newBikeOdometer, name: "mileage" }}
              value={bikes.find((b) => b.id === bikeId)?.currentMileage}
            />
            <p>Updates the distance left on each task.</p>
          </>
        )}
        {editor.kind === "log" && (
          <>
            {schedules.isPending ? (
              <Loading />
            ) : schedules.error ? (
              <ErrorState
                error={schedules.error}
                retry={() => schedules.refetch()}
              />
            ) : (
              <Label>
                Scheduled task
                <FormSelect
                  name="scheduleId"
                  key={bikeId}
                  required
                  defaultValue={s?.id || editor.item?.scheduleId}
                >
                  <option value="">Choose a task</option>
                  {schedules.data?.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.templateName}
                      {s.isActive ? "" : " (paused)"}
                    </option>
                  ))}
                </FormSelect>
              </Label>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {logFields.map((f) => (
                <FieldInput
                  key={f.name}
                  field={f}
                  value={f.type === "date" ? today() : undefined}
                />
              ))}
            </div>
            <p>
              Logging resets this task’s next due target. It does not change the
              bike’s odometer.
            </p>
          </>
        )}
        {editor.kind === "schedule" && (
          <>
            {!s &&
              (templates.isPending ? (
                <Loading />
              ) : templates.error ? (
                <ErrorState
                  error={templates.error}
                  retry={() => templates.refetch()}
                />
              ) : (
                <Label>
                  Task
                  <FormSelect name="templateId" required>
                    <option value="">Choose a template</option>
                    {[...new Set(templates.data?.map((t) => t.category))].map(
                      (c) => (
                        <optgroup key={c} label={c}>
                          {templates.data
                            ?.filter((t) => t.category === c)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                        </optgroup>
                      ),
                    )}
                  </FormSelect>
                </Label>
              ))}
            <Label>
              Interval type
              <FormSelect
                value={type}
                onChange={(e) => setType(e.target.value as typeof type)}
              >
                <option value="MILEAGE">Distance</option>
                <option value="DATE">Time</option>
                <option value="BOTH">
                  Distance or time, whichever is first
                </option>
              </FormSelect>
            </Label>
            {type !== "DATE" &&
              <FieldInput
                field={intervalFields.km}
                value={s?.intervalMileage}
              />}
            {type !== "MILEAGE" &&
              <FieldInput
                field={intervalFields.days}
                value={s?.intervalDays}
              />}
            {s && (
              <Label className="flex min-h-12 items-center justify-between">
                Active schedule
                <Switch name="isActive" defaultChecked={s.isActive} />
              </Label>
            )}
            <p>Check your manual for the interval your bike needs.</p>
          </>
        )}
        {mutation.error && (
          <ErrorState
            error={mutation.error}
            retry={() =>
              mutation.variables && mutation.mutate(mutation.variables)
            }
          />
        )}
        <footer>
          <Button
            variant="outline"
            type="button"
            className="max-md:hidden"
            onClick={close}
          >
            Cancel
          </Button>
          <Button disabled={mutation.isPending}>
            {mutation.isPending
              ? "Saving…"
              : {
                  bike: "Save bike",
                  schedule: "Save schedule",
                  log: "Log service",
                  mileage: "Update mileage",
                }[editor.kind]}
          </Button>
        </footer>
      </form>
    </>
  );
}
function DeleteRecord({
  path,
  close,
  menu = false,
}: {
  path: string;
  close: () => void;
  menu?: boolean;
}) {
  const [confirm, setConfirm] = useState(false),
    qc = useQueryClient(),
    navigate = useNavigate(),
    remove = path.includes("schedules") ? "Remove schedule" : "Remove bike";
  const m = useMutation({
    mutationFn: () => request(path, "DELETE"),
    onSuccess: () => {
      qc.invalidateQueries();
      setConfirm(false);
      close();
      if (!path.includes("schedules")) navigate("/bikes");
      toast.success("Removed. History is kept.");
    },
  });
  return (
    <>
      {menu ? (
        <DropdownMenuItem
          className="text-destructive"
          onSelect={(e) => {
            e.preventDefault();
            setConfirm(true);
          }}
        >
          <Trash2 className="text-destructive md:hidden" />
          {remove}
        </DropdownMenuItem>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-destructive"
          onClick={() => setConfirm(true)}
        >
          {remove}
        </Button>
      )}
      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title={remove + "?"}
        action={remove}
        destructive
        description="Completed service history is kept. This record will be removed from active views."
        pending={m.isPending}
        error={m.error}
        onConfirm={() => m.mutate()}
      />
    </>
  );
}

function ScheduleMenu({
  schedule: s,
  pending,
  onPause,
  onEdit,
}: {
  schedule: Schedule;
  pending: boolean;
  onPause: () => void;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={"Actions for " + s.templateName}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={pending} onSelect={onPause}>
          {s.isActive ? (
            <Pause className="md:hidden" />
          ) : (
            <Play className="md:hidden" />
          )}
          {s.isActive ? "Pause" : "Resume"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="md:hidden" />
          Edit schedule
        </DropdownMenuItem>
        <DeleteRecord
          menu
          path={"/motorcycles/" + s.motorcycleId + "/schedules/" + s.id}
          close={() => setOpen(false)}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
