import React, { Suspense } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createMemoryRouter, Route, RouterProvider, Routes } from "react-router-dom";

// The app mounts its router with useTransitions={false} (index.tsx). These tests keep why: with the default (a transition), moving to a
// page whose code is still loading leaves the old page on screen with no sign of anything happening; without it the loading
// indicator of the page shows at once and gives way to the page when it is drawn.
afterEach(cleanup);

function setup(useTransitions: boolean | undefined) {
  let finish!: () => void;
  const loaded = new Promise<{ default: React.FC }>((resolve) => { finish = () => resolve({ default: () => <p>Page B</p> }); });
  const PageB = React.lazy(() => loaded);
  // the same element shape on both routes, as in the app: React keeps the Suspense boundary that is already on screen
  const page = (child: React.ReactNode) => <Suspense fallback={<p>Loading page</p>}>{child}</Suspense>;
  const router = createMemoryRouter([{
    path: "*",
    element: (
      <Routes>
        <Route path="/a" element={page(<p>Page A</p>)} />
        <Route path="/b" element={page(<PageB />)} />
      </Routes>
    ),
  }], { initialEntries: ["/a"] });
  render(<RouterProvider router={router} useTransitions={useTransitions} />);
  return { router, finish: async () => { await act(async () => { finish(); await loaded; }); } };
}

it("shows the loading indicator at once when the next page's code is still loading, and the page when it is drawn", async () => {
  const { router, finish } = setup(false);
  expect(screen.getByText("Page A")).toBeTruthy();

  await act(async () => { await router.navigate("/b"); });
  expect(screen.getByText("Loading page")).toBeVisible();
  // React keeps the old page mounted but hidden while the boundary shows its fallback
  expect(screen.getByText("Page A")).not.toBeVisible();

  await finish();
  expect(await screen.findByText("Page B")).toBeTruthy();
  expect(screen.queryByText("Loading page")).toBeNull();
});

it("(the default, a transition) keeps the old page on screen while the next page's code loads: the behaviour that was reported", async () => {
  const { router, finish } = setup(undefined);

  await act(async () => { await router.navigate("/b"); });
  expect(screen.getByText("Page A")).toBeVisible();
  expect(screen.queryByText("Loading page")).toBeNull();

  await finish();
  expect(await screen.findByText("Page B")).toBeTruthy();
});
