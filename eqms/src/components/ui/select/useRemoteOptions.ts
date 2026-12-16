import { useEffect, useRef, useState } from "react";

export function useRemoteOptions<T>(
  search: ((query: string) => Promise<T[]>) | undefined,
  query: string,
  open: boolean,
  delay: number,
  minimum: number,
) {
  // Inline callbacks change identity on parent renders. Only restart for a new search.
  const searchRef = useRef(search);
  useEffect(() => { searchRef.current = search; }, [search]);
  const enabled = Boolean(search) && open && query.length >= minimum;
  const [page, setPage] = useState<{ query: string; results: T[] }>();

  useEffect(() => {
    if (!enabled) return;
    setPage(undefined);
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await searchRef.current!(query);
        if (active) setPage({ query, results });
      } catch (error) {
        if (!active) return;
        console.error("Search failed:", error);
        setPage({ query, results: [] });
      }
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled, query, delay]);

  // Undefined means no remote page. An empty page is a valid search result.
  const results = search && (!open || (enabled && page?.query === query)) ? page?.results : undefined;
  return { results, isSearching: enabled && !results };
}
