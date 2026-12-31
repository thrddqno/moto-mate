import { test, expect, type Page } from "@playwright/test";
/** Pages in a real browser, against a pretend server with fictional records. */
const base = "http://127.0.0.1:5174";
const at = "2026-12-12T04:00:00Z",
  today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format();
const bike = {
  id: "b1",
  name: "Workshop 150 with an unusually long nickname",
  make: "Example",
  model: "Roadster",
  year: 2022,
  currentMileage: 14250,
  initialMileage: 9000,
  isActive: true,
  createdAt: at,
  updatedAt: at,
};
const task = (id: string, templateName: string, kmLeft: number) => ({
  id,
  scheduleId: id,
  motorcycleId: bike.id,
  motorcycleName: bike.name,
  templateId: "t" + id,
  templateName,
  intervalType: "MILEAGE",
  intervalMileage: 3000,
  intervalDays: null,
  nextDueMileage: bike.currentMileage + kmLeft,
  milesRemaining: kmLeft,
  daysRemaining: null,
  isActive: true,
  status: kmLeft <= 0 ? "OVERDUE" : kmLeft < 300 ? "DUE_SOON" : "UPCOMING",
});
const tasks = [
  task("gear", "Gear Oil Change", -150),
  task("filter", "Air Filter Inspection", -20),
  task("oil", "Engine Oil Change", 150),
  task("belt", "Drive Belt Replacement", 9000),
];
const own = { motorcycleId: bike.id, createdAt: at, updatedAt: at };
const history = {
  removedBikes: [],
  readings: [
    { ...own, id: "r", mileage: 14250, dateRead: today, source: "STANDALONE" },
  ],
  visits: [
    {
      ...own,
      id: "v",
      dateOfService: "2026-11-16",
      mileage: 12700,
      total: 1620,
      otherItems: [{ name: "Puncture repair", cost: 150, notes: null }],
    },
  ],
  serviceLogs: [
    {
      ...own,
      id: "l",
      visitId: "v",
      scheduleId: "oil",
      templateId: "toil",
      templateName: "Engine Oil Change",
      dateOfService: "2026-11-16",
      mileageAtService: 12700,
      cost: 520,
    },
  ],
  fuel: [
    ["f1", 14000, "2026-12-20"],
    ["f2", 14200, today],
  ].map(([id, mileage, dateFilled]) => ({
    ...own,
    id,
    mileage,
    dateFilled,
    litres: 4.1,
    paid: 262,
    fullTank: true,
    missedBefore: false,
  })),
};
const paths = [
  "/home",
  "/maintenance",
  "/maintenance/history",
  "/maintenance/history/v",
  "/maintenance/tasks/oil",
  "/costs",
  "/settings",
  "/settings/bikes",
  "/settings/bikes/b1",
  "/settings/bikes/new",
  "/settings/reminders",
  "/settings/data",
  "/missing",
];
/** Answers every request, and returns the writes. "fail" refuses that many writes first. */
async function mock(page: Page, { fail = 0, bikes = [bike] } = {}) {
  const writes: { path: string; body: unknown }[] = [];
  await page.route("**/api/v1/**", (r) => {
    const path = new URL(r.request().url()).pathname.replace("/api/v1", ""),
      list = (content: unknown[]) => ({ content, hasMore: false });
    if (r.request().method() !== "GET") {
      writes.push({ path, body: r.request().postDataJSON() });
      if (writes.length <= fail)
        return r.fulfill({
          status: 500,
          json: { success: false, message: "java.lang.IllegalState" },
        });
      return r.fulfill({
        json: { success: true, data: { id: "new", updatedAt: at } },
      });
    }
    const of = (status: string) =>
      bikes.length ? tasks.filter((t) => t.status === status) : [];
    const data = path.endsWith("/session")
      ? { email: "owner@example.test" }
      : path.endsWith("/csrf")
        ? { token: "synthetic" }
        : path === "/motorcycles"
          ? list(bikes)
          : path === "/history"
            ? history
            : path === "/dashboard"
              ? {
                  overdue: of("OVERDUE"),
                  dueSoon: of("DUE_SOON"),
                  upcoming: of("UPCOMING"),
                }
              : path.endsWith("/schedules")
                ? list(tasks)
                : path === "/users/me"
                  ? {
                      email: "owner@example.test",
                      reminderThresholdDays: 7,
                      reminderThresholdPercent: 10,
                    }
                  : list([]);
    return r.fulfill({ json: { success: true, data } });
  });
  return writes;
}

