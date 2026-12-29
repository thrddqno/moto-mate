// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import App from "./App";

const phone = vi.hoisted(() => ({
  bikes: [] as { id: string; name: string; currentMileage: number }[],
  tap: undefined as
    ((tap: { bike?: string }) => void) | undefined,
}));
vi.mock("./api", () => ({
  isApp: true,
  request: async () => ({ overdue: [], dueSoon: [], upcoming: [] }),
  all: async (path: string) => (path === "/motorcycles" ? phone.bikes : []),
}));
vi.mock("./local/app", () => ({ matchSystemBars: () => {} }));
vi.mock("./local/widget", () => ({
  onWidgetTap: async (listener: typeof phone.tap) => {
    phone.tap = listener;
    return { remove: () => {} };
  },
}));
const click = { id: "a", name: "Click", currentMileage: 1200 },
  nmax = { id: "b", name: "NMAX", currentMileage: 9000 };
beforeEach(() => {
  phone.tap = undefined;
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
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
async function tapWidget(
  bikes: typeof phone.bikes,
  bike?: string,
  action = "Update mileage",
) {
  phone.bikes = bikes;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/nowhere"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await vi.waitFor(() => expect(phone.tap).toBeTruthy());
  act(() => phone.tap!({ bike }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: action }));
}
const odometer = async () =>
  ((await screen.findByLabelText("Odometer (km)")) as HTMLInputElement).value;

it("opens the form for the widget's bike", async () => {
  await tapWidget([click, nmax], "b");
  expect(await odometer()).toBe("9000");
});
it("logs a service when that is picked", async () => {
  await tapWidget([click, nmax], "b", "Log service");
  expect(await screen.findByLabelText("Service date")).toBeTruthy();
});
it("asks which bike when the widget has none", async () => {
  await tapWidget([click, nmax]);
  fireEvent.click(await screen.findByRole("button", { name: /NMAX/ }));
  expect(await odometer()).toBe("9000");
});
it("asks again when the widget's bike was deleted", async () => {
  await tapWidget([click, nmax], "gone");
  expect(await screen.findByText("Which bike?")).toBeTruthy();
});
it("does not ask when there is only one bike", async () => {
  await tapWidget([click]);
  expect(await odometer()).toBe("1200");
});
it("offers to add a bike when there are none", async () => {
  await tapWidget([]);
  expect(await screen.findByText("No bikes yet.")).toBeTruthy();
});
