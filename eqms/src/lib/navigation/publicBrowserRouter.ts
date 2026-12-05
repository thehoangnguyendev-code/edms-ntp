import { createBrowserRouter, parsePath, type RouteObject, type To, type RouterNavigateOptions } from "react-router-dom";
import { PublicIdentifiers, publicIdentifiers } from "@/lib/navigation/publicIdentifiers";

export const PUBLIC_URL_ERROR_EVENT = "eqms:public-url-error";
/** Where the query of an address is kept: in the state of its history entry, never in the address bar. */
const QUERY_KEY = "__eqmsQueryV1";
/** The query of the current address ("?a=b" or ""), for code that reads the address outside the router. */
export function browserQuery(browser: Window = window): string {
  if (browser.location.search) return browser.location.search;
  const value = (browser.history.state as Record<string, unknown> | null)?.[QUERY_KEY];
  return typeof value === "string" && value.startsWith("?") ? value : "";
}
export interface PublicUrlErrorDetail { error: unknown; retry: () => void }

const hrefOf = (to: To) => typeof to === "string" ? to : `${to.pathname ?? ""}${to.search ?? ""}${to.hash ?? ""}`;
const translateTo = (to: To, translate: (href: string) => string): To => typeof to === "string"
  ? translate(to) : { ...to, ...parsePath(translate(hrefOf(to))) };

// Some existing callers read the address from the real Window for their Back
// target. Keep those addresses UUID-based in the existing navigation journal.
function mapBackAddresses(state: unknown, translate: (href: string) => string, depth = 0): unknown {
  if (depth > 4 || !state || typeof state !== "object" || Array.isArray(state)) return state;
  const original = state as Record<string, unknown>;
  let result = original;
  for (const key of ["from", "returnTo", "workspaceReturnPath", "workspaceState"]) {
    const value = original[key];
    const next = key === "workspaceState" ? mapBackAddresses(value, translate, depth + 1)
      : typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? translate(value) : value;
    if (next !== value) { if (result === original) result = { ...original }; result[key] = next; }
  }
  return result;
}

/**
 * React Router's supported Window adapter keeps its existing data router,
 * blockers, route state, relative navigation and history indexes intact.
 * Router/location/params stay UUID-based; only the actual browser address and
 * href representation use public IDs. The real global Window is not patched.
 */
