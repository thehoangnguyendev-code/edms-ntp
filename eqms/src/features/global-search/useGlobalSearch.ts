import { useEffect, useRef, useState } from 'react';
import { searchApi, type GlobalSearchGroup } from '@/features/global-search/api/search';
import { GLOBAL_SEARCH_DEBOUNCE_MS } from '@/config/search';
import { useDebounce } from '@/hooks/useDebounce';
import { MIN_GLOBAL_SEARCH_LENGTH } from './globalSearchModel';

/** An answer is reused for this long when the same words are typed again (backspace, retyping), so those keys cost no request. */
const CACHE_TTL_MS = 20_000;
const CACHE_MAX_ENTRIES = 30;

export interface GlobalSearchState {
  groups: GlobalSearchGroup[];
  /** An answer for the current input is on its way. */
  loading: boolean;
  /** The words are long enough to search and the server has answered them (an empty list then really is "no results"). */
  answered: boolean;
  failed: boolean;
}

/**
 * The search of the top bar: waits for a pause in the typing, asks the server once, drops the request that a newer key has replaced, and remembers the
 * last answers for a short while. Nothing is decided here about what a person may see; the server answers only with what they may open.
 */
export function useGlobalSearch(query: string, enabled: boolean): GlobalSearchState {
  const words = query.trim();
  const debounced = useDebounce(words, GLOBAL_SEARCH_DEBOUNCE_MS);
  const [state, setState] = useState<GlobalSearchState & { term: string }>({ term: '', groups: [], loading: false, answered: false, failed: false });
  const cache = useRef(new Map<string, { at: number; groups: GlobalSearchGroup[] }>());

  useEffect(() => {
    if (!enabled || debounced.length < MIN_GLOBAL_SEARCH_LENGTH) {
      setState({ term: '', groups: [], loading: false, answered: false, failed: false });
      return undefined;
    }
    const key = debounced.toLowerCase();
    const hit = cache.current.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      setState({ term: debounced, groups: hit.groups, loading: false, answered: true, failed: false });
      return undefined;
    }

    const controller = new AbortController();
    setState({ term: debounced, groups: [], loading: true, answered: false, failed: false });
    searchApi.globalSearch(debounced, controller.signal)
      .then((answer) => {
        if (controller.signal.aborted) return;
        // Only complete answers are kept: a kind that was late would otherwise stay "unavailable" for the whole time of the cache.
        if (answer.groups.every((group) => !group.unavailable)) {
          cache.current.delete(key);
          cache.current.set(key, { at: Date.now(), groups: answer.groups });
          while (cache.current.size > CACHE_MAX_ENTRIES) {
            const oldest = cache.current.keys().next().value;
            if (oldest === undefined) break;
            cache.current.delete(oldest);
          }
        }
        setState({ term: debounced, groups: answer.groups, loading: false, answered: true, failed: false });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({ term: debounced, groups: [], loading: false, answered: false, failed: true });
      });
    return () => controller.abort();
  }, [debounced, enabled]);

  // Enter can run before the debounce or the request effect. Only expose rows for the current input.
  const searching = enabled && words.length >= MIN_GLOBAL_SEARCH_LENGTH;
  if (!searching || words !== debounced || words !== state.term) {
    return { groups: [], loading: searching, answered: false, failed: false };
  }
  return state;
}
