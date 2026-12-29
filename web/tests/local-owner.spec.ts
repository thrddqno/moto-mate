import { test, expect } from "@playwright/test";
test("opens locally without sign-in, redirects obsolete login URL and has no logout", async ({
  page,
}) => {
  let authWrites = 0;
  await page.route("**/api/v1/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p.includes("/auth/") && r.request().method() === "POST") authWrites++;
    let data: unknown = { content: [], hasMore: false };
    if (p.endsWith("/auth/session")) data = { email: "owner@example.test" };
    if (p.endsWith("/dashboard"))
      data = {
        totalBikes: 0,
        totalActiveSchedules: 0,
        overdue: [],
        dueSoon: [],
        upcoming: [],
      };
    if (p.endsWith("/users/me"))
      data = {
        email: "owner@example.test",
        displayName: "Fixture owner",
        reminderThresholdDays: 7,
        reminderThresholdPercent: 10,
      };
    return r.fulfill({ json: { success: true, data } });
  });
  await page.goto("http://127.0.0.1:5174/sign-in");
  await expect(page).toHaveURL("http://127.0.0.1:5174/dashboard");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Display preferences", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  expect(authWrites).toBe(0);
});
test("owner bootstrap failure retries without presenting login", async ({
  page,
}) => {
  let attempts = 0;
  await page.route("**/api/v1/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p.endsWith("/auth/session")) {
      attempts++;
      return r.fulfill({
        status: attempts === 1 ? 503 : 200,
        json: {
          success: attempts !== 1,
          message: "Owner unavailable",
          data: { email: "owner@example.test" },
        },
      });
    }
    return r.fulfill({
      json: {
        success: true,
        data: p.endsWith("/dashboard")
          ? {
              totalBikes: 0,
              totalActiveSchedules: 0,
              overdue: [],
              dueSoon: [],
              upcoming: [],
            }
          : { content: [], hasMore: false },
      },
    });
  });
  await page.goto("http://127.0.0.1:5174/dashboard");
  await expect(page.getByRole("alert")).toContainText("Owner unavailable");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});
