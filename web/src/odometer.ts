import { visitsOf, type Visit } from "./display";
import { number, shortDate } from "./format";
import type { FuelFill, History, OdometerReading } from "./types";

/** Any entry that says what the odometer was on a date. */
export type Dated = {
  id: string;
  date: string;
  enteredAt: string;
  mileage: number;
  /** Entered by itself, not with a service or fill-up. */
  standalone: boolean;
  /** The entry itself, to open it. */
  reading?: OdometerReading;
  visit?: Visit;
  fuel?: FuelFill;
};
/** Everything of one bike with an odometer value, latest first. */
export function datedEntries(h: History, bikeId: string): Dated[] {
  const own = (x: { motorcycleId: string }) => x.motorcycleId === bikeId;
  return [
    ...h.readings.filter(own).map((r) => ({
      id: r.id,
      date: r.dateRead,
      enteredAt: r.createdAt,
      mileage: r.mileage,
      standalone: true,
      reading: r,
    })),
    ...visitsOf(h)
      .filter(own)
      .map((visit) => ({
        id: visit.id,
        date: visit.date,
        enteredAt: visit.enteredAt,
        mileage: visit.mileage,
        standalone: false,
        visit,
      })),
    ...h.fuel.filter(own).map((f) => ({
      id: f.id,
      date: f.dateFilled,
      enteredAt: f.createdAt,
      mileage: f.mileage,
      standalone: false,
      fuel: f,
    })),
  ].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      Date.parse(b.enteredAt) - Date.parse(a.enteredAt),
  );
}

export const readOn = (e: Dated) =>
  e.reading?.source === "IMPORTED" ? "date unknown" : shortDate(e.date);

/** More than this in a day is asked about. */
const kmPerDay = 300;
export type Doubt = {
  text: string;
  /** Probably the wrong one. */ fix?: Dated;
};
/** Why a reading looks mistyped, or null. */
export function doubt(
  entries: Dated[],
  given: Pick<Dated, "date" | "mileage" | "standalone"> & { id?: string },
): Doubt | null {
  const others = entries.filter((e) => e.id !== given.id),
    // Same-day services may be logged in any order, so they are compared with earlier days only.
    before = others.find(
      (e) => e.date < given.date || (given.standalone && e.date === given.date),
    ),
    after = others.findLast((e) => e.date > given.date),
    km = number(given.mileage) + " km";
  if (before && given.mileage < before.mileage)
    return {
      text: `${km} is lower than your earlier reading, ${number(before.mileage)} km (${readOn(before)}). If the instrument cluster was replaced, log each distance-based service again at the new reading.`,
      fix: before,
    };
  if (after && given.mileage > after.mileage)
    return {
      text: `${km} is higher than your later reading, ${number(after.mileage)} km (${readOn(after)}).`,
    };
  if (before) {
    const days = Math.max(
        1,
        (Date.parse(given.date) - Date.parse(before.date)) / 86_400_000,
      ),
      more = given.mileage - before.mileage;
    if (more > kmPerDay * days)
      return {
        text: `${km} is ${number(more)} km more than your last reading (${readOn(before)}). Is that right?`,
      };
  }
  return null;
}
