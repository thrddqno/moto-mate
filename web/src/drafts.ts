import type { Editor } from "./app-context";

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
