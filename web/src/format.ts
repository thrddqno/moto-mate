export const number = (v: number | null | undefined) =>
  v == null ? "Not recorded" : new Intl.NumberFormat("en-PH").format(v);
export const money = (v: number | null | undefined) =>
  v == null
    ? "Not recorded"
    : new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
      }).format(v);
export const date = (v: string | null | undefined) =>
  v
    ? new Intl.DateTimeFormat("en-PH", {
        dateStyle: "medium",
        timeZone: "Asia/Manila",
      }).format(new Date(v.length === 10 ? v + "T00:00:00+08:00" : v))
    : "Not recorded";
/** The calendar day in Manila, as yyyy-mm-dd. */
export const day = (at: string | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
    new Date(at),
  );
export const today = () => day(new Date());
/** "today", "yesterday" or "23 days ago" */
export function ago(value: string) {
  const days = Math.round((Date.parse(today()) - Date.parse(value)) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days + " days ago";
}
export const shortDate = (value: string) =>
  new Intl.DateTimeFormat("en-PH", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Manila",
  }).format(new Date(value + "T00:00:00+08:00"));
