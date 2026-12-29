/** Where Android's back button leads from a page, or null to leave the app. */
export function backFrom(path: string) {
  const [, page, sub] = path.split("/");
  if (sub) return "/" + page;
  return page && page !== "dashboard" ? "/dashboard" : null;
}
const open = ["dialog", "alertdialog", "menu", "listbox"]
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join();
/** MainActivity calls window.phoneBack and leaves the app when it returns false. */
export function handleBack(go: (path: string) => void) {
  const back = () => {
    if (document.querySelector(open)) {
      // Whatever is on top closes itself on Escape.
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      return true;
    }
    const to = backFrom(location.pathname);
    if (to) go(to);
    return !!to;
  };
  Object.assign(window, { phoneBack: back });
}
