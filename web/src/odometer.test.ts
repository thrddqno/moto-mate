import { expect, it } from "vitest";
import { doubt, type Dated } from "./odometer";

const at = (date: string, mileage: number, standalone = true): Dated => ({
  id: date + mileage,
  date,
  enteredAt: date + "T00:00:00Z",
  mileage,
  standalone,
});
const readings = [at("2026-12-30", 14250), at("2026-12-01", 13000)];
it.each([
  ["a normal ride", "2026-12-31", 14300, true, undefined],
  ["exactly 300 km in a day", "2026-12-31", 14550, true, undefined],
  ["more than 300 km in a day", "2026-12-31", 14551, true, "301 km more"],
  ["an extra digit", "2026-12-31", 142500, true, "128,250 km more"],
  ["more than 300 km the same day", "2026-12-30", 14600, true, "350 km more"],
  ["a long trip over many days", "2027-01-30", 23000, true, undefined],
  ["lower than the last", "2026-12-31", 1430, true, "lower than your earlier"],
  [
    "higher than a later one",
    "2026-12-15",
    14300,
    true,
    "higher than your later",
  ],
  ["between two others", "2026-12-15", 13500, true, undefined],
  [
    "this morning's service after a later reading",
    "2026-12-30",
    14200,
    false,
    undefined,
  ],
  ["the first of all", "2020-01-01", 5, true, undefined],
])("%s", (_name, date, mileage, standalone, text) => {
  const found = doubt(readings, { date, mileage, standalone });
  if (text) expect(found?.text).toContain(text);
  else expect(found).toBeNull();
});
it("points at the wrong earlier reading, and not at itself", () => {
  const wrong = at("2026-12-30", 142500);
  const given = { date: "2026-12-31", mileage: 14250, standalone: true };
  expect(doubt([wrong], given)?.fix).toBe(wrong);
  expect(doubt([wrong], { ...wrong, mileage: 14250 })).toBeNull();
});
