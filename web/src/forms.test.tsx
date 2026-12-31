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
import { FuelForm, OdometerForm } from "./forms";
import { today } from "./format";
import type { Motorcycle, OdometerReading } from "./types";

const { server, puts } = vi.hoisted(() => ({
  server: { readings: [] as object[], answers: [] as (Error | object)[] },
  puts: [] as [string, string, unknown][],
}));
vi.mock("./api", () => ({
  isApp: false,
  all: async () => [],
  request: async (path: string, method = "GET", body?: unknown) => {
    if (method === "GET")
      return {
        removedBikes: [],
        serviceLogs: [],
        readings: server.readings,
        fuel: [],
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
