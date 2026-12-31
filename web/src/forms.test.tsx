// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast, Toaster } from "sonner";
import { FuelForm, OdometerForm, ServiceForm } from "./forms";
import { today } from "./format";
import type { Motorcycle, OdometerReading, ServiceLog } from "./types";

const { server, puts } = vi.hoisted(() => ({
  server: {
    schedules: [] as object[],
    readings: [] as object[],
    answers: [] as (Error | object)[],
  },
  puts: [] as [string, string, unknown][],
}));
vi.mock("./api", () => ({
  isApp: false,
  all: async (path: string) =>
    path.endsWith("/schedules") ? server.schedules : [],
  request: async (path: string, method = "GET", body?: unknown) => {
    if (path === "/dashboard")
      return { overdue: [], dueSoon: [], upcoming: [] };
    if (method === "GET")
      return {
        removedBikes: [],
        serviceLogs: [],
        readings: server.readings,
        fuel: [],
        visits: [],
      };
    puts.push([path, method, body]);
    const answer = server.answers.shift() ?? {};
    if (answer instanceof Error) throw answer;
    return answer;
  },
}));
const bike = { id: "b", name: "Click", currentMileage: 142500 } as Motorcycle;
const wrong: OdometerReading = {
  id: "wrong",
  motorcycleId: "b",
  mileage: 142500,
  dateRead: "2026-01-02",
  source: "STANDALONE",
  createdAt: "2026-01-02T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};
const conflict = () =>
  Object.assign(new Error("This entry was deleted on another device"), {
    status: 409,
  });
const edit = vi.fn(),
  close = vi.fn();
function show(reading?: OdometerReading) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OdometerForm
        bikes={[bike]}
        bikeId="b"
        reading={reading}
        edit={edit}
        close={close}
      />
    </QueryClientProvider>,
  );
}
const type = (km: string) =>
  fireEvent.change(screen.getByLabelText("Odometer (km)"), {
    target: { value: km },
  });
async function press(name: string | RegExp) {
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name }));
}
beforeEach(() => {
  localStorage.clear();
  toast.dismiss();
  puts.length = 0;
  server.readings = [wrong];
  server.answers = [];
  edit.mockReset();
  close.mockReset();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("asks about a lower reading first, and offers to fix the earlier one", async () => {
  show();
  type("14250");
  await press("Save odometer");
  await screen.findByText(/lower than your earlier reading/);
  expect(puts).toEqual([]);
  await press(/Fix the .* reading/);
  expect(edit).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "mileage", reading: wrong }),
  );
});
it("saves an unusual reading once confirmed, always under one ID", async () => {
  server.answers = [new Error("Could not connect")];
  show();
  type("14250");
  await press("Save odometer");
  await press("Save it anyway");
  await press("Retry");
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(puts).toHaveLength(2);
  expect(puts[0]).toEqual(puts[1]);
  expect(puts[0][2]).toEqual({ mileage: 14250, dateRead: today() });
});
it("keeps the form when the entry was deleted elsewhere, and restores it only when asked", async () => {
  server.answers = [conflict()];
  show(wrong);
  type("14250");
  await press("Save reading");
  await screen.findByText("Deleted on another device");
  expect(close).not.toHaveBeenCalled();
  await press("Restore with my changes");
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(puts[0][0]).toContain("base=2026-01-02");
  expect(puts[0][0]).not.toContain("force");
  expect(puts[1][0]).toContain("force=true");
});
it("asks again before deleting an entry changed elsewhere", async () => {
  server.answers = [conflict()];
  show(wrong);
  await press("Delete");
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await screen.findByText("Changed on another device");
  await press("Keep it");
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(puts.map((p) => p[1])).toEqual(["DELETE"]);
});

const nmax = { id: "n", name: "NMAX", currentMileage: 38000 } as Motorcycle;
function showFuel(bikeId = "b") {
  cleanup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FuelForm
        bikes={[bike, nmax]}
        bikeId={bikeId}
        edit={edit}
        close={close}
      />
      <Toaster />
    </QueryClientProvider>,
  );
}
const value = (label: string) =>
  (screen.getByLabelText(label) as HTMLInputElement).value;
