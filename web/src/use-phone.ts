import { useSyncExternalStore } from "react";

const query = "(max-width: 767px)";
/** Whether to use the phone layout. The same width as Tailwind's max-md. */
export const usePhone = () =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
