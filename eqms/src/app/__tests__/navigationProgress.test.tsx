import React, { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createMemoryRouter, Route, RouterProvider, Routes, useLocation } from 'react-router-dom';
import { RouteFade } from '../layout/main-layout/RouteFade';
import { forProgressDisplay, loadPage, NavigationProgressBar, registerWrappedPage, routeLazy, shouldLoadPage, useProgressRoutes } from '../routes/navigationProgress';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function setup(enabled = true) {
  let resolve!: () => void;
  const pending = new Promise<void>(done => { resolve = done; });
  const load = vi.fn(async () => {
    await pending;
    return { default: () => <p>Details</p> };
  });
  const Details = routeLazy(load);
  const Wrapper = () => <Details />;
  registerWrappedPage(Wrapper, Details);
  const Other = routeLazy(async () => ({ default: () => <p>Other</p> }));
  const locationEffect = vi.fn();
  function Start() {
    const location = useLocation();
    React.useEffect(() => { locationEffect(location); }, [location]);
    return <p>Start</p>;
  }
  function Shell() {
    const location = useLocation();
    const pages = <Routes location={location}>
      <Route path="/" element={<Start />} />
      <Route path="/details/:id" element={<Suspense fallback={<p>Loading</p>}><Wrapper /></Suspense>} />
      <Route path="/other" element={<Other />} />
    </Routes>;
    useProgressRoutes(pages.props.children);
    return <>{enabled && <NavigationProgressBar />}
      <RouteFade routeKey={location.pathname} disabled={enabled}>{pages}</RouteFade>
    </>;
  }
  const router = createMemoryRouter([{ path: '*', element: <Shell />, loader: loadPage,
    shouldRevalidate: shouldLoadPage, hydrateFallbackElement: <p>Starting</p> }]);
  const { container } = render(<RouterProvider router={forProgressDisplay(router)} useTransitions={false} />);
  await screen.findByText('Start');
  return { router, resolve, load, locationEffect, bar: container.querySelector('div')! };
}

it('waits for the matched module and the last frame without showing a second loader', async () => {
  const { router, resolve, load, bar, locationEffect } = await setup();
  const original = screen.getByText('Start');
  locationEffect.mockClear();
  let finish!: () => void;
  const finished = new Promise<void>(done => { finish = done; });
  const animate = vi.fn(() => ({ finished, cancel: vi.fn() }));
  Object.defineProperty(bar, 'animate', { value: animate });
  await act(async () => { void router.navigate('/details/7'); });
  expect(load).toHaveBeenCalledTimes(1);
  expect(animate).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  expect(animate).toHaveBeenCalledTimes(2);
  expect(router.state.location.pathname).toBe('/');
  expect(screen.getByText('Start')).toBe(original);
  expect(locationEffect).not.toHaveBeenCalled();
  expect(original.parentElement).toHaveStyle({ opacity: '1' });
  expect(screen.queryByText('Loading')).toBeNull();
  await act(async () => finish());
  expect(screen.getByText('Details').parentElement).toHaveStyle({ opacity: '1' });
  expect(bar.style.transform).toBe('scaleX(0)');
  await act(async () => { await router.navigate('/details/7?q=filter'); });
  expect(animate).toHaveBeenCalledTimes(2);
});

it('keeps ordinary suspense when the setting is off', async () => {
  const { router, resolve } = await setup(false);
  await act(async () => { await router.navigate('/details/7'); });
  expect(screen.getByText('Loading')).toBeTruthy();
  await act(async () => resolve());
  expect(screen.getByText('Details')).toBeTruthy();
});

it('respects reduced motion without skipping the wait for the route module', async () => {
  const { router, resolve, bar } = await setup();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const animate = vi.fn();
  Object.defineProperty(bar, 'animate', { value: animate });
  await act(async () => { void router.navigate('/details/7'); });
  expect(animate).not.toHaveBeenCalled();
  expect(screen.getByText('Start')).toBeTruthy();
  await act(async () => resolve());
  expect(screen.getByText('Details')).toBeTruthy();
});

it('ignores a superseded navigation even without Web Animations', async () => {
  const { router, resolve, bar } = await setup();
  await act(async () => { void router.navigate('/details/7'); });
  expect(bar.style.transform).toBe('scaleX(1)');
  await act(async () => { await router.navigate('/other'); });
  await act(async () => resolve());
  expect(screen.getByText('Other')).toBeTruthy();
  expect(bar.style.transform).toBe('scaleX(0)');
});

it('keeps a blocked page intact and starts loading only after confirmation', async () => {
  const { router, load, resolve, bar } = await setup();
  router.getBlocker('draft', () => true);
  await act(async () => { await router.navigate('/details/7'); });
  expect(router.state.blockers.get('draft')?.state).toBe('blocked');
  expect(load).not.toHaveBeenCalled();
  expect(bar.style.transform).toBe('scaleX(0)');
  await act(async () => { router.state.blockers.get('draft')?.proceed?.(); });
  expect(load).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Start')).toBeTruthy();
  await act(async () => resolve());
  expect(screen.getByText('Details')).toBeTruthy();
  router.deleteBlocker('draft');
  await act(async () => { await router.navigate(-1); });
  expect(screen.getByText('Start')).toBeTruthy();
  expect(bar.style.transform).toBe('scaleX(0)');
});
