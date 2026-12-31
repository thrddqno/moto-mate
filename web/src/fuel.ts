import type { FuelFill } from "./types";

/** Outside these, something was mistyped. */
const [least, most] = [5, 150];
/** What one fill-up tells about fuel economy: a figure, or why there is none. */
export type Economy =
  { km: number; litres: number; kmPerLitre: number } | { reason: string };

/** Fill-ups of one bike, oldest first. */
const inOrder = (fills: FuelFill[]) =>
  [...fills].sort(
    (a, b) =>
      a.dateFilled.localeCompare(b.dateFilled) ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
/** Measures one bike from full tank to full tank, by fill-up ID. Tested with rules-cases.json. */
export function economy(fills: FuelFill[]): Map<string, Economy> {
  /** The full tank being measured from. */
  let from: FuelFill | null = null,
    before = 0;
  const found = new Map<string, Economy>();
  for (const f of inOrder(fills)) {
    if (!f.fullTank && !f.missedBefore) {
      before += f.litres;
      found.set(f.id, { reason: "Partial fill, counted next time" });
      continue;
    }
    if (f.missedBefore)
      found.set(f.id, { reason: "Skipped, a fill-up was missed" });
    else if (!from)
      found.set(f.id, { reason: "Needs a full tank before this one" });
    else {
      const km = f.mileage - from.mileage,
        litres = before + f.litres,
        kmPerLitre = km / litres;
      found.set(
        f.id,
        km <= 0
          ? { reason: "Check the odometer" }
          : kmPerLitre < least || kmPerLitre > most
            ? { reason: "Check the litres or odometer" }
            : { km, litres, kmPerLitre },
      );
    }
    from = f.fullTank ? f : null;
    before = 0;
  }
  return found;
}
/** Total distance over total litres, or null when nothing was measured. */
export function average(results: Iterable<Economy>) {
  const measured = [...results].flatMap((r) => ("km" in r ? [r] : []));
  if (!measured.length) return null;
  const total = (key: "km" | "litres") =>
    measured.reduce((sum, r) => sum + r[key], 0);
  return {
    kmPerLitre: total("km") / total("litres"),
    tanks: measured.length,
  };
}
