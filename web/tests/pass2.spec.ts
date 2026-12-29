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
    await expect(page.getByText("717", { exact: true })).toBeVisible();
    for (const name of ["Log service", "Update mileage"]) {
      await page.getByRole("button", { name: "Log", exact: true }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name, exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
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
    .getByRole("button", { name: "Actions for Oil change", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Remove schedule", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Remove schedule", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toBe(1);
  await page
    .getByRole("button", { name: "Update mileage", exact: true })
    .first()
    .click();
  await page.getByLabel("Odometer (km)").fill("4000");
  await page
    .getByRole("button", { name: "Update mileage", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Save lower reading", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toBe(2);
  await page.goto(base + "/bikes/" + bike.id + "/schedules/new");
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: /whichever is first/ }).click();
  await expect(page.getByLabel("Every (km)")).toBeVisible();
  await page.getByLabel("Interval type").click();
  await page.getByRole("option", { name: "Time", exact: true }).click();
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
  await page.getByRole("button", { name: "Log service", exact: true }).click();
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
test("schedule forms never leak bike removal and use specific labels", async ({
  page,
}) => {
  await mock(page);
  for (const path of [
    "/bikes/" + bike.id + "/schedules/new",
    "/bikes/" + bike.id + "/schedules/s1/edit",
  ]) {
    await page.goto(base + path);
    await expect(
      page.getByRole("button", { name: "Save schedule", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Remove bike", exact: true }),
    ).toHaveCount(0);
  }
});
test("management garage stays within viewport with two bikes", async ({
  page,
}) => {
  await mock(page);
  await page.route("**/api/v1/motorcycles?*", (r) =>
    r.fulfill({
      json: {
        success: true,
        data: {
          content: [
            { ...bike, vin: "DEMO-VIN", notes: "Audit notes" },
            {
              ...bike,
              id: "second-bike",
              name: "Second workshop bike",
              currentMileage: 18420,
            },
          ],
          hasMore: false,
        },
      },
    }),
  );
  for (const width of [1440, 1280, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/bikes");
    await expect(
      page.getByText("Second workshop bike", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await expect(page.getByRole("meter")).toHaveCount(0);
    await page.screenshot({
      path: "test-results/audit-fixes/garage-two-" + width + ".png",
    });
  }
});
test("chart values can be inspected by keyboard and fixed navigation stays in the viewport", async ({
  page,
}) => {
  await mock(page);
  await page.goto(base + "/dashboard");
  await expect(page.locator("svg foreignObject button").first()).toBeVisible();
  await page.locator("svg foreignObject button").first().focus();
  await expect(page.getByRole("tooltip")).toContainText("km");
  await page.keyboard.press("Escape");
  const before = await page.locator("aside").boundingBox();
  await page.evaluate(() => scrollTo(0, 500));
  const after = await page.locator("aside").boundingBox();
  expect(after?.y).toBe(before?.y);
  await page.setViewportSize({ width: 360, height: 800 });
  const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  expect(Math.round((nav?.y || 0) + (nav?.height || 0))).toBe(800);
});
test("all charts fit their containers without horizontal scrolling", async ({ page }) => {
  await mock(page);
  await page.route("**/api/v1/service-logs?*", (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          content: logs.map((log) => ({ ...log, cost: 500 })),
          hasMore: false,
        },
      },
    }),
  );
  for (const width of [320, 360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const phone = width < 768;
    for (const path of [
      phone ? "/history" : "/dashboard",
      "/bikes/" + bike.id,
    ]) {
      await page.goto(base + path);
      if (phone && path === "/history")
        await page.getByRole("button", { name: "Trends" }).click();
      const charts = page.locator("svg[data-chart]");
      await expect(charts.first()).toBeVisible();
      for (const chart of await charts.all()) {
        const fits = await chart.evaluate((svg) => {
          const parent = svg.parentElement!;
          const panel = svg.closest("section")!;
          return (
            parent.scrollWidth <= parent.clientWidth &&
            panel.scrollWidth <= panel.clientWidth &&
            svg.getBoundingClientRect().width <= parent.clientWidth + 1 &&
            getComputedStyle(parent).overflowX !== "auto"
          );
        });
        expect(fits).toBe(true);
      }
      await charts.first().locator("xpath=ancestor::section").screenshot({
        path: `test-results/chart-fit/${width}-${path.slice(1).split("/")[0]}.png`,
      });
    }
  }
});
test("full-width shell, simple settings, and unclipped history", async ({
  page,
}) => {
  await mock(page);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto(base + "/dashboard");
  await expect(page.locator("h1")).toBeVisible();
  expect((await page.locator("aside").boundingBox())?.x).toBe(0);
  await page.goto(base + "/settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Preferences" })
    .click();
  await expect(page).toHaveURL(base + "/settings/preferences");
  await expect(
    page.getByRole("heading", { name: "Preferences", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Owner", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Status rules in this backend" }),
  ).toHaveCount(0);
  await page.goto(base + "/bikes");
  await expect(page.getByText("Open bike", { exact: true })).toHaveCount(0);
  await page.goto(base + "/history");
  const table = page.locator('[data-slot="table-container"]');
  expect(
    await table.evaluate((e) => e.scrollHeight <= e.clientHeight + 1),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/layout-fixes/history-1920.png",
    fullPage: true,
  });
});
test("ledger columns and duplicate records remain compact and always visible", async ({
  page,
}) => {
  await mock(page);
  await page.route("**/api/v1/service-logs?*", (r) =>
    r.fulfill({
      json: {
        success: true,
        data: {
          content: [
            {
              id: "one",
              motorcycleId: bike.id,
              templateName: "Air Filter Replacement",
              dateOfService: "2026-11-13",
              mileageAtService: 7161,
              cost: 0,
              notes: "Demo note",
            },
            {
              id: "two",
              motorcycleId: bike.id,
              templateName: "Air Filter Replacement",
              dateOfService: "2026-11-13",
              mileageAtService: 7161,
              cost: null,
              notes: null,
            },
            {
              id: "three",
              motorcycleId: bike.id,
              templateName: "Oil change",
              dateOfService: "2025-10-13",
              mileageAtService: 1000,
              cost: null,
              notes: null,
            },
          ],
          hasMore: false,
        },
      },
    }),
  );
  await page.goto(base + "/history");
  await expect(
    page.getByRole("columnheader", { name: "Task", exact: true }),
  ).toBeVisible();
  expect(
    (
      await page
        .getByRole("columnheader", { name: "Date", exact: true })
        .boundingBox()
    )?.width,
  ).toBeCloseTo(92, 0);
  expect(
    (
      await page
        .getByRole("columnheader", { name: "Odometer", exact: false })
        .boundingBox()
    )?.width,
  ).toBeCloseTo(84, 0);
  expect(
    (
      await page
        .getByRole("columnheader", { name: "Task", exact: true })
        .boundingBox()
    )?.width,
  ).toBeCloseTo(230, 0);
  await expect(
    page.getByText("Air Filter Replacement", { exact: true }),
  ).toHaveCount(2);
  await expect(page.getByText("logged twice", { exact: true })).toHaveCount(1);
  await expect(page.getByText("2025", { exact: true })).toBeVisible();
  await expect(page.locator("tbody button")).toHaveCount(0);
  await expect(
    page.getByRole("columnheader", { name: "Bike", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/ledger/history.png",
    fullPage: true,
  });
});
test("sidebar has labelled footer actions and collapses from its footer", async ({
  page,
}) => {
  await mock(page);
  await page.goto(base + "/dashboard");
  await expect(page.getByText("Quick actions", { exact: true })).toBeVisible();
  await expect(page.getByText("Light mode", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Expand sidebar", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Expand sidebar", exact: true })
    .click();
  await expect(
    page.getByText("Collapse sidebar", { exact: true }),
  ).toBeVisible();
});
test("a setting unfolds, saves and cancels from the keyboard", async ({
  page,
}) => {
  await mock(page);
  const saved: unknown[] = [];
  await page.route("**/notification-settings", (r) => {
    saved.push(r.request().postDataJSON());
    return r.fulfill({ json: { success: true, data: {} } });
  });
  await page.goto(base + "/settings/reminders");
  const row = page.getByRole("button", { name: /Days before due/ }),
    input = page.getByRole("spinbutton", { name: "Days before due" });
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await input.fill("99");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Enter 30 or less.")).toBeVisible();
  await expect(input).toBeFocused();
  expect(saved).toEqual([]);
  await input.fill("14");
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(saved).toEqual([
    { reminderThresholdDays: 14, reminderThresholdPercent: 10 },
  ]);
});
test("an incomplete form says what is missing next to each field", async ({
  page,
}) => {
  await mock(page);
  await page.goto(base + "/dashboard");
  await page.getByRole("button", { name: "Log service", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "Log service", exact: true }).click();
  await expect(form.getByText("Choose one.")).toBeVisible();
  await expect(form.getByText("This field is required.")).toBeVisible();
  await expect(form.getByLabel("Scheduled task")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("option", { name: "Choose a task" }),
  ).toHaveCount(0);
  await page.getByRole("option", { name: "Oil change" }).click();
  await expect(form.getByText("Choose one.")).toHaveCount(0);
});
test("pages have titles, start at the top and remember the sidebar", async ({
  page,
}) => {
  await mock(page);
  await page.goto(base + "/dashboard");
  await expect(page).toHaveTitle("Dashboard · Moto Mate");
  await expect(page.getByText("Brake fluid change").first()).toBeVisible();
  await page.evaluate(() => scrollTo(0, 500));
  await expect(page.locator("h1")).toBeInViewport();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveTitle("History · Moto Mate");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
});
test("pausing shows at once and is undone when it fails", async ({ page }) => {
  await mock(page);
  let answer: (() => void) | undefined;
  await page.route("**/schedules/s1", async (r) => {
    await new Promise<void>((done) => (answer = done));
    return r.fulfill({
      status: 500,
      json: { success: false, message: "Synthetic pause failure" },
    });
  });
  await page.goto(base + "/bikes/" + bike.id);
  await page.getByRole("button", { name: "Actions for Oil change" }).click();
  await page.getByRole("menuitem", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect.poll(() => !!answer).toBe(true);
  answer!();
  await expect(page.getByText("Synthetic pause failure")).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(0);
});
test("failures and missing bikes offer only what works", async ({ page }) => {
  await mock(page);
  await page.route("**/motorcycles/gone/detail", (r) =>
    r.fulfill({
      status: 404,
      json: { success: false, message: "Motorcycle not found" },
    }),
  );
  await page.goto(base + "/bikes/gone");
  await expect(page.getByRole("alert")).toContainText("Motorcycle not found");
  await expect(page.getByRole("button", { name: "Bike actions" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to Garage" })).toBeVisible();
  await page.route("**/api/v1/dashboard", (r) =>
    r.fulfill({ status: 500, json: { success: false, message: "Down" } }),
  );
  await page.goto(base + "/dashboard");
  await expect(page.getByRole("alert")).toContainText("Down");
  await expect(page.getByText(/No active schedules/)).toHaveCount(0);
});
