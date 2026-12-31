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
  const { leftText } = await import("./display");
  expect(leftText({ left: -717, unit: "days" })).toBe("717 days over");
  expect(leftText({ left: 2839, unit: "km" })).toBe("2,839 km left");
  expect(leftText({ left: 1, unit: "days" })).toBe("1 day left");
  expect(leftText({ left: 0, unit: "km" })).toBe("Due now");
  expect(leftText({ left: 0, unit: "days" })).toBe("Due today");
});
it("derives and clamps bar length", async () => {
  const { used } = await import("./display");
  expect(used(250, 1000)).toBe(0.75);
  expect(used(-200, 1000)).toBe(1);
  expect(used(1200, 1000)).toBe(0);
  expect(used(2, 0)).toBe(0);
});
it("shows visits with their services, other work and what is not itemised", async () => {
  const { visitsOf, workText } = await import("./display");
  const log = (id: string, extra: object) => ({
      id,
      motorcycleId: "b",
      templateName: "Task " + id,
      dateOfService: "2026-11-13",
      mileageAtService: 7161,
      cost: null,
      ...extra,
    }),
    visit = {
      id: "v",
      motorcycleId: "b",
      dateOfService: "2026-12-01",
      total: 900.3,
      otherItems: [{ name: "Puncture", cost: 150.1, notes: null }],
    };
  const found = visitsOf({
    visits: [visit],
    serviceLogs: [
      log("1", { visitId: "v", cost: 550.1 }),
      // From before visits: grouped by bike, date and odometer, and none dropped.
      log("2", { cost: 100 }),
      log("3", { cost: 50 }),
      log("4", { motorcycleId: "c" }),
    ],
  } as unknown as Parameters<typeof visitsOf>[0]);
  expect(found.map((v) => [v.id, v.total, v.notItemised])).toEqual([
    ["v", 900.3, 200.1],
    ["2", 150, 0],
    ["4", null, 0],
  ]);
  expect(workText(found[0])).toBe("Task 1, Puncture");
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
  await expect(request("/users/me", "PUT", {})).rejects.toThrow("reach the server");
  vi.stubGlobal("fetch", server);
  expect(await request("/users/me", "PUT", {})).toBe("saved");
});
