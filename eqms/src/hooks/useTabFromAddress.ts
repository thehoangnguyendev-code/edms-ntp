import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Shows the tab an address names (?tab=...), also when the page is already open: the global search sends people to a tab. */
export function useTabFromAddress<T>(ids: readonly string[], show: (tab: T) => void) {
  const { search, key } = useLocation();
  useEffect(() => {
    const tab = new URLSearchParams(search).get("tab");
    if (tab && ids.includes(tab)) show(tab as unknown as T);
    // only a new navigation moves the tab; `ids` and `show` are new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, key]);
}