for (const width of [360, 412, 768, 1024, 1440])
  for (const theme of ["dark", "light"])
    test(`every page fits ${width} px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await mock(page);
      for (const path of paths) {
        await page.goto(base + path);
        await expect(page.locator("h1").first()).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
          path,
        ).toBeLessThanOrEqual(0);
        if (width >= 768) continue;
        // Everything on a phone can be hit with a thumb.
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("a, button, summary, input")]
            .filter((e) => !e.closest("svg") && e.checkVisibility())
            .map((e) =>
              e.matches("[type=checkbox], [role=switch]")
                ? e.closest("label")!
                : e,
            )
            .filter((e) => {
              const { width, height, bottom } = e.getBoundingClientRect();
              return bottom > 0 && (width < 47.5 || height < 47.5);
            })
            .map((e) => e.outerHTML.slice(0, 120)),
        );
        expect(small, path).toEqual([]);
      }
      expect(errors).toEqual([]);
    });

test("opens without sign-in and tries again when the server was not ready", async ({
  page,
}) => {
  const writes = await mock(page);
  let attempts = 0;
  await page.route("**/auth/session", (r) =>
    ++attempts === 1
      ? r.fulfill({ status: 503, json: { success: false, message: "x" } })
      : r.fallback(),
  );
  await page.goto(base + "/sign-in");
  await expect(page.getByRole("alert")).toContainText(
    "The server had a problem",
  );
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page).toHaveURL(base + "/home");
  await expect(page.getByText("150 km over")).toBeVisible();
  expect(writes).toEqual([]);
});
test("a failed save keeps what was typed, says so plainly and repeats the same entry", async ({
  page,
}) => {
  const writes = await mock(page, { fail: 1 });
  await page.goto(base + "/home");
  await page.getByRole("button", { name: "Log these together" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Other work", { exact: true }).fill("Puncture repair");
  await form.getByLabel("Total cost").fill("900");
  await form.getByRole("button", { name: "Save 3 services" }).click();
  await expect(form.getByRole("alert")).toContainText(
    "The server had a problem, so this may not be saved.",
  );
  await expect(form.getByLabel("Total cost")).toHaveValue("900");
  await form.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("3 services logged")).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
});
test("an incomplete form says what is missing next to the field", async ({
  page,
}) => {
  const writes = await mock(page);
  await page.goto(base + "/home");
  await page.getByRole("button", { name: "Log fuel" }).click();
  await page.getByRole("button", { name: "Save fuel" }).click();
  await expect(
    page.getByRole("dialog").getByText("This field is required.").first(),
  ).toBeVisible();
  expect(writes).toEqual([]);
});
test("works from the keyboard: quick actions, a setting and chart values", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page);
  await page.goto(base + "/costs");
  const month = page.getByRole("button", { name: /^Nov 2026: / }).first();
  await month.focus();
  await expect(page.getByRole("tooltip")).toContainText("1,620");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Log fuel");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Log fuel" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(base + "/settings/reminders");
  await page.getByRole("button", { name: /Days before due/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("spinbutton")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /Days before due/ }),
  ).toBeFocused();
});
for (const width of [412, 800, 1440])
  test(`long lists of work stay inside every form, ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page);
    const long = structuredClone(history);
    long.visits[0].otherItems[0].name =
      "Brake Pads Inspection, Gear Oil Change, Chain Adjustment, " +
      "Coolant Check, Valve Clearance and a Puncture repair";
    await page.route("**/api/v1/history", (r) =>
      r.fulfill({ json: { success: true, data: long } }),
    );
    for (const [open, save] of [
      [/^(Update odometer|Odometer)$/, "Save odometer"],
      [/^(Log service|Service)$/, /^Save/],
      ["Log fuel", "Save fuel"],
    ] as const) {
      await page.goto(base + "/home");
      await page.getByRole("button", { name: open }).click();
      const form = page.getByRole("dialog");
      await expect(form.getByRole("button", { name: save })).toBeVisible();
      if (save === "Save odometer")
        await expect(form.getByText("Puncture repair")).toBeVisible();
      const box = (await form.boundingBox())!;
      for (const part of await form.locator("input, button, ul").all()) {
        const b = await part.boundingBox();
        if (b && b.width > 1)
          expect(b.x + b.width, await part.innerText()).toBeLessThanOrEqual(
            box.x + box.width,
          );
      }
    }
  });
test("the sidebar folds, and stays folded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page);
  await page.goto(base + "/home");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
});
