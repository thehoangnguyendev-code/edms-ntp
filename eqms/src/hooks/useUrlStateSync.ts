import { useEffect, useRef } from "react";
import type { SetURLSearchParams } from "react-router-dom";

/**
 * Keeps the choices of a list (search, filters, page, sort) and the address of the page the same, in one place and one direction at a time.
 *
 * Two separate effects (address to state, state to address) fight each other: when the two differ, both run in the same pass, the address takes the old
 * choices while the state takes the new ones, and they swap for ever ("Maximum update depth exceeded"). Here:
 * - an address that someone else set (a link, the menu, Back/Forward) is read into the state, and nothing is written in that pass;
 * - an address that this hook wrote itself is never read back, so it cannot answer itself;
 * - otherwise a difference comes from the state, and the state is written to the address.
 * On opening, an address without choices keeps the ones the screen already holds (kept for the browser tab).
 */
export function useUrlStateSync({ searchParams, setSearchParams, read, write, enabled = true, keys, keepWhenBare = false }: {
  searchParams: URLSearchParams;
  setSearchParams: SetURLSearchParams;
  /** Puts the choices named in the address into the state; a parameter that is not there means its default. */
  read: (params: URLSearchParams) => void;
  /** The address that says what the state holds; null while it must not be written yet (the search box is still being typed in). */
  write: () => URLSearchParams | null;
  enabled?: boolean;
  /** The parameters this list owns; left out, every parameter except the tab of the page. */
  keys?: readonly string[];
  /** Also later keeps the state when the address has none of the choices (a list that is saved for the tab). */
  keepWhenBare?: boolean;
}) {
  const seen = useRef<string | null>(null);
  /** Addresses written here that the router has not shown yet, oldest first. */
  const written = useRef<string[]>([]);
  /** The `write` of the pass that read the address: its state is the one from before the read, so it must not be written (React may run the effect twice). */
  const stale = useRef<unknown>(null);

  // No dependency list on purpose: it compares text and does nothing when the two agree.
  useEffect(() => {
    if (!enabled) return;
    const current = searchParams.toString();
    if (current !== seen.current) {
      const opening = seen.current === null;
      const at = written.current.lastIndexOf(current);
      seen.current = current;
      // what was written before the one now shown will never arrive any more
      written.current = at < 0 ? [] : written.current.slice(at + 1);
      if (at < 0) {
        const names = Array.from(searchParams.keys());
        const hasChoices = names.some((name) => (keys ? keys.includes(name) : name !== "tab"));
        if (hasChoices || (!opening && !keepWhenBare)) {
          stale.current = write;
          read(searchParams);
          return;
        }
      }
    }
    if (stale.current === write) return;
    const next = write();
    if (!next) return;
    const text = next.toString();
    if (text === current) return;
    written.current.push(text);
    setSearchParams(next, { replace: true });
  });
}
