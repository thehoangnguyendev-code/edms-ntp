import { useCallback, useRef, useState } from "react";

/**
 * Reads every page of a server-paged list, one page at a time, until the last one. `fetchPage` answers the rows of a page and how many pages there are (the server decides the page size it
 * allows, so the loop follows what it says, not the size that was asked for). Stops after `maxPages` so a wrong answer can never loop for ever.
 */
export async function fetchAllPages<T>(fetchPage: (page: number) => Promise<{ items: T[]; totalPages: number }>, maxPages = 400): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= maxPages; page++) {
    const result = await fetchPage(page);
    all.push(...result.items);
    pages = Math.max(1, result.totalPages);
  }
  return all;
}

/**
 * The header box of a table that is paged by the server must act on every record that matches the search and the filters, not only on the rows of the page shown. This hook reads all of
 * those records when the box is ticked (`loadAll`) and keeps them for the same search and filters (`key`), so that the box can say "all are ticked" and a second click can clear them.
 * `fetchAll` is called afresh each time the box is used to tick, so the records are the ones the server holds now.
 */
export function useAllMatching<T>(key: string, fetchAll: () => Promise<T[]>) {
  const [cache, setCache] = useState<{ key: string; rows: T[] }>();
  const [busy, setBusy] = useState(false);
  const fetchRef = useRef(fetchAll);
  fetchRef.current = fetchAll;
  const known = cache && cache.key === key ? cache.rows : undefined;
  const loadAll = useCallback(async (): Promise<T[]> => {
    setBusy(true);
    try {
      const rows = await fetchRef.current();
      setCache({ key, rows });
      return rows;
    } finally {
      setBusy(false);
    }
  }, [key]);
  return { known, busy, loadAll };
}
