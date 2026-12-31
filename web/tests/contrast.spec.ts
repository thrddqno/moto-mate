import { test, expect } from "@playwright/test";
function lum(rgb: number[]) {
  return rgb
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
for (const theme of ["light", "dark"])
  test("semantic text contrast " + theme, async ({ page }) => {
    await page.goto("http://127.0.0.1:5174");
    await page.evaluate(
      (t) => (document.documentElement.dataset.theme = t),
      theme,
    );
    const tokens = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return Object.fromEntries(
        [
          "foreground",
          "muted-foreground",
          "primary",
          "primary-foreground",
          "background",
          "card",
          "secondary",
          "overdue",
          "soon",
          "track",
          "paused",
          "input",
          "chart-fuel",
          "chart-service",
        ].map((k) => [k, s.getPropertyValue("--" + k).trim()]),
      );
    });
    for (const fg of [
      "foreground",
      "muted-foreground",
      "overdue",
      "soon",
      "track",
      "paused",
    ])
      for (const bg of ["background", "card", "secondary"]) {
        const a = lum(rgb(tokens[fg])),
          b = lum(rgb(tokens[bg]));
        expect(
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          fg + " on " + bg,
        ).toBeGreaterThanOrEqual(4.5);
      }
    // The edge of a field and the parts of a chart need no more than 3:1.
    for (const [mark, ...surfaces] of [
      ["input", "background", "card", "secondary"],
      ["chart-fuel", "card"],
      ["chart-service", "card"],
    ])
      for (const bg of surfaces) {
        const a = lum(rgb(tokens[mark])),
          b = lum(rgb(tokens[bg]));
        expect(
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          mark + " on " + bg,
        ).toBeGreaterThanOrEqual(3);
      }
    const a = lum(rgb(tokens.primary)),
      b = lum(rgb(tokens["primary-foreground"]));
    expect(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
    ).toBeGreaterThanOrEqual(4.5);
  });
