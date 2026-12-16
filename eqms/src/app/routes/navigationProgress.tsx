import React, { useLayoutEffect } from 'react';
import { attachHeaderBar, cancelPreparation, headerBar as bar, startProgress, takePreparation } from '@/lib/navigation/headerProgress';
import { PUBLIC_URL_ERROR_EVENT } from '@/lib/navigation/publicBrowserRouter';
import { createRoutesFromChildren, matchRoutes, useLocation, type RouterProviderProps, type LoaderFunctionArgs, type ShouldRevalidateFunction } from 'react-router-dom';

// Only load the matched JS module. The router still mounts the page, its guards
// and its data hooks in their normal order, once navigation commits.
const loaders = new WeakMap<object, () => Promise<unknown>>();

// Some routes construct their lazy child inside a component using route hooks.
export function registerWrappedPage(wrapper: object, page: object) {
  const load = loaders.get(page);
  if (load) loaders.set(wrapper, load);
}

export function routeLazy<P extends object>(load: () => Promise<{ default: React.ComponentType<P> }>) {
  let pending: ReturnType<typeof load> | undefined;
  let ready: React.ComponentType<P> | undefined;
  const preload = () => pending ??= load().then(module => {
    ready = module.default;
    return module;
  });
  const LazyPage = React.lazy(preload);
  function RoutePage(props: P) {
    // Keep React.lazy for ordinary navigation. Pick once per mount so a
    // later preload cannot replace an already mounted page or reset its form.
    const [Page] = React.useState(() => ready ?? LazyPage);
    return <Page {...props} />;
  }
  loaders.set(RoutePage, preload);
  return RoutePage;
}

function collect(node: React.ReactNode, result: Set<() => Promise<unknown>>) {
  React.Children.forEach(node, child => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return;
    if (typeof child.type === 'function') {
      const load = loaders.get(child.type);
      if (load) result.add(load);
    }
    collect(child.props.children, result);
  });
}

let lookup: ((path: string) => Set<() => Promise<unknown>>) | undefined;

type DataRouter = RouterProviderProps['router'];

// Only the header needs to react to a pending page load. Publishing that
// intermediate state to <Routes location={...}> recreates the old location
// and re-runs effects on the outgoing page. Keep the real router untouched,
// including its blockers, other subscribers, errors and final navigation.
export function forProgressDisplay(router: DataRouter): DataRouter {
  const subscribe: DataRouter['subscribe'] = notify => {
    let displayed = router.state;
    return router.subscribe((next, options) => {
      if ([...next.blockers.values()].some(blocker => blocker.state === 'blocked')) cancelPreparation();
      if (bar && next.navigation.state === 'loading' && !next.navigation.formMethod &&
          next.navigation.location.pathname !== displayed.location.pathname &&
          !options.deletedFetchers.length &&
          (Object.keys(next) as (keyof typeof next)[]).every(key =>
            key === 'navigation' || next[key] === displayed[key])) return;
      displayed = next;
      notify(next, options);
    });
  };
  return Object.create(router, { subscribe: { value: subscribe } });
}

export function useProgressRoutes(children: React.ReactNode) {
  useLayoutEffect(() => {
    let routes: ReturnType<typeof createRoutesFromChildren> | undefined;
    lookup = path => {
      routes ??= createRoutesFromChildren(children);
      const loads = new Set<() => Promise<unknown>>();
      for (const match of matchRoutes(routes, path) ?? []) collect(match.route.element, loads);
      return loads;
    };
    return () => { lookup = undefined; };
  }, [children]);
}

export function NavigationProgressBar() {
  const { key } = useLocation();
  useLayoutEffect(() => {
    // The loader can resolve a frame before React commits the new screen.
    cancelPreparation();
    if (bar) bar.style.transform = 'scaleX(0)';
    window.addEventListener(PUBLIC_URL_ERROR_EVENT, cancelPreparation);
    return () => window.removeEventListener(PUBLIC_URL_ERROR_EVENT, cancelPreparation);
  }, [key]);
  return <div ref={attachHeaderBar} aria-hidden="true"
    className="h-full origin-left bg-emerald-500" style={{ transform: 'scaleX(0)' }} />;
}

export const shouldLoadPage: ShouldRevalidateFunction = ({ currentUrl, nextUrl }) =>
  !!bar && currentUrl.pathname !== nextUrl.pathname;

export async function loadPage({ request }: LoaderFunctionArgs) {
  const target = bar;
  if (!target || request.signal.aborted) return null;
  const loads = lookup?.(new URL(request.url).pathname);
  if (!loads?.size) {
    cancelPreparation();
    return null;
  }
  const prepared = takePreparation();
  let animation = prepared ? prepared.animation : startProgress(target);
  const cancel = () => {
    animation?.cancel();
    target.style.transform = 'scaleX(0)';
  };
  request.signal.addEventListener('abort', cancel, { once: true });
  try {
    // A failed import is surfaced by the existing page error boundary.
    await Promise.allSettled([...loads].map(load => load()));
    if (animation && !request.signal.aborted && target === bar) {
      const current = getComputedStyle(target).transform;
      animation.cancel();
      animation = target.animate([{ transform: current }, { transform: 'scaleX(1)' }],
        { duration: 180, easing: 'ease-out', fill: 'forwards' });
      await animation.finished.catch(() => undefined);
    }
  } finally {
    request.signal.removeEventListener('abort', cancel);
    if (!request.signal.aborted && target === bar) {
      target.style.transform = 'scaleX(1)';
      animation?.cancel();
    }
  }
  return null;
}
