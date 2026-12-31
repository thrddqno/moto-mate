import type { Editor } from "./app-context";
import type { SaveFuelRequest, SaveVisitRequest } from "./types";

/** What was typed into a form that is not saved yet. Kept on this device, one per form and bike. */
export type Draft = {
  /** The ID the entry will get, so one whose saving was cut off is not added twice. */
  id: string;
  at: string;
  /** By field name. A switch that is off is left out, as in any form. */
  values: Record<string, string>;
};
const key = (kind: Editor["kind"], bikeId: string) => `draft:${kind}:${bikeId}`;

export function readDraft(kind: Editor["kind"], bikeId: string): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(key(kind, bikeId)) ?? "null");
  } catch {
    return null;
  }
}
export function keepDraft(kind: Editor["kind"], bikeId: string, draft: Draft) {
  try {
    localStorage.setItem(key(kind, bikeId), JSON.stringify(draft));
  } catch {
    // Without room for it, the open form still has everything.
  }
}
export const dropDraft = (kind: Editor["kind"], bikeId: string) =>
  localStorage.removeItem(key(kind, bikeId));

type Body = Partial<
  SaveVisitRequest & SaveFuelRequest & { mileage: number; dateRead: string }
> & {
  // As services were saved before visits.
  scheduleId?: string;
  mileageAtService?: number;
  cost?: number;
};
/** For another bike, which has other tasks. */
export const withoutTasks = (values: Draft["values"]) =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([name]) => !/^(task|id|cost|note):/.test(name),
    ),
  );
/** Fills a new form with a change the server refused, or returns null when it was not an entry. */
export function draftOf(
  type: string,
  body: unknown,
): { kind: Editor["kind"]; draft: Draft } | null {
  const b = body as Body,
    kind = /^(CREATE|SAVE)_(LOG|VISIT)$/.test(type)
      ? "log"
      : type === "SAVE_FUEL"
        ? "fuel"
        : type === "SAVE_READING" || type === "UPDATE_MILEAGE"
          ? "mileage"
          : null;
  if (!kind) return null;
  const old = !!b.scheduleId,
    services =
      b.services ??
      (b.scheduleId
        ? [{ scheduleId: b.scheduleId, cost: b.cost, notes: b.notes }]
        : []),
    others = b.otherItems ?? [],
    // A single item shows its cost as the total.
    single = services.length + others.length === 1,
    values: Record<string, unknown> = {
      mileage: b.mileage ?? b.mileageAtService,
      dateRead: b.dateRead,
      dateFilled: b.dateFilled,
      dateOfService: b.dateOfService,
      litres: b.litres,
      paid: b.paid,
      fullTank: b.fullTank && "on",
      missedBefore: b.missedBefore && "on",
      total: single ? [...services, ...others][0].cost : b.total,
      notes: old ? undefined : b.notes,
      ...Object.fromEntries([
        ...services.flatMap((s) => [
          ["task:" + s.scheduleId, "on"],
          ["cost:" + s.scheduleId, s.cost],
          ["note:" + s.scheduleId, s.notes],
        ]),
        ...others.flatMap((o, i) => [
          ["other:" + i, o.name],
          ["othercost:" + i, o.cost],
          ["othernote:" + i, o.notes],
        ]),
      ]),
    };
  return {
    kind,
    draft: {
      // A new entry: the server refused the other one.
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      values: Object.fromEntries(
        Object.entries(values).flatMap(([k, v]) =>
          v == null || v === false ? [] : [[k, String(v)]],
        ),
      ),
    },
  };
}
