import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast, Toaster } from "sonner";
import { Compass, Fuel, Gauge, Wrench } from "lucide-react";
import { AppContext, useApp, type Editor } from "./app-context";
import { isApp, request } from "./api";
import { Button } from "./components/ui/button";
import { TooltipProvider } from "./components/ui/tooltip";
import { Costs } from "./Costs";
import { movedTo } from "./destinations";
import { FuelForm, OdometerForm, ServiceForm } from "./forms";
import { number } from "./format";
import { HistoryPage } from "./History";
import { Home, QuickActions } from "./Home";
import { Maintenance } from "./Maintenance";
import { PageHeader, PageLoading } from "./page";
import { Preferences } from "./Preferences";
import { useBikes } from "./queries";
import { Sidebar } from "./Sidebar";
import { Empty, ErrorState, Loading, Overlay } from "./ui";
import { usePhone, useTablet } from "./use-phone";

const phonePage = "max-md:px-4 max-md:pt-[calc(16px+var(--safe-top))]";
const titles: Record<string, string> = {
  home: "Home",
  maintenance: "Maintenance",
  costs: "Fuel & costs",
  settings: "Settings",
};

export default function App() {
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
    if (isApp) void import("./local/app").then((x) => x.matchSystemBars(theme));
  }, [theme]);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => request<{ email: string }>("/auth/session"),
    retry: false,
  });
  if (session.data)
    return (
      <Shell
        theme={theme}
        onTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
      />
    );
  return (
    <main className={"mx-auto max-w-lg p-6 " + phonePage}>
      <h1 className="mb-4">Moto Mate</h1>
      {session.isPending ? (
        <PageLoading card="h-56" />
      ) : (
        <>
          <p className="mb-4">
            {isApp
              ? "Your records could not be opened."
              : "Check that the Moto Mate server is running and its owner is set up."}
          </p>
          <ErrorState error={session.error!} retry={() => session.refetch()} />
        </>
      )}
    </main>
  );
}

