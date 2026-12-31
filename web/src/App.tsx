import { Sidebar } from "./Sidebar";
import { GarageCard } from "./GarageCard";
import { Preferences } from "./Preferences";
import {
  lazy,
  Suspense,
  useState,
  useEffect,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import {
  useQuery,
  useQueryClient,
  useMutation,
  useInfiniteQuery,
  keepPreviousData,
} from "@tanstack/react-query";
import { toast, Toaster } from "sonner";
import {
  Plus,
  RefreshCw,
  Gauge,
  Wrench,
  Search,
  MoreHorizontal,
  ArrowLeft,
  Bike,
  BookOpen,
  Compass,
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
import { FieldInput, SettingsFields, SettingsSection } from "./settings";
import { Skeleton } from "./components/ui/skeleton";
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
import { usePhone, useTablet } from "./use-phone";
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
    arrivedBy = useNavigationType(),
    phone = usePhone(),
    tablet = useTablet();
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "dark"),
    // Until chosen, the sidebar folds where space is short.
    [sidebar, setSidebar] = useState(localStorage.getItem("sidebar")),
    collapsed = sidebar ? sidebar === "collapsed" : tablet,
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
    // Typing in the search keeps the last results until the next arrive.
    placeholderData: keepPreviousData,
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
    // Shows at once, and goes back if saving fails.
    onMutate: async (s) => {
      const queryKey = ["detail", s.motorcycleId];
      await qc.cancelQueries({ queryKey });
      const before = qc.getQueryData<MotorcycleDetail>(queryKey);
      qc.setQueryData<MotorcycleDetail>(
        queryKey,
        (d) =>
          d && {
            ...d,
            schedules: d.schedules.map((x) =>
              x.id === s.id ? { ...x, isActive: !s.isActive } : x,
            ),
          },
      );
      return { queryKey, before };
    },
    onSuccess: (_, s) => {
      qc.invalidateQueries();
      toast.success(s.isActive ? "Schedule paused" : "Schedule resumed");
    },
    onError: (e, _, was) => {
      if (was) qc.setQueryData(was.queryKey, was.before);
      toast.error(e.message);
    },
  });
  const saveBike = async (b: Motorcycle, changed: FieldValues) => {
    await request("/motorcycles/" + b.id, "PUT", {
      ...bikeValues(b),
      ...changed,
    });
    await qc.invalidateQueries();
  };
  const bike = bs.find((b) => b.id === bikeId),
    page = parts[1] || "dashboard",
    place = "/" + page + (page === "bikes" && bikeId ? "/" + bikeId : ""),
    pageTitle =
      bike?.name ||
      { dashboard: "Dashboard", bikes: "Garage", history: "History", settings: "Settings" }[
        page
      ];
  useEffect(() => {
    document.title = (pageTitle ? pageTitle + " · " : "") + "Moto Mate";
  }, [pageTitle]);
  useEffect(() => {
    // Going back returns to where the page was left, which browsers do themselves.
    if (arrivedBy !== "POP") window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new page starts at its top
  }, [place]);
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
  const serverPage = isApp && parts[2] === "server",
    toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const header = (
    title: string,
    action?: ReactNode,
    detail: string = date(today()),
    back?: { to: string; label: string },
  ) => (
    <header className="sticky top-0 z-10 -mx-6 -mt-2 mb-4 flex min-h-[76px] items-center justify-between gap-4 border-b bg-background px-6 lg:-mx-7 lg:px-7">
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <Button asChild variant="ghost" size="icon" className="-ml-2">
            <Link to={back.to} aria-label={back.label} title={back.label}>
              <ArrowLeft />
            </Link>
          </Button>
        )}
        <div className="flex min-w-0 items-baseline gap-x-4">
          <h1 className="truncate" title={title}>
            {title}
          </h1>
          <span className="truncate text-sm text-muted-foreground">
            {detail}
          </span>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
  /** For parts drawn from the service records. */
  const fromLogs = (content: ReactNode) =>
    journal.isPending ? (
      <div role="status" aria-label="Loading">
        <Skeleton className="h-28" />
      </div>
    ) : journal.error ? (
      <p>Not available right now.</p>
    ) : (
      content
    );
  const bikeIdentity = [
    [bike?.year, bike?.make, bike?.model].filter(Boolean).join(" "),
    bike?.licensePlate,
  ]
    .filter(Boolean)
    .join(" · ");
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
  const filtering = !!(filter || task || from || to),
    clearFilters = () => {
      setFilter("");
      setTask("");
      setFrom("");
      setTo("");
    },
    clearHistory = (
      <Button variant="ghost" onClick={clearFilters}>
        Clear filters
      </Button>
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
  const shownLogs = logs.filter((l) => !filter || l.motorcycleId === filter);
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
  const about = (context: string) => (dashboard.data ? context : "");
  const stats = [
    {
      label: "Overdue",
      count: dashboard.data?.overdue.length,
      status: "OVERDUE",
      context: about(worst(dashboard.data?.overdue || [])),
    },
    {
      label: "Due soon",
      count: dashboard.data?.dueSoon.length,
      status: "DUE_SOON",
      context: about(worst(dashboard.data?.dueSoon || [])),
    },
    {
      label: "Active schedules",
      count: dashboard.data?.totalActiveSchedules,
      status: "all",
      context: about(
        number(dashboard.data?.totalBikes) +
          (dashboard.data?.totalBikes === 1
            ? " bike in the garage"
            : " bikes in the garage"),
      ),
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
        <a
          href="#content"
          className="fixed top-2 left-2 z-50 -translate-y-20 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:translate-y-0"
        >
          Skip to content
        </a>
        <Sidebar
          collapsed={collapsed}
          onCollapse={() => {
            const next = collapsed ? "open" : "collapsed";
            setSidebar(next);
            localStorage.setItem("sidebar", next);
          }}
          theme={theme}
          onTheme={toggleTheme}
          bikes={bs}
          open={open}
        />
        {/* Keeps scrolled content from showing behind the status bar. */}
        <div className="fixed inset-x-0 top-0 z-10 h-[var(--safe-top)] bg-background md:hidden" />
        <main
          id="content"
          tabIndex={-1}
          className={
            "min-w-0 px-6 pt-2 outline-none md:pb-6 lg:px-7 " +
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
                detail={bikeIdentity}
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
                clear={clearFilters}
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
                {stats.map((s) => {
                  const chosen = status === s.status;
                  return (
                    <button
                      key={s.label}
                      aria-pressed={s.status === "history" ? undefined : chosen}
                      className={
                        "flex min-h-28 flex-col items-start gap-1 rounded-lg border bg-card p-3 text-left transition-colors hover:border-input hover:bg-muted/50 " +
                        (chosen && s.status !== "all" ? "border-primary!" : "")
                      }
                      onClick={() =>
                        s.status === "history"
                          ? navigate("/history")
                          : setStatus(chosen ? "all" : s.status)
                      }
                    >
                      <span className="block text-sm text-muted-foreground">
                        {s.label}
                      </span>
                      <div className="flex h-10 shrink-0 items-center">
                        {s.count != null ? (
                          <Headline value={s.count} />
                        ) : (s.status === "history" ? journal : dashboard)
                            .isPending ? (
                          <Skeleton className="h-8 w-14" />
                        ) : (
                          <span className="font-display text-[38px] leading-none">
                            —
                          </span>
                        )}
                      </div>
                      <p className="line-clamp-2 min-h-4 text-xs" title={s.context}>
                        {s.context}
                      </p>
                    </button>
                  );
                })}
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
                        <RefreshCw
                          className={
                            "size-3 " +
                            (dashboard.isFetching ? "animate-spin" : "")
                          }
                        />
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
                    {filtered.length > 0 && (
                      <p className="mb-2 text-xs">
                        The mark on each bar is 1,000 km or 7 days to go. When a
                        task has both limits, the closer one is larger.
                      </p>
                    )}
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
                        showBike={bs.length > 1}
                        onLog={(i) =>
                          open({ kind: "log", bike: i.motorcycleId, item: i })
                        }
                      />
                    )}
                    {!filtered.length && dashboard.data && (
                      <Empty
                        icon={items.length ? undefined : Wrench}
                        action={
                          items.length ? (
                            <Button
                              variant="outline"
                              onClick={() => {
                                setStatus("all");
                                setFilter("");
                              }}
                            >
                              Show all tasks
                            </Button>
                          ) : dashboard.data.totalBikes ? (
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
                          : dashboard.data.totalBikes
                            ? "No active schedules yet."
                            : "Add a bike to start its maintenance schedule."}
                      </Empty>
                    )}
                  </Panel>
                  {journal.error ? (
                    <ErrorState
                      error={journal.error}
                      retry={() => journal.refetch()}
                    />
                  ) : journal.isPending ? (
                    <Panel title="Recent visits">{fromLogs(null)}</Panel>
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
                  {items.length > 0 && (
                    <Panel title="Status split">
                      <StatusSplit
                        items={items.filter(
                          (i) => !filter || i.motorcycleId === filter,
                        )}
                      />
                    </Panel>
                  )}
                  <Panel title="Odometer over time">
                    {fromLogs(<OdometerChart logs={shownLogs} bikes={bs} />)}
                  </Panel>
                  <Panel title="Services per month">
                    {fromLogs(<MonthChart logs={shownLogs} />)}
                  </Panel>
                  <Panel title="Spend">
                    {fromLogs(<MonthChart logs={shownLogs} spend />)}
                  </Panel>
                </div>
              </div>
            </>
          ) : page === "bikes" ? (
            !bikeId ? (
              <>
                {header("Garage", bs.length > 0 && add)}
                {bikes.isPending ? (
                  <Panel>
                    <Loading />
                  </Panel>
                ) : bikes.error ? (
                  <ErrorState
                    error={bikes.error}
                    retry={() => bikes.refetch()}
                  />
                ) : !bs.length ? (
                  <Panel>
                    <Empty icon={Bike} action={add}>
                      No bikes yet. Add one to start its maintenance schedule.
                    </Empty>
                  </Panel>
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
                  </div>
                )}
              </>
            ) : (
              <>
                {header(
                  bike?.name || "Bike detail",
                  bike && (
                    <div className="flex items-center gap-2">
                      {quick}
                      {bikeMenu}
                    </div>
                  ),
                  bikeIdentity,
                  { to: "/bikes", label: "Back to Garage" },
                )}
                {detail.isPending ? (
                  <Panel>
                    <Loading />
                  </Panel>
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
                          <div className="divide-y">
                            {detail.data.schedules.map((s) => {
                              const i = items.find((i) => i.scheduleId === s.id);
                              return (
                                <div
                                  key={s.id}
                                  className="grid min-h-13 grid-cols-[minmax(0,1fr)_40px] items-center"
                                >
                                  {i && s.isActive ? (
                                    <RunwayRow
                                      item={i}
                                      detail={<Status value={i.status} />}
                                      onClick={() =>
                                        open({
                                          kind: "log",
                                          bike: bikeId,
                                          schedule: s,
                                        })
                                      }
                                    />
                                  ) : (
                                    <div className="flex items-center justify-between px-2 py-3">
                                      <h3>{s.templateName}</h3>
                                      {s.isActive ? (
                                        <span className="text-sm text-muted-foreground">
                                          {pause.isPending || dashboard.isFetching
                                            ? "Updating…"
                                            : "Status unavailable"}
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
                          </div>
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
                            {fromLogs(
                              <OdometerChart
                                logs={logs.filter(
                                  (l) => l.motorcycleId === bikeId,
                                )}
                                bikes={bs}
                              />,
                            )}
                          </Panel>
                          <SettingsSection title="Bike details">
                            <SettingsFields
                              fields={bikeFields}
                              values={bikeValues(detail.data)}
                              save={(changed) => saveBike(detail.data, changed)}
                            />
                          </SettingsSection>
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
                  {fromLogs(<OdometerChart logs={shownLogs} bikes={bs} />)}
                </Panel>
                <Panel title="Services per month">
                  {fromLogs(<MonthChart logs={shownLogs} />)}
                </Panel>
              </div>
              <Panel>
                <div className="mb-4 flex flex-wrap items-end gap-3">
                  <div className="grid max-w-44 min-w-32 flex-1 gap-1.5">
                    <Label>Bike</Label>
                    {selectBike}
                  </div>
                  <div className="grid max-w-56 min-w-32 flex-1 gap-1.5">
                    <Label htmlFor="task-search">Task search</Label>
                    <div className="relative min-w-0 @container">
                      <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="task-search"
                        className="pl-8"
                        value={task}
                        onChange={(e) => setTask(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid max-w-44 min-w-32 flex-1 gap-1.5">
                    <Label htmlFor="from">From</Label>
                    <Input
                      id="from"
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </div>
                  <div className="grid max-w-44 min-w-32 flex-1 gap-1.5">
                    <Label htmlFor="to">To</Label>
                    <Input
                      id="to"
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                    />
                  </div>
                  {filtering && clearHistory}
                </div>
                {history.isPending ? (
                  <Loading />
                ) : history.error ? (
                  <ErrorState
                    error={history.error}
                    retry={() => history.refetch()}
                  />
                ) : (
                  <div
                    className={
                      "transition-opacity " +
                      (history.isPlaceholderData ? "opacity-60" : "")
                    }
                  >
                    <HistoryTable
                      logs={found!}
                      bikes={bs}
                      empty={
                        filtering ? (
                          <Empty action={clearHistory}>
                            No service records match these filters.
                          </Empty>
                        ) : (
                          <Empty icon={BookOpen}>
                            No services logged yet. Log one and it appears here.
                          </Empty>
                        )
                      }
                    />
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-xs">
                    {history.hasNextPage && (from || to)
                      ? "The dates filter only the records loaded so far. "
                      : ""}
                    Records can’t be edited or deleted.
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
                  undefined,
                  undefined,
                  { to: "/settings", label: "Back to Settings" },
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
                    page={parts[2]}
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
              <Panel>
                <Empty
                  icon={Compass}
                  action={
                    <Button asChild>
                      <Link to="/dashboard">Back to Dashboard</Link>
                    </Button>
                  }
                >
                  Nothing lives at this address. The link may be old or mistyped.
                </Empty>
              </Panel>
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
        <Toaster
          expand={isApp}
          toastOptions={{
            classNames: { description: "text-muted-foreground!" },
          }}
          position={phone ? "top-center" : "bottom-right"}
          mobileOffset={{ top: "calc(16px + var(--safe-top))" }}
          style={
            {
              "--normal-bg": "var(--popover)",
              "--normal-text": "var(--popover-foreground)",
              "--normal-border": "var(--border)",
              "--border-radius": "var(--radius)",
              fontFamily: "var(--font-sans)",
            } as CSSProperties
          }
        />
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
      toast.success(
        {
          bike: "Bike saved",
          schedule: "Schedule saved",
          log: "Service logged",
          mileage: "Mileage updated",
        }[editor.kind],
      );
      close();
    },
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
    schedule = path.includes("schedules"),
    remove = schedule ? "Remove schedule" : "Remove bike";
  const m = useMutation({
    mutationFn: () => request(path, "DELETE"),
    onSuccess: () => {
      qc.invalidateQueries();
      setConfirm(false);
      close();
      if (!schedule) navigate("/bikes");
      toast.success(
        schedule ? "Schedule removed. History is kept." : "Bike removed.",
      );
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
        description={
          schedule
            ? "Its completed services stay in your history."
            : "Its schedules and service history will be hidden too. You can't bring them back in the app."
        }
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
