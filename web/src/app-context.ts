import { createContext, useContext } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { parentOf } from "./destinations";
import type {
  FuelFill,
  Motorcycle,
  OdometerReading,
  ServiceLog,
} from "./types";

/** A form to open over the page. */
export type Editor = {
  kind: "log" | "mileage" | "fuel";
  bike?: string;
  /** The task to start a service with. */
  scheduleId?: string;
  /** Edits this entry instead of adding one. */
  log?: ServiceLog;
  reading?: OdometerReading;
  fuel?: FuelFill;
  /** From the home screen widget: ask for the bike unless it is known. */
  choose?: boolean;
  /** From the widget too: first ask what to log. */
  pick?: boolean;
};
export const AppContext = createContext<{
  bikes: Motorcycle[];
  /** The one chosen in the switcher; missing only when there are none. */
  bike?: Motorcycle;
  selectBike: (id: string) => void;
  open: (e: Editor) => void;
} | null>(null);
export const useApp = () => useContext(AppContext)!;

/** For links to a page inside the current one, so going up returns instead of adding to the history. */
export const within = { within: true };
/** Leaves for the page above, without a second copy of it for the back button to find. */
export function useUp() {
  const { pathname, state } = useLocation(),
    navigate = useNavigate();
  return () => {
    if ((state as typeof within | null)?.within) navigate(-1);
    else navigate(parentOf(pathname) ?? "/home", { replace: true });
  };
}
