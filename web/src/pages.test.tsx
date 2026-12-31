// @vitest-environment jsdom
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import App from "./App";
import { addDays } from "./local/rules";
import { today } from "./format";
import type { DashboardItem, Motorcycle, Schedule, ServiceLog } from "./types";

const bike = (id: string, name: string, currentMileage = 14250) =>
  ({
    id,
    name,
    currentMileage,
    initialMileage: 9000,
    createdAt: "2026-01-02T00:00:00Z",
  }) as Motorcycle;
const task = (id: string, name: string, motorcycleId = "a") =>
  ({
    id,
    motorcycleId,
    templateId: "t" + id,
    templateName: name,
    intervalType: "MILEAGE",
    intervalMileage: 5000,
    intervalDays: null,
    lastServiceMileage: 9100,
    lastServiceDate: "2026-11-06",
    isActive: true,
  }) as Schedule;
const item = (
  s: Schedule,
  kmLeft: number | null,
  daysLeft: number | null = null,
) =>
  ({
    ...s,
    scheduleId: s.id,
    motorcycleName: "Click",
    status:
      Math.min(kmLeft ?? 9e9, daysLeft ?? 9e9) <= 0
        ? "OVERDUE"
        : (kmLeft ?? 9e9) <= 500 || (daysLeft ?? 9e9) <= 7
          ? "DUE_SOON"
          : "UPCOMING",
    milesRemaining: kmLeft,
    daysRemaining: daysLeft,
    intervalDays: daysLeft == null ? null : 365,
    nextDueMileage: kmLeft == null ? null : 14250 + kmLeft,
    nextDueDate: daysLeft == null ? null : addDays(today(), daysLeft),
  }) as unknown as DashboardItem;
const log = (id: string, extra: Partial<ServiceLog> = {}) =>
  ({
    id,
    scheduleId: "oil",
    motorcycleId: "a",
    templateId: "toil",
    templateName: "Engine Oil Change",
    mileageAtService: 12700,
    dateOfService: "2026-11-16",
    cost: null,
    notes: null,
    createdAt: "2026-11-16T04:00:00Z",
    updatedAt: "2026-11-16T04:00:00Z",
    ...extra,
  }) as ServiceLog;
const oil = task("oil", "Engine Oil Change"),
  gear = task("gear", "Gear Oil Change");

const data = vi.hoisted(() => ({
  isApp: false,
  bikes: [] as unknown[],
  schedules: [] as { motorcycleId: string }[],
  items: [] as { status: string }[],
  logs: [] as unknown[],
  readings: [] as unknown[],
  fuel: [] as unknown[],
  visits: [] as unknown[],
  removed: [] as unknown[],
}));
vi.mock("./api", () => ({
  isApp: false,
  request: async (path: string) =>
    path === "/dashboard"
      ? {
          overdue: data.items.filter((i) => i.status === "OVERDUE"),
          dueSoon: data.items.filter((i) => i.status === "DUE_SOON"),
          upcoming: data.items.filter((i) => i.status === "UPCOMING"),
        }
      : path === "/history"
        ? {
            removedBikes: data.removed,
            serviceLogs: data.logs,
            readings: data.readings,
            fuel: data.fuel,
            visits: data.visits,
          }
        : { email: "owner@example.test" },
  all: async (path: string) =>
    path === "/motorcycles"
      ? data.bikes
      : data.schedules.filter((s) => path.includes("/" + s.motorcycleId + "/")),
}));
let phone = true,
  at = "";
