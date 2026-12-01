import { createBrowserRouter, parsePath, type RouteObject, type To, type RouterNavigateOptions } from "react-router-dom";
import { PublicIdentifiers, publicIdentifiers } from "./publicIdentifiers";

export const PUBLIC_URL_ERROR_EVENT = "eqms:public-url-error";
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
  const actualHref = () => browser.location.pathname + browser.location.search + browser.location.hash;
  const historyKey = "__eqmsPublicIdentifiersV1";
  const withAliases = (state: unknown, href: string) => {
    const aliases = ids.historySnapshot(href);
    return aliases.length ? { ...(state && typeof state === "object" ? state : {}), [historyKey]: aliases } : state;
  };
  await ids.prepare(actualHref());
  const initial = ids.publicHref(actualHref());
  if (initial !== actualHref() || ids.historySnapshot(actualHref()).length) browser.history.replaceState(withAliases(browser.history.state, actualHref()), "", initial);

  let generation = 0;
  const listeners = new Map<EventListenerOrEventListenerObject, EventListener>();
  const report = (error: unknown, retry: () => void) => browser.dispatchEvent(new CustomEvent<PublicUrlErrorDetail>(PUBLIC_URL_ERROR_EVENT, { detail: { error, retry } }));
  const virtualLocation = new Proxy({} as Location, {
    get(_target, key) {
      const target = browser.location;
      const internal = new URL(ids.internalHref(target.href), target.origin);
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
        target[key](withAliases(state, url == null ? actualHref() : String(url)), unused, url == null ? url : ids.publicHref(String(url)));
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
            if (canonical !== actualHref()) target.history.replaceState(withAliases(target.history.state, actualHref()), "", canonical);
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