const enter = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("restores an unfinished form, and saves it under the same ID", async () => {
  server.readings = [];
  server.answers = [new Error("Could not connect")];
  showFuel();
  enter("Odometer (km)", "142600");
  enter("Litres", "3.456");
  fireEvent.click(screen.getByRole("switch", { name: "Full tank" }));
  await press("Save fuel");
  await screen.findByText(/Could not connect/);
  // The app is stopped, and opened again.
  showFuel();
  expect(screen.getByText(/Unfinished from/)).toBeTruthy();
  expect([value("Odometer (km)"), value("Litres")]).toEqual([
    "142600",
    "3.456",
  ]);
  await press("Save fuel");
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(puts).toHaveLength(2);
  expect(puts[0][0]).toBe(puts[1][0]);
  expect(puts[1][2]).toMatchObject({
    mileage: 142600,
    litres: 3.456,
    fullTank: false,
    missedBefore: false,
  });
  showFuel();
  expect(screen.queryByText(/Unfinished from/)).toBeNull();
  expect(value("Litres")).toBe("");
});
it("keeps a draft for each bike, and forgets one on starting over", async () => {
  showFuel();
  enter("Litres", "4");
  showFuel("n");
  expect(value("Litres")).toBe("");
  showFuel();
  await press("Start over");
  expect(edit).toHaveBeenCalledWith({ kind: "fuel", bike: "b" });
  showFuel();
  expect(value("Litres")).toBe("");
});
it("undoes what was just saved, and only that version", async () => {
  server.readings = [];
  server.answers = [{ id: "x", updatedAt: "2026-12-31T01:02:03.456Z" }];
  showFuel();
  enter("Odometer (km)", "142600");
  enter("Litres", "4");
  await press("Save fuel");
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await waitFor(() => expect(puts).toHaveLength(2));
  expect(puts[1][1]).toBe("DELETE");
  expect(decodeURIComponent(puts[1][0])).toContain(
    "base=2026-12-31T01:02:03.456Z",
  );
});

function showService(props: Partial<Parameters<typeof ServiceForm>[0]> = {}) {
  cleanup();
  server.readings = [];
  server.schedules = ["Air Filter", "Gear Oil"].map((templateName) => ({
    id: templateName,
    templateName,
    isActive: true,
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ServiceForm
        bikes={[bike, nmax]}
        bikeId="b"
        edit={edit}
        close={close}
        {...props}
      />
      <Toaster />
    </QueryClientProvider>,
  );
}
const uuid = expect.stringMatching(/^[0-9a-f-]{36}$/);
it("logs several tasks and other work as one visit, also after a restart", async () => {
  showService({ scheduleIds: ["Gear Oil"] });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Air Filter" }));
  enter("Odometer (km)", "142600");
  enter("Other work", "Puncture repair");
  enter("Total cost (₱)", "900");
  showService();
  await screen.findByText(/Unfinished from/);
  const costs = screen.getAllByLabelText("Cost (₱)");
  expect(costs).toHaveLength(3);
  fireEvent.change(costs[0], { target: { value: "700" } });
  await screen.findByText("₱200.00 not itemised");
  await press("Save 3 services");
  await screen.findByText("3 services logged");
  const [path, , body] = puts[0];
  expect(path).toContain("/motorcycles/b/visits/");
  expect(body).toEqual({
    dateOfService: today(),
    mileage: 142600,
    total: 900,
    notes: undefined,
    services: [
      { id: uuid, scheduleId: "Air Filter", cost: 700, notes: undefined },
      { id: uuid, scheduleId: "Gear Oil", cost: undefined, notes: undefined },
    ],
    otherItems: [
      { name: "Puncture repair", cost: undefined, notes: undefined },
    ],
  });
});
it("gives a single service the total as its cost, and edits it without losing its ID", async () => {
  showService({
    visit: {
      id: "v",
      motorcycleId: "b",
      date: "2026-11-16",
      enteredAt: "2026-11-16T00:00:00Z",
      mileage: 12700,
      total: 500,
      notItemised: 0,
      notes: null,
      logs: [
        {
          id: "l",
          scheduleId: "gone",
          templateName: "Old task",
          cost: 500,
          notes: "Shell",
        } as ServiceLog,
      ],
      others: [],
      updatedAt: "2026-11-16T00:00:00Z",
    },
  });
  await screen.findByRole("checkbox", { name: "Old task (removed)" });
  enter("Total cost (₱)", "520");
  await press("Save visit");
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0][0]).toContain("/visits/v?base=2026-11-16");
  expect(puts[0][2]).toMatchObject({
    total: undefined,
    services: [{ id: "l", scheduleId: "gone", cost: 520, notes: "Shell" }],
  });
});

it("copies a refused change into a new entry, also one from before visits", async () => {
  const { draftOf, keepDraft } = await import("./drafts");
  expect(draftOf("DELETE_FUEL", {})).toBeNull();
  const copied = (type: string, body: object) => {
    const { kind, draft } = draftOf(type, body)!;
    keepDraft(kind, "b", draft);
  };
  copied("CREATE_LOG", {
    scheduleId: "Gear Oil",
    dateOfService: "2026-12-01",
    mileageAtService: 14000,
    cost: 180,
    notes: "SAE 90",
  });
  showService();
  await press("Save service");
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0][2]).toMatchObject({
    dateOfService: "2026-12-01",
    mileage: 14000,
    services: [
      { id: uuid, scheduleId: "Gear Oil", cost: 180, notes: "SAE 90" },
    ],
  });
  copied("SAVE_FUEL", {
    mileage: 142600,
    dateFilled: today(),
    litres: 4,
    fullTank: false,
    missedBefore: true,
  });
  server.readings = [];
  showFuel();
  await press("Save fuel");
  await waitFor(() => expect(puts).toHaveLength(2));
  expect(puts[1][2]).toMatchObject({
    litres: 4,
    fullTank: false,
    missedBefore: true,
  });
});