const read = (mileage: number, daysAgo: number, motorcycleId = "a") => ({
  id: "r" + mileage,
  motorcycleId,
  mileage,
  dateRead: addDays(today(), -daysAgo),
  source: "STANDALONE",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
});
beforeEach(() => {
  phone = true;
  localStorage.clear();
  Object.assign(data, {
    bikes: [bike("a", "Click"), bike("b", "NMAX", 38200)],
    schedules: [oil, gear, task("other", "Air Filter", "b")],
    items: [item(oil, 1240), item(gear, 3000)],
    logs: [log("l1")],
    visits: [],
    readings: [read(14250, 0)],
    fuel: [],
    removed: [],
  });
  vi.stubGlobal("matchMedia", () => ({
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function Where() {
  const { pathname } = useLocation();
  useEffect(() => {
    at = pathname;
  }, [pathname]);
  return null;
}
function visit(path: string) {
  cleanup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const chosen = async () =>
  (
    await screen.findAllByRole("button", {
      name: /^Bike: /,
      // Behind an open sheet too.
      hidden: true,
    })
  )[0].getAttribute("aria-label");

it.each([
  ["/", "/home"],
  ["/sign-in", "/home"],
  ["/sign-up", "/home"],
  ["/welcome", "/home"],
  ["/profile-setup", "/home"],
  ["/dashboard", "/home"],
  ["/bikes", "/settings/bikes"],
  ["/bikes/new", "/settings/bikes/new"],
  ["/bikes/b", "/maintenance", "NMAX"],
  ["/bikes/b/edit", "/settings/bikes/b"],
  ["/bikes/b/schedules/new", "/maintenance/tasks/new", "NMAX"],
  ["/bikes/b/schedules/other/edit", "/maintenance/tasks/other"],
  ["/bikes/gone", "/maintenance", "Click"],
  ["/bikes/gone/edit", "/settings/bikes"],
  ["/history", "/maintenance/history"],
  ["/settings/preferences", "/settings/appearance"],
  ["/settings/privacy", "/settings/data"],
  ["/settings/server", "/settings/sync"],
  ["/settings/reminders", "/settings/reminders"],
])("%s now leads to %s", async (from, to, name?: string) => {
  visit(from);
  await waitFor(() => expect(at).toBe(to));
  if (name) expect(await chosen()).toContain(name);
  if (from.includes("gone"))
    expect(await screen.findAllByText("That bike was removed.")).not.toEqual(
      [],
    );
});

it("remembers the chosen bike", async () => {
  visit("/home");
  fireEvent.click(
    (await screen.findAllByRole("button", { name: /^Bike: Click/ }))[0],
  );
  fireEvent.click(await screen.findByRole("button", { name: /NMAX/ }));
  await waitFor(async () => expect(await chosen()).toContain("NMAX"));
  visit("/maintenance");
  expect(await chosen()).toContain("NMAX");
  expect(await screen.findByText("Air Filter")).toBeTruthy();
});

it("Home: one overdue task", async () => {
  data.items = [item(gear, -150), item(oil, 150)];
  visit("/home");
  expect(await screen.findByText("150 km over")).toBeTruthy();
  expect(screen.getByText("Was due at 14,100 km")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Engine Oil Change/ })).toBeTruthy();
});
it("Home: several overdue tasks, worst first", async () => {
  data.items = [
    item(oil, -100),
    item(gear, -900),
    item(task("x", "Brakes"), null, -5),
  ];
  visit("/home");
  expect(await screen.findByText("3 overdue")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Gear Oil Change" })).toBeTruthy();
  expect(screen.getByText("5 days over")).toBeTruthy();
});
it("Home: due soon by either limit", async () => {
  data.items = [item(oil, 60000 - 14250, 5)];
  visit("/home");
  expect(await screen.findByText("5 days left")).toBeTruthy();
  expect(screen.getByText(/whichever comes first/)).toBeTruthy();
});
it("Home: does not claim when a reading from an earlier version was made", async () => {
  data.readings = [{ ...read(14250, 0), source: "IMPORTED" }];
  visit("/home");
  expect(await screen.findByText("Date of reading unknown")).toBeTruthy();
  expect(screen.queryByText("Read today")).toBeNull();
});
it("Home: next is what comes up soonest, not what has the smallest share left", async () => {
  data.items = [
    item({ ...task("spark", "Spark Plug"), intervalMileage: 10000 }, 1791),
    item({ ...oil, intervalMileage: 1700 }, 652),
  ];
  visit("/home");
  expect(await screen.findByText(/652 km left, at/)).toBeTruthy();
  cleanup();
  data.items.push(item(task("lto", "Registration"), null, 17));
  visit("/home");
  expect(await screen.findByText(/17 days left/)).toBeTruthy();
});
it("Log service: lists tasks by what is left, not by the share of it", async () => {
  const names = [
      "Spark Plug",
      "Brake Fluid",
      "Oil",
      "Registration",
      "Gear Oil",
    ],
    tasks = names.map((n) => task(n, n));
  data.schedules = tasks;
  data.items = [
    { ...item(tasks[0], 1791), intervalMileage: 10000 },
    item(tasks[1], null, 317),
    { ...item(tasks[2], 652), intervalMileage: 1700 },
    item(tasks[3], null, 196),
    item(tasks[4], -20),
  ];
  visit("/home");
  fireEvent.click(await screen.findByRole("button", { name: "Service" }));
  const list = await screen.findByRole("group", { name: "What was done?" });
  await waitFor(() =>
    expect(
      within(list)
        .getAllByRole("checkbox")
        .map((c) => c.closest("label")!.textContent),
    ).toEqual([
      "Gear Oil20 km over",
      "Oil652 km left",
      "Spark Plug1,791 km left",
      "Registration196 days left",
      "Brake Fluid317 days left",
    ]),
  );
});
it("Home: nothing due", async () => {
  visit("/home");
  expect(
    await screen.findByRole("heading", { name: "Nothing due" }),
  ).toBeTruthy();
  expect(screen.getByText(/1,240 km left, at 15,490 km/)).toBeTruthy();
});
it("Home: an old reading makes distances doubtful, but not dates", async () => {
  data.readings = [read(14250, 23)];
  data.items = [item(oil, 150)];
  visit("/home");
  expect(await screen.findByText("Distances may be behind.")).toBeTruthy();
  expect(screen.getByText("Read 23 days ago")).toBeTruthy();
  expect(await screen.findByText(/Based on the reading from/)).toBeTruthy();
  data.items = [item(oil, null, 5)];
  visit("/home");
  expect(await screen.findByText("5 days left")).toBeTruthy();
  expect(screen.queryByText(/Based on the reading from/)).toBeNull();
});
it("Home: no services yet", async () => {
  data.logs = [];
  visit("/home");
  expect(await screen.findByText(/Counting from 9,000 km/)).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Add a past service" }),
  ).toBeTruthy();
});
it("Home: no bikes", async () => {
  data.bikes = [];
  visit("/home");
  expect(await screen.findByRole("link", { name: "Add bike" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Service" })).toBeNull();
});
it("Home: another bike that needs attention", async () => {
  data.items.push({
    ...item(task("other", "Air Filter", "b"), -10),
  });
  visit("/home");
  const [other] = await screen.findAllByRole("button", {
    name: /NMAX.*1 overdue/,
  });
  fireEvent.click(other);
  await waitFor(async () => expect(await chosen()).toContain("NMAX"));
});

it("History: finds by date beyond what is listed, and keeps removed bikes", async () => {
  data.bikes = [bike("a", "Click")];
  data.removed = [bike("gone", "Old Wave")];
  data.logs = [
    ...Array.from({ length: 80 }, (_, i) =>
      log("n" + i, { dateOfService: addDays("2026-06-01", i) }),
    ),
    log("old", { dateOfService: "2024-02-03", notes: "First oil" }),
    log("theirs", { motorcycleId: "gone", dateOfService: "2023-05-05" }),
  ];
  visit("/maintenance/history");
  await screen.findByText("2026");
  expect(screen.queryByText("2024")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  fireEvent.change(screen.getByLabelText("To"), {
    target: { value: "2024-12-31" },
  });
  expect(await screen.findByText("2024")).toBeTruthy();
  expect(screen.queryByText("2023")).toBeNull();
  // Radix needs a pointer; a removed bike as the only choice shows the same list.
  data.bikes = [];
  data.logs = data.logs.slice(-1);
  visit("/maintenance/history");
  const row = (await screen.findByText(/ · Old Wave \(removed\)/)).closest(
    "li",
  )!;
  fireEvent.click(within(row).getByRole("button"));
  await waitFor(() => expect(at).toBe("/maintenance/history/theirs"));
  expect(await screen.findByText("Old Wave (removed)")).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: /Engine Oil Change/ }),
  ).toBeNull();
});
it("History: tags a task logged twice in one visit", async () => {
  data.logs = [log("1"), log("2")];
  visit("/maintenance/history");
  expect(await screen.findAllByText("logged twice")).toHaveLength(1);
});
it("lists tasks by status, and paused ones apart", async () => {
  phone = false;
  data.schedules = [
    oil,
    gear,
    { ...task("p", "Coolant Flush"), isActive: false } as Schedule,
  ];
  data.items = [item(gear, -150), item(oil, 1240)];
  visit("/maintenance");
  expect(await screen.findByText("1 overdue")).toBeTruthy();
  expect(screen.getByText("1 paused")).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "Gear Oil Change" }));
  await waitFor(() => expect(at).toBe("/maintenance/tasks/gear"));
  expect(
    await screen.findByRole("button", { name: "Log this service" }),
  ).toBeTruthy();
});

it("Fuel & costs: adds up fuel and services, and measures between full tanks", async () => {
  const fill = (
    id: string,
    km: number,
    daysAgo: number,
    paid: number | null,
  ) => ({
    id,
    motorcycleId: "a",
    mileage: km,
    dateFilled: addDays(today(), -daysAgo),
    litres: 4,
    paid,
    fullTank: true,
    missedBefore: false,
    notes: null,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  });
  data.fuel = [fill("f1", 14000, 1, 250.1), fill("f2", 14200, 0, null)];
  data.logs = [log("l", { cost: 100.2, dateOfService: today() })];
  visit("/costs");
  expect(await screen.findByText("50.0 km/L")).toBeTruthy();
  expect(screen.getByText("Average of 1 full tank")).toBeTruthy();
  expect(screen.getByText("Needs a full tank before this one")).toBeTruthy();
  expect(
    screen.getByText(/₱350.30 in these 12 months. 1 entry has no cost./),
  ).toBeTruthy();
});
