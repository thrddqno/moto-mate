// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Status, ErrorState } from "./ui";
import { money } from "./format";
import { request, resetCsrf } from "./api";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrf();
});
it("distinguishes missing cost from zero", () => {
  expect(money(null)).toBe("Not recorded");
  expect(money(0)).toContain("0.00");
});
it.each([
  ["OVERDUE", "Overdue"],
  ["DUE_SOON", "Due soon"],
  ["UPCOMING", "On track"],
  ["PAUSED", "Paused"],
])("renders API status %s", (value, label) => {
  render(<Status value={value} />);
  expect(screen.getByText(label)).toBeTruthy();
});
it("offers retry", () => {
  const retry = vi.fn();
  render(<ErrorState error={new Error("Unavailable")} retry={retry} />);
  screen.getByRole("button").click();
  expect(retry).toHaveBeenCalledOnce();
});
it("restores session with cookie credentials", async () => {
  const f = vi
    .fn()
    .mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    });
  vi.stubGlobal("fetch", f);
  await request("/auth/session");
  expect(f.mock.calls[0][1].credentials).toBe("include");
});
it("sends CSRF on writes", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { token: "test" } }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: null }),
    });
  vi.stubGlobal("fetch", f);
  await request("/auth/logout", "POST");
  expect(f.mock.calls[1][1].headers["X-XSRF-TOKEN"]).toBe("test");
});
it("formats overdue values without negative remaining wording", async () => {
  const { remainder } = await import("./display");
  expect(remainder(-717, "days")).toBe("717 days overdue");
  expect(remainder(2839, "km")).toBe("2,839 km left");
});
it("derives and clamps bar length", async () => {
  const { used } = await import("./display");
  expect(used(250, 1000)).toBe(0.75);
  expect(used(-200, 1000)).toBe(1);
  expect(used(1200, 1000)).toBe(0);
  expect(used(2, 0)).toBe(0);
});
it("groups visits by date, bike and odometer without deduplicating records", async () => {
  const { groupVisits } = await import("./display");
  const rows = [
    {
      id: "a",
      motorcycleId: "b",
      dateOfService: "2026-11-13",
      mileageAtService: 7161,
    },
    {
      id: "b",
      motorcycleId: "b",
      dateOfService: "2026-11-13",
      mileageAtService: 7161,
    },
    {
      id: "c",
      motorcycleId: "c",
      dateOfService: "2026-11-13",
      mileageAtService: 7161,
    },
  ];
  expect(
    groupVisits(rows as import("./types").ServiceLog[]).map((g) => g.length),
  ).toEqual([2, 1]);
});
it("collapses the entirely missing cost column", async () => {
  const { HistoryTable } = await import("./visuals");
  render(
    <HistoryTable
      logs={[
        {
          id: "a",
          motorcycleId: "b",
          templateName: "Oil",
          dateOfService: "2026-11-13",
          mileageAtService: 7161,
          cost: null,
          notes: null,
        } as import("./types").ServiceLog,
      ]}
      bikes={[]}
    />,
  );
  expect(screen.queryByRole("columnheader", { name: "Cost" })).toBeNull();
  expect(
    screen.getByText("No costs recorded yet. Add cost when logging."),
  ).toBeTruthy();
  expect(screen.queryByText("Not recorded")).toBeNull();
});
