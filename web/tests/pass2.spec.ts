import { test, expect, type Page } from "@playwright/test";
const base = "http://127.0.0.1:5174";
const bike = {
  id: "fixture-bike",
  name: "Workshop 150",
  make: "Example",
  model: "Roadster",
  year: 2022,
  currentMileage: 7161,
  licensePlate: "TEST 123",
  updatedAt: "2026-12-12T04:00:00Z",
};
const names = [
  "Brake fluid change",
  "Oil change",
  "Air filter replacement",
  "Chain adjustment",
  "Spark plug",
  "Tire inspection",
  "Valve clearance",
  "Coolant check",
  "Lighting inspection",
  "Registration",
];
const items = names.map((templateName, i) => ({
  scheduleId: "s" + i,
  motorcycleId: bike.id,
  motorcycleName: bike.name,
  templateName,
  templateId: "t" + i,
  intervalMileage: i % 3 ? 3000 : null,
  intervalDays: i % 3 === 0 ? 365 : i % 3 === 1 ? 90 : null,
  nextDueMileage: i % 3 ? 10000 : null,
  nextDueDate: i % 3 === 0 ? "2024-12-26" : i % 3 === 1 ? "2026-12-20" : null,
  status: i < 2 ? "OVERDUE" : i < 5 ? "DUE_SOON" : "UPCOMING",
  milesRemaining: i % 3 ? (i === 1 ? -161 : 2839) : null,
  daysRemaining: i % 3 === 0 ? (i === 0 ? -717 : 180) : i % 3 === 1 ? 7 : null,
}));
const schedules = items.map((i) => ({
  ...i,
  id: i.scheduleId,
  intervalType:
    i.intervalMileage && i.intervalDays
      ? "BOTH"
      : i.intervalMileage
        ? "MILEAGE"
        : "DATE",
  isActive: true,
}));
const logs = Array.from({ length: 18 }, (_, i) => ({
  id: "l" + i,
  motorcycleId: bike.id,
  scheduleId: "s" + (i % 10),
  templateName: i < 2 ? "Air Filter Replacement" : names[i % 10],
  dateOfService:
    i < 5
      ? "2026-11-13"
      : "2026-" +
        String(Math.max(1, 12 - Math.floor(i / 2))).padStart(2, "0") +
        "-10",
  mileageAtService: i < 5 ? 7161 : 7000 - i * 200,
  cost: null,
  notes: null,
}));
async function mock(page: Page) {
  await page.route("**/api/v1/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    let data: unknown = { content: [], hasMore: false, nextCursor: null };
    if (p.endsWith("/auth/session")) data = { email: "owner@example.test" };
    else if (p.endsWith("/csrf")) data = { token: "fixture-csrf" };
    else if (p.endsWith("/motorcycles"))
      data = { content: [bike], hasMore: false };
    else if (p.endsWith("/dashboard"))
      data = {
        totalBikes: 1,
        totalActiveSchedules: 10,
        overdue: items.filter((i) => i.status === "OVERDUE"),
        dueSoon: items.filter((i) => i.status === "DUE_SOON"),
        upcoming: items.filter((i) => i.status === "UPCOMING"),
      };
    else if (p.endsWith("/detail"))
      data = {
        ...bike,
        schedules,
        recentServiceLogs: logs.slice(0, 10),
        totalSchedules: 10,
        overdueCount: 2,
        dueSoonCount: 3,
        upcomingCount: 5,
      };
    else if (p.endsWith("/schedules"))
      data = { content: schedules, hasMore: false };
    else if (p.endsWith("/service-logs"))
      data = { content: logs, hasMore: false };
    else if (p.endsWith("/templates"))
      data = {
        content: names.map((name, i) => ({
          id: "t" + i,
          name,
          category: "ENGINE",
        })),
        hasMore: false,
      };
    else if (p.endsWith("/users/me"))
      data = {
        email: "owner@example.test",
        displayName: "Fixture owner",
        reminderDigestTime: "08:00:00",
        reminderThresholdDays: 7,
        reminderThresholdPercent: 10,
      };
    return r.fulfill({ json: { success: true, data } });
  });
}
for (const [width, height] of [
  [1440, 900],
  [1280, 800],
])
  for (const theme of ["light", "dark"])
    test("screens " + width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await mock(page);
      for (const [name, path] of [
        ["dashboard", "/dashboard"],
        ["garage", "/bikes"],
        ["bike", "/bikes/" + bike.id],
        ["history", "/history"],
        ["settings", "/settings"],
      ]) {
        await page.goto(base + path);
        await expect(page.locator("h1")).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        await page.screenshot({
          path:
            "test-results/review/" + name + "-" + width + "-" + theme + ".png",
        });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBeTruthy();
        expect(
          await page
            .locator("header")
            .first()
            .evaluate((e) => e.getBoundingClientRect().height),
        ).toBeLessThan(91);
      }
    });