function Shell({ theme, onTheme }: { theme: string; onTheme: () => void }) {
  const location = useLocation(),
    navigate = useNavigate(),
    arrivedBy = useNavigationType(),
    phone = usePhone(),
    tablet = useTablet();
  // Until chosen, the sidebar folds where space is short.
  const [sidebar, setSidebar] = useState(localStorage.getItem("sidebar")),
    collapsed = sidebar ? sidebar === "collapsed" : tablet,
    [editor, setEditor] = useState<Editor | null>(null),
    // A new number for each form opened, so none starts with what another had.
    [opened, count] = useState(0),
    [chosen, choose] = useState(localStorage.getItem("bike"));
  const query = useBikes(),
    bikes = query.data,
    bike = bikes?.find((b) => b.id === chosen) ?? bikes?.[0];
  const context = useMemo(
    () => ({
      bikes: bikes ?? [],
      bike,
      open: (e: Editor) => {
        setEditor(e);
        count((n) => n + 1);
      },
      selectBike: (id: string) => {
        localStorage.setItem("bike", id);
        choose(id);
      },
    }),
    [bikes, bike],
  );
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
  const [, page, sub, id] = location.pathname.split("/"),
    place = "/" + page + "/" + (sub ?? "");
  useEffect(() => {
    document.title = (titles[page] ? titles[page] + " · " : "") + "Moto Mate";
  }, [page]);
  useEffect(() => {
    // Going back returns to where the page was left, which browsers do themselves.
    if (arrivedBy !== "POP") window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new page starts at its top
  }, [place]);
  const moved = movedTo(location.pathname);
  const loading = (
    <>
      <PageHeader title={titles[page] ?? "Moto Mate"} />
      <PageLoading card="h-56" />
    </>
  );
  const content = (): ReactNode => {
    if (page === "settings")
      return (
        <Preferences page={sub} sub={id} theme={theme} onTheme={onTheme} />
      );
    if (!bikes)
      return query.error ? (
        <>
          <PageHeader title={titles[page] ?? "Moto Mate"} />
          <ErrorState
            error={new Error("Couldn’t load your records.")}
            retry={() => query.refetch()}
          />
        </>
      ) : (
        loading
      );
    if (moved) return <Moved {...moved} />;
    if (page === "home" && !sub) return <Home />;
    if (page === "maintenance") {
      if (!sub) return <Maintenance />;
      if (sub === "tasks" && id) return <Maintenance taskId={id} />;
      if (sub === "history") return <HistoryPage visitId={id} />;
    }
    if (page === "costs" && !sub) return <Costs />;
    return (
      <>
        <PageHeader title="Page not found" />
        <Empty
          icon={Compass}
          action={
            <Button asChild>
              <Link to="/home">Go to Home</Link>
            </Button>
          }
        >
          Nothing lives at this address. The link may be old or mistyped.
        </Empty>
      </>
    );
  };
  return (
    <TooltipProvider>
      <AppContext value={context}>
        <div
          className={
            "min-h-dvh w-full md:grid " +
            (collapsed
              ? "md:grid-cols-[76px_minmax(0,1fr)]"
              : "md:grid-cols-[220px_minmax(0,1fr)]")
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
            onTheme={onTheme}
          />
          {/* Keeps scrolled content from showing behind the status bar. */}
          <div className="fixed inset-x-0 top-0 z-10 h-[var(--safe-top)] bg-background md:hidden" />
          <main
            id="content"
            tabIndex={-1}
            className={
              "min-w-0 px-6 pt-2 outline-none md:pb-6 lg:px-7 max-md:pb-[calc(100px+var(--safe-bottom))] " +
              phonePage
            }
          >
            {/* Settings do not wait for the records. */}
            {moved && page === "settings" ? <Moved {...moved} /> : content()}
          </main>
          {phone && page === "home" && <QuickActions />}
          {editor && (
            <EditorOverlay
              editor={editor}
              opened={opened}
              close={() => setEditor(null)}
              bikes={query}
            />
          )}
          <Toaster
            expand={isApp}
            toastOptions={{
              classNames: {
                description: "text-muted-foreground!",
                actionButton: "max-md:h-12! max-md:px-5! max-md:text-base!",
              },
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
      </AppContext>
    </TooltipProvider>
  );
}

/** Sends an address from before the pages moved to its new one. */
function Moved({ to, bike }: { to: string; bike?: string }) {
  const { bikes, selectBike } = useApp(),
    navigate = useNavigate();
  useEffect(() => {
    const known = !bike || bikes.some((b) => b.id === bike);
    if (!known) toast.error("That bike was removed.");
    else if (bike) selectBike(bike);
    navigate(
      known
        ? to
        : to.startsWith("/settings")
          ? "/settings/bikes"
          : "/maintenance",
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per old address
  }, [to]);
  return null;
}

function EditorOverlay({
  editor,
  opened,
  close,
  bikes: query,
}: {
  editor: Editor;
  opened: number;
  close: () => void;
  bikes: ReturnType<typeof useBikes>;
}) {
  const { bikes, open } = useApp(),
    bike = bikes.find((b) => b.id === editor.bike);
  const title = editor.pick
    ? "What do you want to log?"
    : editor.kind === "log"
      ? editor.visit
        ? "Edit visit"
        : "Log service"
      : editor.kind === "fuel"
        ? editor.fuel
          ? "Edit fill-up"
          : "Log fuel"
        : editor.reading
          ? "Edit reading"
          : "Update odometer";
  return (
    <Overlay title={title} close={close}>
      {(close) => {
        if (editor.pick)
          return (
            <div className="grid gap-2">
              {bike && <p>For {bike.name}</p>}
              <Button
                className="h-14"
                onClick={() => open({ ...editor, kind: "fuel", pick: false })}
              >
                <Fuel />
                Log fuel
              </Button>
              <Button
                variant="secondary"
                className="h-14"
                onClick={() => open({ ...editor, pick: false })}
              >
                <Wrench />
                Log service
              </Button>
              <Button
                variant="secondary"
                className="h-14"
                onClick={() =>
                  open({ ...editor, kind: "mileage", pick: false })
                }
              >
                <Gauge />
                Update odometer
              </Button>
            </div>
          );
        if (!query.data)
          return query.error ? (
            <ErrorState
              error={new Error("Couldn’t load your bikes.")}
              retry={() => query.refetch()}
            />
          ) : (
            <Loading />
          );
        if (!bikes.length)
          return (
            <Empty
              action={
                <Button asChild onClick={close}>
                  <Link to="/settings/bikes/new">Add bike</Link>
                </Button>
              }
            >
              No bikes yet.
            </Empty>
          );
        // The widget's bike may have been removed since.
        if (editor.choose && !bike && bikes.length > 1)
          return (
            <div className="grid gap-2">
              <p>Which bike?</p>
              {bikes.map((b) => (
                <Button
                  key={b.id}
                  variant="secondary"
                  className="h-14 justify-between"
                  onClick={() => open({ ...editor, bike: b.id })}
                >
                  <span className="truncate">{b.name}</span>
                  <span className="text-muted-foreground">
                    {number(b.currentMileage)} km
                  </span>
                </Button>
              ))}
            </div>
          );
        const shared = {
          bikes,
          bikeId: bike?.id ?? bikes[0].id,
          edit: open,
          close,
        };
        return editor.kind === "mileage" ? (
          <OdometerForm key={opened} reading={editor.reading} {...shared} />
        ) : editor.kind === "fuel" ? (
          <FuelForm key={opened} fuel={editor.fuel} {...shared} />
        ) : (
          <ServiceForm
            key={opened}
            scheduleIds={editor.scheduleIds}
            visit={editor.visit}
            remove={editor.remove}
            {...shared}
          />
        );
      }}
    </Overlay>
  );
}