export async function createPublicBrowserRouter(routes: RouteObject[], browser: Window = window, ids: PublicIdentifiers = publicIdentifiers) {
  // The query of an address (filters, search text, sorting, page, tab, tokens) never shows in the address bar: it travels in the state of
  // its history entry, which belongs to the browser tab. Reload and Back/Forward keep it; closing the tab or copying the address does not.
  // The router still sees the whole address, so the screens read and write their query as before.
  const queryKey = QUERY_KEY;
  const stashedQuery = () => browserQuery(browser);
  const actualHref = () => browser.location.pathname + browserQuery(browser) + browser.location.hash;
  const historyKey = "__eqmsPublicIdentifiersV1";
  const withAliases = (state: unknown, href: string) => {
    const aliases = ids.historySnapshot(href);
    return aliases.length ? { ...(state && typeof state === "object" ? state : {}), [historyKey]: aliases } : state;
  };
  /** Splits an address into what the address bar shows (no query) and the query, which goes into the state of the entry. */
  const hideQuery = (state: unknown, href: string): [unknown, string] => {
    const url = new URL(href, browser.location.href);
    if (url.origin !== browser.location.origin) return [state, href];
    const base = state && typeof state === "object" ? { ...(state as Record<string, unknown>) } : {};
    delete base[queryKey];
    if (url.search) base[queryKey] = url.search;
    return [Object.keys(base).length || (state && typeof state === "object") ? base : state, url.pathname + url.hash];
  };
  await ids.prepare(actualHref());
  const initial = ids.publicHref(actualHref());
  if (initial !== actualHref() || browser.location.search || ids.historySnapshot(actualHref()).length) {
    const [state, shown] = hideQuery(withAliases(browser.history.state, actualHref()), initial);
    browser.history.replaceState(state, "", shown);
  }

  let generation = 0;
  const listeners = new Map<EventListenerOrEventListenerObject, EventListener>();
  const report = (error: unknown, retry: () => void) => browser.dispatchEvent(new CustomEvent<PublicUrlErrorDetail>(PUBLIC_URL_ERROR_EVENT, { detail: { error, retry } }));
  const virtualLocation = new Proxy({} as Location, {
    get(_target, key) {
      const target = browser.location;
      const internal = new URL(ids.internalHref(target.origin + actualHref()), target.origin);
      if (key === "assign" || key === "replace") return (href: string) => target[key](ids.publicHref(href));
      if (key === "toString") return () => internal.href;
      if (key === "href" || key === "pathname" || key === "search" || key === "hash") return internal[key];
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const virtualHistory = new Proxy(browser.history, {
    get(target, key) {
      if (key === "pushState" || key === "replaceState") return (state: unknown, unused: string, url?: string | URL | null) => {
        if (url == null) {
          // only the state changes: the entry keeps its query
          const [kept] = hideQuery(withAliases(state, actualHref()), stashedQuery() || "?");
          target[key](kept, unused, url);
          return;
        }
        const [kept, shown] = hideQuery(withAliases(state, String(url)), ids.publicHref(String(url)));
        target[key](kept, unused, shown);
      };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const virtualWindow = new Proxy(browser, {
    get(target, key) {
      if (key === "location") return virtualLocation;
      if (key === "history") return virtualHistory;
      if (key === "addEventListener") return (type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean) => {
        if (type !== "popstate") return target.addEventListener(type, listener, options);
        const wrapped: EventListener = event => {
          const ticket = ++generation;
          // Each entry carries its own address pairs, so Back after a reload
          // remains synchronous and preserves React Router's POP/guard indexes.
          ids.restoreHistorySnapshot(browser.history.state?.[historyKey]);
          const complete = () => {
            if (ticket !== generation) return;
            const canonical = ids.publicHref(actualHref());
            if (canonical !== actualHref() || browser.location.search) {
              const [state, shown] = hideQuery(withAliases(target.history.state, actualHref()), canonical);
              target.history.replaceState(state, "", shown);
            }
            if (typeof listener === "function") listener(event); else listener.handleEvent(event);
          };
          if (ids.isPrepared(actualHref())) complete();
          else void ids.prepare(actualHref()).then(complete).catch(error => {
            if (ticket === generation) report(error, () => { void ids.prepare(actualHref()).then(complete).catch(failure => { if (ticket === generation) report(failure, () => browser.location.reload()); }); });
          });
        };
        listeners.set(listener, wrapped);
        target.addEventListener(type, wrapped, options);
      };
      if (key === "removeEventListener") return (type: string, listener: EventListenerOrEventListenerObject, options?: EventListenerOptions | boolean) => {
        const wrapped = type === "popstate" ? listeners.get(listener) : undefined;
        target.removeEventListener(type, wrapped ?? listener, options);
        if (wrapped) listeners.delete(listener);
      };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const router = createBrowserRouter(routes, { window: virtualWindow });
  const navigate = router.navigate.bind(router);
  router.navigate = (async (to: To | number | null, options?: RouterNavigateOptions) => {
    const ticket = ++generation;
    if (typeof to === "number") return navigate(to);
    if (to == null) return navigate(to, options);
    try {
      const addresses = [hrefOf(to)];
      mapBackAddresses(options?.state, href => { addresses.push(href); return href; });
      const pending = addresses.filter(href => !ids.isPrepared(href));
      if (pending.length) await Promise.all(pending.map(href => ids.prepare(href)));
      if (ticket !== generation) return;
      const state = mapBackAddresses(options?.state, href => ids.internalHref(href));
      return navigate(translateTo(to, href => ids.internalHref(href)), state === options?.state ? options : { ...options, state });
    } catch (error) {
      if (ticket === generation) report(error, () => { void router.navigate(to, options); });
    }
  }) as typeof router.navigate;
  const createHref = router.createHref.bind(router);
  router.createHref = to => ids.publicHref(createHref(to));
  return router;
}
