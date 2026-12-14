import { useState, useEffect, type FormEvent, type ReactNode } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import {
  useQuery,
  useQueryClient,
  useMutation,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  LayoutDashboard,
  Bike,
  BookOpen,
  Settings,
  Sun,
  Moon,
  PanelLeft,
  Plus,
  RefreshCw,
  Gauge,
  Wrench,
  Search,
  MoreHorizontal,
} from "lucide-react";
import { request, all, ApiError, resetCsrf } from "./api";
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
import { Tabs, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Separator } from "./components/ui/separator";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from "./components/ui/tooltip";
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
import { PaletteButton } from "./palette";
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
};
const nav = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/bikes", "Garage", Bike],
  ["/history", "History", BookOpen],
  ["/settings", "Settings", Settings],
] as const;
export default function App() {
  const qc = useQueryClient(),
    location = useLocation(),
    navigate = useNavigate();
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "dark"),
    [collapsed, collapse] = useState(false),
    [editor, setEditor] = useState<Editor | null>(null);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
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
  if (session.isPending) return <Loading />;
  if (!authed) {
    if (
      session.error &&
      (!(session.error instanceof ApiError) || session.error.status !== 401)
    )
      return (
        <ErrorState error={session.error} retry={() => session.refetch()} />
      );
    return (
      <SignIn done={() => qc.invalidateQueries({ queryKey: ["session"] })} />
    );
  }
  const bike = bs.find((b) => b.id === bikeId),
    page = parts[1] || "dashboard";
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
      context: number(dashboard.data?.totalBikes) + " bikes in the garage",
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
          "mx-auto min-h-dvh max-w-[1600px] md:grid " +
          (collapsed
            ? "md:grid-cols-[76px_minmax(0,1fr)]"
            : "md:grid-cols-[210px_minmax(0,1fr)]")
        }
      >
        <aside className="sticky top-0 z-20 flex h-dvh flex-col border-r bg-card px-3 py-4 max-md:h-auto max-md:flex-row max-md:items-center max-md:justify-between max-md:border-b">
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/dashboard"
              className="flex items-center gap-2 font-semibold"
            >
              <Wrench className="size-6 text-primary" />
              {!collapsed && <span>Moto Mate</span>}
            </Link>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="max-md:hidden"
                  aria-label="Collapse sidebar"
                  onClick={() => collapse(!collapsed)}
                >
                  <PanelLeft className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Collapse sidebar</TooltipContent>
            </Tooltip>
          </div>
          <nav className="mt-5 grid gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:mt-0 max-md:flex max-md:justify-around max-md:border-t max-md:bg-card max-md:pb-[env(safe-area-inset-bottom)]">
            {nav.map(([path, label, Icon]) => (
              <NavLink
                key={path}
                to={path}
                className={({ isActive }) =>
                  "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 max-md:flex-col max-md:gap-0 max-md:text-xs " +
                  (isActive
                    ? "bg-secondary text-primary"
                    : "text-muted-foreground hover:bg-muted")
                }
              >
                <Icon className="size-[18px]" />
                <span className={collapsed ? "md:hidden" : ""}>{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto space-y-3 max-md:mt-0">
            <div className="max-md:hidden">
              {activeBike && !collapsed && (
                <>
                  <Separator className="mb-3" />
                  <Link to={"/bikes/" + activeBike.id}>
                    <span className="text-sm">{activeBike.name}</span>
                    <p className="font-display text-2xl text-foreground">
                      {number(activeBike.currentMileage)}{" "}
                      <span className="font-sans text-xs text-muted-foreground">
                        km
                      </span>
                    </p>
                  </Link>
                </>
              )}
            </div>
            <div className="flex gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={
                      theme === "dark"
                        ? "Switch to light theme"
                        : "Switch to dark theme"
                    }
                    onClick={() =>
                      setTheme(theme === "dark" ? "light" : "dark")
                    }
                  >
                    {theme === "dark" ? <Sun /> : <Moon />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Change theme</TooltipContent>
              </Tooltip>
              <span className={collapsed ? "hidden" : "max-md:hidden"}>
                <PaletteButton bikes={bs} open={open} />
              </span>
            </div>
          </div>
        </aside>
        <main className="min-w-0 px-6 pb-20 pt-2 max-md:px-3 md:pb-6 lg:px-7">
          {page === "dashboard" ? (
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
                    <p className="mt-2 text-xs">
                      ◆ Limiting by interval used. Ticks: dashboard reference of
                      1,000 km / 7 days.
                    </p>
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
                      <Panel key={b.id} className="relative">
                        <Link
                          to={"/bikes/" + b.id}
                          aria-label={"Open " + b.name}
                          className="absolute inset-0 rounded-lg focus-visible:outline-ring"
                        />
                        <div className="pointer-events-none relative grid gap-5 lg:grid-cols-[minmax(180px,0.7fr)_1fr]">
                          <div>
                            <BikeOdometer bike={b} />
                            <p className="mt-2">
                              {[b.year, b.make, b.model]
                                .filter(Boolean)
                                .join(" ")}
                            </p>
                            <div className="my-3 flex flex-wrap gap-3">
                              {["OVERDUE", "DUE_SOON", "UPCOMING"].map((s) => (
                                <span key={s}>
                                  <Status value={s} />{" "}
                                  <b>
                                    {
                                      items.filter(
                                        (i) =>
                                          i.motorcycleId === b.id &&
                                          i.status === s,
                                      ).length
                                    }
                                  </b>
                                </span>
                              ))}
                            </div>
                            <p className="text-sm">
                              Last service:{" "}
                              {date(
                                logs.find((l) => l.motorcycleId === b.id)
                                  ?.dateOfService,
                              )}
                            </p>
                            <div className="pointer-events-auto mt-3 flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                onClick={() =>
                                  open({ kind: "log", bike: b.id })
                                }
                              >
                                Log service
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  open({ kind: "mileage", bike: b.id })
                                }
                              >
                                Update mileage
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  open({ kind: "bike", bike: b.id })
                                }
                              >
                                Edit
                              </Button>
                            </div>
                          </div>
                          <div className="pointer-events-auto">
                            <h2 className="mb-2">Next maintenance</h2>
                            <Runway
                              items={items
                                .filter((i) => i.motorcycleId === b.id)
                                .slice(0, 3)}
                              onLog={(i) =>
                                open({ kind: "log", bike: b.id, item: i })
                              }
                            />
                            {!items.some((i) => i.motorcycleId === b.id) && (
                              <Empty
                                action={
                                  <Button
                                    variant="outline"
                                    onClick={() =>
                                      open({ kind: "schedule", bike: b.id })
                                    }
                                  >
                                    Add schedule
                                  </Button>
                                }
                              >
                                No active schedules.
                              </Empty>
                            )}
                          </div>
                        </div>
                      </Panel>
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
                <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
                  <Recent logs={logs} bikes={bs} />
                  <Panel title="Odometer over time">
                    <OdometerChart logs={logs} bikes={bs} />
                    <MonthChart logs={logs} />
                  </Panel>
                </div>
              </>
            ) : (
              <>
                {header(
                  bike?.name || "Bike detail",
                  <div className="flex items-center gap-2">
                    {quick}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Bike actions"
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => open({ kind: "bike", bike: bikeId })}
                        >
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
                      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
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
                              <div key={s.id} className="border-b pb-2">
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
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={pause.isPending}
                                    onClick={() => pause.mutate(s)}
                                  >
                                    {s.isActive ? "Pause" : "Resume"}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      open({
                                        kind: "schedule",
                                        bike: bikeId,
                                        schedule: s,
                                      })
                                    }
                                  >
                                    Edit
                                  </Button>
                                  <DeleteRecord
                                    path={
                                      "/motorcycles/" +
                                      bikeId +
                                      "/schedules/" +
                                      s.id
                                    }
                                    close={() => {}}
                                  />
                                </div>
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
                    <div className="relative">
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
                  <HistoryTable
                    logs={history.data.pages
                      .flatMap((p) => p.content)
                      .filter(
                        (l) =>
                          (!from || l.dateOfService >= from) &&
                          (!to || l.dateOfService <= to),
                      )}
                    bikes={bs}
                  />
                )}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-xs">
                    Date range filters loaded records. Records cannot be edited
                    or deleted.
                  </p>
                  {history.hasNextPage && (
                    <Button
                      variant="outline"
                      disabled={history.isFetchingNextPage}
                      onClick={() => history.fetchNextPage()}
                    >
                      Load more
                    </Button>
                  )}
                </div>
              </Panel>
            </>
          ) : page === "settings" ? (
            <>
              {header("Settings")}
              {profile.isPending ? (
                <Loading />
              ) : profile.error ? (
                <ErrorState
                  error={profile.error}
                  retry={() => profile.refetch()}
                />
              ) : (
                profile.data && <Preferences profile={profile.data} />
              )}
              <Panel title="Session">
                <div className="flex items-center justify-between">
                  <p className="text-sm">
                    Signed in with a secure session cookie.
                  </p>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await request("/auth/logout", "POST");
                        resetCsrf();
                        qc.clear();
                        navigate("/sign-in");
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    Sign out
                  </Button>
                </div>
              </Panel>
              <Panel title="Status rules in this backend">
                <div className="grid gap-4 lg:grid-cols-3">
                  <div>
                    <h3>Dashboard</h3>
                    <p className="mt-1">
                      Mileage tasks enter due soon at 1,000 km remaining. The
                      date window is server-configured, defaulting to 7 days.
                    </p>
                  </div>
                  <div>
                    <h3>Bike detail</h3>
                    <p className="mt-1">
                      Counts use 10% of the mileage interval and 7 days.
                      Individual task labels here come from Dashboard.
                    </p>
                  </div>
                  <div>
                    <h3>Reminders</h3>
                    <p className="mt-1">
                      Use your saved percentage and day thresholds. Changing
                      them does not align the other two views.
                    </p>
                  </div>
                </div>
              </Panel>
            </>
          ) : (
            <>
              {header("Page not found")}
              <Button asChild>
                <Link to="/dashboard">Back to Dashboard</Link>
              </Button>
            </>
          )}
        </main>
        {(editor || routeEditor) && (
          <Overlay
            side={
              (editor || routeEditor)!.kind === "bike" ||
              (editor || routeEditor)!.kind === "schedule"
            }
            title={
              {
                bike: "Bike details",
                schedule: "Maintenance schedule",
                log: "Log service",
                mileage: "Update mileage",
              }[(editor || routeEditor)!.kind]
            }
            close={close}
          >
            <EditorForm
              editor={(editor || routeEditor)!}
              bikes={bs}
              close={close}
            />
          </Overlay>
        )}
      </div>
    </TooltipProvider>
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
      body = {
        name: str("name"),
        make: str("make"),
        model: str("model"),
        year: str("year") ? num("year") : undefined,
        currentMileage: b ? undefined : num("currentMileage"),
        licensePlate: str("licensePlate"),
        vin: str("vin"),
        notes: str("notes"),
      };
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
      body = {
        scheduleId: str("scheduleId"),
        dateOfService: str("dateOfService"),
        mileageAtService: num("mileageAtService"),
        cost: str("cost") ? num("cost") : undefined,
        notes: str("notes"),
      };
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
  const field = (
    name: string,
    label: string,
    kind = "text",
    value?: string | number,
    required = false,
    min?: number,
    max?: number,
  ) => (
    <Label key={name}>
      {label}
      <Input
        name={name}
        type={kind}
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        step={name === "cost" ? "0.01" : undefined}
      />
    </Label>
  );
  return (
    <>
      <Confirm
        open={!!correction}
        onOpenChange={(v) => !v && setCorrection(null)}
        title="Lower odometer reading?"
        description="This reading is lower than the current odometer. Confirm this correction. Service baselines will stay unchanged."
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
            {field("name", "Nickname", "text", b?.name, true)}
            <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
              {field("make", "Make", "text", b?.make)}
              {field("model", "Model", "text", b?.model)}
              {field("year", "Year", "number", b?.year, false, 1900, 2100)}
              {!b &&
                field(
                  "currentMileage",
                  "Odometer (km)",
                  "number",
                  undefined,
                  true,
                  0,
                )}
            </div>
            {field("licensePlate", "Plate", "text", b?.licensePlate || "")}
            {field("vin", "VIN", "text", b?.vin || "")}
            {field("notes", "Notes", "text", b?.notes || "")}
            <p>
              New bikes receive the backend’s default maintenance templates.
            </p>
          </>
        )}
        {editor.kind === "mileage" && (
          <>
            {field(
              "mileage",
              "Odometer (km)",
              "number",
              bikes.find((b) => b.id === bikeId)?.currentMileage,
              true,
              0,
            )}
            <p>Mileage changes remaining distance, not service baselines.</p>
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
            {field("dateOfService", "Service date", "date", today(), true)}
            {field(
              "mileageAtService",
              "Odometer at service (km)",
              "number",
              undefined,
              true,
              0,
            )}
            {field(
              "cost",
              "Cost (PHP, optional)",
              "number",
              undefined,
              false,
              0,
            )}
            {field("notes", "Notes (optional)")}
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
                <option>MILEAGE</option>
                <option>DATE</option>
                <option>BOTH</option>
              </FormSelect>
            </Label>
            {type !== "DATE" &&
              field(
                "intervalMileage",
                "Every (km)",
                "number",
                s?.intervalMileage || undefined,
                true,
                1,
              )}
            {type !== "MILEAGE" &&
              field(
                "intervalDays",
                "Every (days)",
                "number",
                s?.intervalDays || undefined,
                true,
                1,
              )}
            {s && (
              <Label>
                <Input
                  type="checkbox"
                  name="isActive"
                  defaultChecked={s.isActive}
                />{" "}
                Active schedule
              </Label>
            )}
            <p>
              Defaults are editable suggestions, not manufacturer
              recommendations.
            </p>
          </>
        )}
        {mutation.error && (
          <div role="alert">
            <p>{mutation.error.message}</p>
            <Button
              type="button"
              onClick={() =>
                mutation.variables && mutation.mutate(mutation.variables)
              }
            >
              Retry
            </Button>
          </div>
        )}
        <footer>
          <Button variant="outline" type="button" onClick={close}>
            Cancel
          </Button>
          <Button disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Save record"}
          </Button>
        </footer>
        {(b || s) && (
          <DeleteRecord
            path={
              s
                ? "/motorcycles/" + bikeId + "/schedules/" + s.id
                : "/motorcycles/" + b!.id
            }
            close={close}
          />
        )}
      </form>
    </>
  );
}
function SignIn({ done }: { done: () => void }) {
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  async function login(email?: string, password?: string) {
    setSaving(true);
    setError("");
    try {
      const { auth } = await import("./firebase");
      const {
        signInWithEmailAndPassword,
        signInWithPopup,
        GoogleAuthProvider,
        signOut,
      } = await import("firebase/auth");
      const credential = email
        ? await signInWithEmailAndPassword(auth, email, password!)
        : await signInWithPopup(auth, new GoogleAuthProvider());
      await request("/auth/session", "POST", {
        idToken: await credential.user.getIdToken(),
      });
      await signOut(auth);
      done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="mx-auto my-16 max-w-md space-y-5 rounded-lg border bg-card p-6">
      <Wrench size={32} />
      <span className="text-sm text-muted-foreground">
        Moto Mate / Owner access
      </span>
      <h1>Sign in</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void login(String(f.get("email")), String(f.get("password")));
        }}
      >
        <Label>
          Email
          <Input name="email" type="email" autoComplete="username" required />
        </Label>
        <Label>
          Password
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Label>
        {error && <p role="alert">{error}</p>}
        <Button disabled={saving}>Sign in</Button>
      </form>
      <Button disabled={saving} onClick={() => login()}>
        Continue with Google
      </Button>
    </main>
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
    navigate = useNavigate();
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
          Remove bike
        </DropdownMenuItem>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-destructive"
          onClick={() => setConfirm(true)}
        >
          Remove {path.includes("schedules") ? "schedule" : "bike"}
        </Button>
      )}
      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title={
          "Remove " + (path.includes("schedules") ? "schedule" : "bike") + "?"
        }
        description="Completed service history is kept. This record will be removed from active views."
        pending={m.isPending}
        error={m.error}
        onConfirm={() => m.mutate()}
      />
    </>
  );
}
function Preferences({ profile }: { profile: UserProfile }) {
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
      <Panel title="Owner">
        <div className="grid gap-4">
          {[
            ["Owner name", profile.displayName || "Not recorded"],
            ["Email", profile.email],
            ["Units", "Kilometres (km)"],
            [
              "Digest time (read-only)",
              profile.reminderDigestTime || "Not recorded",
            ],
          ].map(([label, value]) => (
            <Label key={label} className="grid gap-2">
              {label}
              <Input readOnly value={value} />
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
            These control reminders. Dashboard and bike detail use different
            backend thresholds.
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
