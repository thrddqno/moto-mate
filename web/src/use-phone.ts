import { useSyncExternalStore } from "react";

const useMedia = (query: string) =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
/** Whether to use the phone layout. The same width as Tailwind's max-md. */
export const usePhone = () => useMedia("(max-width: 767px)");
/** Too narrow for the full sidebar. The same width as Tailwind's max-lg. */
export const useTablet = () => useMedia("(max-width: 1023px)");
