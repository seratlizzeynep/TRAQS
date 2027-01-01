import { useEffect } from "react";

// The window over a page changes entries; the page underneath reads its data again.
const NAME = "traqs:changed";
export const announceChange = () => window.dispatchEvent(new Event(NAME));
export function useChanged(load) {
  useEffect(() => {
    window.addEventListener(NAME, load);
    return () => window.removeEventListener(NAME, load);
  }, [load]);
}
