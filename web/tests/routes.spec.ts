import { test, expect } from "@playwright/test";
for (const width of [1440, 1280, 360])
  for (const theme of ["dark", "light"])
    test("routes " + width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.route("**/api/v1/**", (route) => {
        const p = new URL(route.request().url()).pathname;
        let data: unknown = { content: [], hasMore: false, nextCursor: null };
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
            displayName: "Test owner",
            reminderThresholdDays: 7,
            reminderThresholdPercent: 10,
          };
        return route.fulfill({ json: { success: true, data } });
      });
      for (const path of [
        "/dashboard",
        "/bikes",
        "/history",
        "/settings",
        "/missing",
        "/bikes/new",
      ]) {
        await page.goto("http://127.0.0.1:5174" + path);
        await expect(page.locator("h1")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBeTruthy();
      }
    });
test("both remainders, interval switching and mileage confirmation", async ({
  page,
}) => {
  const bike = { id: "test-bike", name: "Workshop bike", currentMileage: 5000 },
    schedule = {
      id: "test-task",
      motorcycleId: bike.id,
      templateId: "template",
      templateName: "Oil change",
      intervalType: "BOTH",
      intervalMileage: 2000,
      intervalDays: 90,
      isActive: true,
    };
  let writes = 0;
  await page.route("**/api/v1/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    let data: unknown = { content: [], hasMore: false };
    if (r.request().method() !== "GET") writes++;
    if (p.endsWith("/csrf")) data = { token: "synthetic" };
    else if (p.endsWith("/auth/session"))
      data = { email: "owner@example.test" };
    else if (p.endsWith("/motorcycles"))
      data = { content: [bike], hasMore: false };
    else if (p.endsWith("/dashboard"))
      data = {
        totalBikes: 1,
        totalActiveSchedules: 1,
        overdue: [],
        dueSoon: [
          {
            ...schedule,
            scheduleId: schedule.id,
            motorcycleId: bike.id,
            motorcycleName: bike.name,
            status: "DUE_SOON",
            milesRemaining: 400,
            daysRemaining: 3,
          },
        ],
        upcoming: [],
      };
    else if (p.endsWith("/detail"))
      data = {
        ...bike,
        schedules: [schedule],
        recentServiceLogs: [],
        overdueCount: 0,
        dueSoonCount: 1,
      };
    return r.fulfill({ json: { success: true, data } });
  });
  await page.goto("http://127.0.0.1:5174/dashboard");
  await expect(page.getByText("400 km left")).toBeVisible();
  await expect(page.getByText("3 days left").last()).toBeVisible();
  await page
    .getByRole("button", { name: "Update mileage", exact: true })
    .first()
    .click();
  await page.getByLabel("Odometer (km)").fill("4000");
  await page.getByRole("button", { name: "Update mileage" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Save lower reading", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(writes).toBe(1);
  await page.goto("http://127.0.0.1:5174/bikes/test-bike/schedules/new");
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: /whichever is first/ }).click();
  await expect(page.getByLabel("Every (km)")).toBeVisible();
  await expect(page.getByLabel("Every (days)")).toBeVisible();
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: "Time", exact: true }).click();
  await expect(page.getByLabel("Every (km)")).toHaveCount(0);
});
