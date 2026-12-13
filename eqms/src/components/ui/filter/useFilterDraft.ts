import { startTransition, useCallback, useMemo, useState } from "react";

type Entry = { value: unknown; setter: (value: never) => void };

/**
 * What a person picks in the mobile filter drawer is kept here, not in the screen: a tap changes only this
 * small state, so the tick appears at once instead of waiting for the table behind to render and refetch.
 * `apply` writes every pick into the screen's own state in one go (as a background transition), and
 * `reset` throws the picks away (closing with the X, or Clear All, which the screen runs itself).
 */
export function useFilterDraft(onApplied?: () => void) {
  const [picked, setPicked] = useState<Record<string, Entry>>({});

  /** The picked value of a filter, or the screen's current one when nothing was picked. */
  const get = useCallback(<T,>(name: string, committed: T): T => (name in picked ? (picked[name].value as T) : committed), [picked]);

  const set = useCallback(<T,>(name: string, setter: (value: T) => void, value: T) => {
    setPicked((previous) => ({ ...previous, [name]: { value, setter: setter as (value: never) => void } }));
  }, []);

  /**
   * Changes one part of a pick that holds several (the two ends of a date range). It builds on the latest pick, so two
   * parts changed in the same tap (a preset sets both ends at once) do not overwrite each other.
   */
  const merge = useCallback(<T extends object>(name: string, setter: (value: T) => void, committed: T, patch: Partial<T>) => {
    setPicked((previous) => ({
      ...previous,
      [name]: { value: { ...((previous[name]?.value as T | undefined) ?? committed), ...patch }, setter: setter as (value: never) => void },
    }));
  }, []);

  const reset = useCallback(() => setPicked({}), []);

  const apply = useCallback(() => {
    const entries = Object.values(picked);
    setPicked({});
    if (entries.length === 0) return;
    startTransition(() => {
      entries.forEach((entry) => entry.setter(entry.value as never));
      onApplied?.();
    });
  }, [picked, onApplied]);

  return useMemo(() => ({ get, set, merge, reset, apply }), [get, set, merge, reset, apply]);
}
