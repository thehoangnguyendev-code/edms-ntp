import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useNavigateWithLoading } from "../useNavigateWithLoading";
import { attachHeaderBar, cancelPreparation } from "@/lib/navigation/headerProgress";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));

function deferred() {
  let resolve!: (value: object) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<object>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

beforeEach(() => attachHeaderBar(document.createElement("div")));
afterEach(() => { attachHeaderBar(null); navigate.mockReset(); });

it("moves at once when the header shows the progress, without covering the page", () => {
  const { result } = renderHook(() => useNavigateWithLoading());
  act(() => result.current.navigateTo("/a", { state: { from: "/list" } }));
  expect(navigate).toHaveBeenCalledWith("/a", { state: { from: "/list" } });
  expect(result.current.isNavigating).toBe(false);
});

it("keeps the page while the next one is prepared", async () => {
  const data = deferred();
  const { result } = renderHook(() => useNavigateWithLoading());
  let done!: Promise<object>;
  act(() => { done = result.current.navigateToPrepared("/a", () => data.promise, { state: { from: "/list" } }); });
  expect(result.current.isNavigating).toBe(false);
  expect(navigate).not.toHaveBeenCalled();
  await act(async () => { data.resolve({ preloaded: 1 }); await done; });
  expect(navigate).toHaveBeenCalledWith("/a", { state: { from: "/list", preloaded: 1 } });
});

it("opens only the last page asked for", async () => {
  const first = deferred(), second = deferred();
  const { result } = renderHook(() => useNavigateWithLoading());
  let a!: Promise<object>, b!: Promise<object>;
  act(() => {
    a = result.current.navigateToPrepared("/first", () => first.promise);
    b = result.current.navigateToPrepared("/second", () => second.promise);
  });
  await act(async () => { second.resolve({}); await b; first.resolve({}); await a; });
  expect(navigate.mock.calls.map(call => call[0])).toEqual(["/second"]);
});

it("does not pull the person back after they went elsewhere, even when the preparation fails", async () => {
  const data = deferred();
  const { result } = renderHook(() => useNavigateWithLoading());
  let done!: Promise<object>;
  act(() => { done = result.current.navigateToPrepared("/a", () => data.promise); });
  cancelPreparation();
  await act(async () => { data.reject(new Error("no")); await done; });
  expect(navigate).not.toHaveBeenCalled();
});

it("reports a failed preparation so the screen can open the page without it", async () => {
  const data = deferred();
  const { result } = renderHook(() => useNavigateWithLoading());
  let done!: Promise<object>;
  act(() => { done = result.current.navigateToPrepared("/a", () => data.promise); });
  data.reject(new Error("no"));
  await expect(done).rejects.toThrow("no");
});

it("covers the page as before when the header progress is off", () => {
  attachHeaderBar(null);
  const { result } = renderHook(() => useNavigateWithLoading());
  act(() => { void result.current.navigateToPrepared("/a", () => new Promise<object>(() => {})); });
  expect(result.current.isNavigating).toBe(true);
});
