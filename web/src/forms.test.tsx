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
import { OdometerForm } from "./forms";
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
      return { removedBikes: [], serviceLogs: [], readings: server.readings };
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
  puts.length = 0;
  server.readings = [wrong];
  server.answers = [];
  edit.mockReset();
  close.mockReset();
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
  await press("Update odometer");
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
  await press("Update odometer");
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
