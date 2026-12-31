// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Status, ErrorState } from "./ui";
import { money } from "./format";
import { request } from "./api";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
  const f = vi.fn().mockResolvedValue({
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
it("uses a ledger header, shows every record and tags duplicates", async () => {
  const { HistoryTable } = await import("./visuals");
  const base = {
    motorcycleId: "b",
    mileageAtService: 100,
    cost: 0,
    notes: null,
    templateName: "Duplicate task",
  };
  const rows = [
    { ...base, id: "1", dateOfService: "2026-12-13" },
    { ...base, id: "2", dateOfService: "2026-12-13" },
    { ...base, id: "3", dateOfService: "2026-11-13" },
    { ...base, id: "4", dateOfService: "2026-11-13" },
  ] as import("./types").ServiceLog[];
  render(<HistoryTable logs={rows} bikes={[]} />);
  expect(screen.getAllByRole("columnheader", { name: "Cost" })).toHaveLength(1);
  expect(screen.getAllByText("Duplicate task")).toHaveLength(4);
  expect(screen.getAllByText("logged twice")).toHaveLength(2);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
it("ledger adds year dividers and conditional Bike/Cost columns", async () => {
  const { HistoryTable } = await import("./HistoryLedger");
  const logs = [
    {
      id: "x",
      motorcycleId: "b",
      templateName: "Service",
      dateOfService: "2026-01-02",
      mileageAtService: 100,
      cost: 0,
    },
    {
      id: "y",
      motorcycleId: "b",
      templateName: "Other",
      dateOfService: "2025-12-02",
      mileageAtService: 50,
      cost: null,
    },
  ] as import("./types").ServiceLog[];
  render(
    <HistoryTable
      logs={logs}
      bikes={
        [
          { id: "b", name: "Bike B" },
          { id: "c", name: "Bike C" },
        ] as import("./types").Motorcycle[]
      }
    />,
  );
  expect(screen.getByRole("columnheader", { name: "Bike" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Cost" })).toBeTruthy();
  expect(screen.getByText("2026")).toBeTruthy();
  expect(screen.getByText("2025")).toBeTruthy();
  expect(screen.getAllByText("Service")).toHaveLength(1);
});

/** Checks tokens as the server does: the header must match the cookie, and each write changes the cookie. */
const csrfServer = () => {
  let cookie = "",
    issued = 0;
  return vi.fn(async (path: string, init: RequestInit) => {
    const reply = (status: number, data?: unknown) => ({
      ok: status < 400,
      status,
      json: async () => ({
        success: status < 400,
        data,
        message: status < 400 ? "" : "Access denied",
      }),
    });
    await Promise.resolve();
    if (path.endsWith("/auth/csrf"))
      return reply(200, { token: (cookie ||= "t" + ++issued) });
    const sent = (init.headers as Record<string, string>)["X-XSRF-TOKEN"];
    if (sent !== cookie) return reply(403);
    cookie = "";
    return reply(200, "saved");
  });
};
it("saves three times in a row without reloading", async () => {
  vi.stubGlobal("fetch", csrfServer());
  for (const km of [1000, 1100, 1200])
    expect(await request("/motorcycles/b/mileage", "PATCH", { km })).toBe(
      "saved",
    );
});
it("shares one token request between writes made together", async () => {
  const server = csrfServer();
  vi.stubGlobal("fetch", server);
  await Promise.allSettled([
    request("/users/me", "PUT", {}),
    request("/users/me", "PUT", {}),
  ]);
  expect(
    server.mock.calls.filter(([path]) => path.endsWith("/auth/csrf")),
  ).toHaveLength(1);
});
it("tries again for a token after failing to get one", async () => {
  const server = csrfServer();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")));
  await expect(request("/users/me", "PUT", {})).rejects.toThrow("offline");
  vi.stubGlobal("fetch", server);
  expect(await request("/users/me", "PUT", {})).toBe("saved");
});
it("takes the last service by its date, not by when it was entered", async () => {
  const { lastServiceDate } = await import("./display");
  const logs = [
    { motorcycleId: "b", dateOfService: "2025-01-05" },
    { motorcycleId: "b", dateOfService: "2026-06-14" },
    { motorcycleId: "other", dateOfService: "2026-12-01" },
  ] as import("./types").ServiceLog[];
  expect(lastServiceDate(logs, "b")).toBe("2026-06-14");
  expect(lastServiceDate(logs, "none")).toBeUndefined();
});