for (const theme of ["light", "dark"])
  test("mobile " + theme, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await mock(page);
    await page.goto(base + "/dashboard");
    await expect(page.locator("h1")).toBeVisible();
    await page.screenshot({
      path: "test-results/review/dashboard-360-" + theme + ".png",
    });
    for (const name of ["Log service", "Update mileage"]) {
      await page
        .getByRole("button", {
          name: name === "Log service" ? "Log" : name,
          exact: true,
        })
        .first()
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({
        path:
          "test-results/review/" +
          name.toLowerCase().replaceAll(" ", "-") +
          "-360-" +
          theme +
          ".png",
      });
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  });
test("confirm deletes and mileage corrections; schedule type clears fields", async ({
  page,
}) => {
  await mock(page);
  let writes = 0;
  page.on("request", (r) => {
    if (r.method() === "DELETE" || r.method() === "PATCH") writes++;
  });
  await page.goto(base + "/bikes/" + bike.id);
  await page
    .getByRole("button", { name: "Remove schedule", exact: true })
    .first()
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toBe(1);
  await page
    .getByRole("button", { name: "Update mileage", exact: true })
    .first()
    .click();
  await page.getByLabel("Odometer (km)").fill("4000");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toBe(2);
  await page.goto(base + "/bikes/" + bike.id + "/schedules/new");
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: "BOTH", exact: true }).click();
  await expect(page.getByLabel("Every (km)")).toBeVisible();
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: "DATE", exact: true }).click();
  await expect(page.getByLabel("Every (km)")).toHaveCount(0);
});
test("desktop palette and focus recovery", async ({ page }) => {
  await mock(page);
  await page.goto(base + "/dashboard");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("combobox").fill("History");
  await page.getByRole("option", { name: "History", exact: true }).click();
  await expect(page).toHaveURL(base + "/history");
  await page.getByRole("button", { name: "Log service", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Log service", exact: true }),
  ).toBeFocused();
});
test("bike removal uses AlertDialog from menu", async ({ page }) => {
  await mock(page);
  await page.goto(base + "/bikes/" + bike.id);
  await page.getByRole("button", { name: "Bike actions" }).click();
  await page
    .getByRole("menuitem", { name: "Remove bike", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(
    page.getByText("Completed service history is kept.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});
test("failed service save keeps inputs and retries only when requested", async ({
  page,
}) => {
  await mock(page);
  let writes = 0;
  await page.route("**/motorcycles/*/logs", (r) => {
    writes++;
    return r.fulfill({
      status: writes === 1 ? 500 : 200,
      json: {
        success: writes !== 1,
        message: writes === 1 ? "Synthetic save failure" : "Saved",
        data: {},
      },
    });
  });
  await page.goto(base + "/dashboard");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Log service", exact: true }).click();
  await page.getByLabel("Scheduled task").click();
  await page.getByRole("option", { name: "Oil change", exact: true }).click();
  await page.getByLabel("Odometer at service (km)").fill("7161");
  await page.getByLabel("Notes (optional)").fill("Synthetic service note");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Synthetic save failure",
  );
  expect(writes).toBe(1);
  await expect(page.getByLabel("Notes (optional)")).toHaveValue(
    "Synthetic service note",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Retry", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(writes).toBe(2);
});
