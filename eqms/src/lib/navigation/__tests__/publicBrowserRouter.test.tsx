import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { RouterProvider, useParams, useLocation, useNavigate, useBlocker, Link, type RouteObject } from "react-router-dom";
import { browserQuery, createPublicBrowserRouter } from "@/lib/navigation/publicBrowserRouter";
// These tests are about identifiers; the menu-based public paths have their own test (publicPaths.test.ts).
vi.mock("@/lib/navigation/publicPaths", () => ({ toPublicPath: (path: string) => path, toInternalPath: (path: string) => path }));
import { PublicIdentifiers } from "@/lib/navigation/publicIdentifiers";
const uuid = "9cf5e728-3d7d-4532-ae0a-234e422668fa";
const uuid2 = "117be1da-2308-4bba-9e2a-715c731344ba";
const code = "k7P2mQ9xR4vN";
const code2 = "0123456789aB";
let routers: Awaited<ReturnType<typeof createPublicBrowserRouter>>[] = [];
afterEach(() => { cleanup(); routers.forEach(router => router.dispose()); routers = []; window.history.replaceState(null, "", "/"); });
const ids = () => new PublicIdentifiers(async () => [{ uuid, publicId: code }, { uuid: uuid2, publicId: code2 }], window.location.origin);
function Page() {
  const params = useParams(); const location = useLocation(); const navigate = useNavigate();
  const blocker = useBlocker(({ historyAction }) => historyAction === "POP");
  return <><div data-testid="id">{params.id}</div><div data-testid="path">{location.pathname}{location.search}</div>
    <div data-testid="state">{JSON.stringify(location.state)}</div><div data-testid="blocker">{blocker.state}</div>
    <button onClick={() => void navigate(`/documents/${uuid2}?tab=Review&page=3`, { state: { from: "/documents/all?page=4", selection: [uuid] } })}>Next</button>
    <button onClick={() => void navigate(-1)}>Back</button>
    <button onClick={() => blocker.state === "blocked" && blocker.proceed()}>Leave</button>
    <button onClick={() => blocker.state === "blocked" && blocker.reset()}>Stay</button>
    <Link to={`/documents/${uuid2}`}>Other</Link></>;
}
const routes: RouteObject[] = [{ path: "/documents/:id", element: <Page /> }, { path: "/documents/:id/edit", element: <Page /> }];
async function open(path: string, registry = ids()) {
  window.history.replaceState(null, "", path);
  const router = await createPublicBrowserRouter(routes, window, registry); routers.push(router);
  render(<RouterProvider router={router} />);
  return router;
}
describe("public address data router", () => {
  it("canonicalizes legacy links without changing internal params or adding history entries", async () => {
    const length = window.history.length;
    await open(`/documents/${uuid}?tab=Review&page=3#anchor`);
    expect(window.location.pathname).toBe(`/documents/${code}`);
    expect(screen.getByTestId("id")).toHaveTextContent(uuid);
    expect(screen.getByTestId("path")).toHaveTextContent(`/documents/${uuid}?tab=Review&page=3`);
    // the query of a link opened from elsewhere leaves the address bar at once; the screen still has it
    expect(window.location.search).toBe("");
    expect(browserQuery()).toBe("?tab=Review&page=3");
    expect(window.location.hash).toBe("#anchor");
    expect(window.history.length).toBe(length);
  });
  it("opens a public bookmark in a fresh registry", async () => {
    await open(`/documents/${code}`);
    expect(screen.getByTestId("id")).toHaveTextContent(uuid);
    expect(window.location.pathname).toBe(`/documents/${code}`);
  });
  it("preserves state, tab, page, POP blocking and history after public navigation", async () => {
    await open(`/documents/${uuid}?page=4`);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(window.location.pathname).toBe(`/documents/${code2}`));
    expect(screen.getByTestId("id")).toHaveTextContent(uuid2);
    expect(screen.getByTestId("state")).toHaveTextContent('"from":"/documents/all?page=4"');
    expect(screen.getByTestId("state")).toHaveTextContent(uuid);
    expect(window.location.search).toBe("");
    expect(screen.getByTestId("path")).toHaveTextContent(`/documents/${uuid2}?tab=Review&page=3`);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByTestId("blocker")).toHaveTextContent("blocked"));
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.getByTestId("blocker")).toHaveTextContent("unblocked"));
    expect(screen.getByTestId("id")).toHaveTextContent(uuid2);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByTestId("blocker")).toHaveTextContent("blocked"));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(screen.getByTestId("id")).toHaveTextContent(uuid));
    // Back brings the query of the earlier entry back, still out of the address bar
    expect(screen.getByTestId("path")).toHaveTextContent(`/documents/${uuid}?page=4`);
    expect(window.location.search).toBe("");
    expect(window.location.pathname).toBe(`/documents/${code}`);
  });
  it("keeps the query of the entry over a reload, and over a change of the state alone", async () => {
    const first = await open(`/documents/${uuid}?status=Inactive&search=Nguyen`);
    expect(window.location.href).not.toContain("Nguyen");
    window.history.replaceState({ ...window.history.state, extra: 1 }, "");
    expect(browserQuery()).toBe("?status=Inactive&search=Nguyen");
    // a reload: the address bar has no query, the tab still has the entry and its state
    cleanup(); first.dispose(); routers = routers.filter(r => r !== first);
    const router = await createPublicBrowserRouter(routes, window, ids()); routers.push(router);
    render(<RouterProvider router={router} />);
    expect(screen.getByTestId("path")).toHaveTextContent(`/documents/${uuid}?status=Inactive&search=Nguyen`);
    expect(window.location.search).toBe("");
    // the screen changes its filter: still nothing in the address bar
    await act(async () => { await router.navigate(`/documents/${uuid}?status=Active`, { replace: true }); });
    expect(screen.getByTestId("path")).toHaveTextContent(`/documents/${uuid}?status=Active`);
    expect(window.location.search).toBe("");
    expect(browserQuery()).toBe("?status=Active");
    // without a query the entry carries none
    await act(async () => { await router.navigate(`/documents/${uuid}`, { replace: true }); });
    expect(browserQuery()).toBe("");
  });
  it("links keep their query, so a link opened in a new tab still opens with it", async () => {
    const router = await open(`/documents/${uuid}`);
    expect(router.createHref({ pathname: `/documents/${uuid2}`, search: "?tab=Review", hash: "", state: null, key: "k" })).toBe(`/documents/${code2}?tab=Review`);
  });
  it("only commits the last of two pending navigations", async () => {
    const registry = ids();
    const router = await open(`/documents/${uuid}`, registry);
    await act(async () => { await Promise.all([router.navigate(`/documents/${uuid2}`), router.navigate(`/documents/${uuid}/edit`)]); });
    expect(window.location.pathname).toBe(`/documents/${code}/edit`);
  });
  it("keeps Back journal addresses internal even when callers read the real browser URL", async () => {
    const router = await open(`/documents/${uuid}`);
    const options = { state: { from: window.location.pathname + "?page=5", workspaceState: { returnTo: `/documents/${code2}?tab=Review` }, draft: { id: uuid2 }, filter: "kept" } };
    await act(async () => { await router.navigate(`/documents/${uuid2}`, options); });
    expect(router.state.location.state.from).toBe(`/documents/${uuid}?page=5`);
    expect(router.state.location.state.workspaceState.returnTo).toBe(`/documents/${uuid2}?tab=Review`);
    expect(router.state.location.state.draft).toBe(options.state.draft);
    expect(options.state.from).toBe(`/documents/${code}?page=5`);
  });
  it("a lookup failure leaves the current page/state mounted and retry can complete", async () => {
    let fail = true;
    const registry = new PublicIdentifiers(async identifiers => {
      if (identifiers.includes(uuid2)) { if (fail) throw Error("offline"); return [{ uuid: uuid2, publicId: code2 }]; }
      return [{ uuid, publicId: code }];
    }, window.location.origin);
    const router = await open(`/documents/${uuid}`, registry);
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener("eqms:public-url-error", listener);
    try {
      await act(async () => { await router.navigate(`/documents/${uuid2}`); });
      expect(window.location.pathname).toBe(`/documents/${code}`);
      expect(screen.getByTestId("id")).toHaveTextContent(uuid);
      expect(events).toHaveLength(1);
      fail = false;
      await act(async () => { events[0].detail.retry(); });
      await waitFor(() => expect(window.location.pathname).toBe(`/documents/${code2}`));
    } finally { window.removeEventListener("eqms:public-url-error", listener); }
  });
  it("ignores failure from an older lookup after a newer navigation commits", async () => {
    let rejectOld: ((reason: unknown) => void) | undefined;
    const registry = new PublicIdentifiers(async identifiers => {
      if (identifiers.includes(uuid2)) return new Promise((_resolve, reject) => { rejectOld = reject; });
      return [{ uuid, publicId: code }];
    }, window.location.origin);
    const router = await open(`/documents/${uuid}`, registry);
    const errors = vi.fn(); window.addEventListener("eqms:public-url-error", errors);
    try {
      let old: Promise<void>;
      await act(async () => {
        old = router.navigate(`/documents/${uuid2}`);
        await Promise.resolve(); await Promise.resolve();
        await router.navigate(`/documents/${uuid}/edit`);
        rejectOld?.(new Error("obsolete failure"));
        await old;
      });
      expect(window.location.pathname).toBe(`/documents/${code}/edit`);
      expect(errors).not.toHaveBeenCalled();
    } finally { window.removeEventListener("eqms:public-url-error", errors); }
  });
  it("does not patch global history or window location", async () => {
    const push = window.history.pushState; const replace = window.history.replaceState;
    await open(`/documents/${uuid}`);
    expect(window.history.pushState).toBe(push); expect(window.history.replaceState).toBe(replace);
  });
});
