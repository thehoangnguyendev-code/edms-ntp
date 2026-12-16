import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { recoverEmptyPage, useTableRequest } from "../useTableRequest";

const page = { data: [1], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } };

it("only lets the active request set or clear an inline error", async () => {
  const request = vi.fn().mockRejectedValueOnce("offline").mockResolvedValue(page);
  const { result } = renderHook(() => useTableRequest(request, String));
  const old = new AbortController();
  old.abort();
  await act(async () => { await expect(result.current.fetcher({})).rejects.toBe("offline"); });
  await act(async () => { await result.current.fetcher({}, old.signal); });
  expect(result.current.error).toBe("offline");
  await act(async () => { await result.current.fetcher({}); });
  request.mockRejectedValueOnce("late");
  await act(async () => { await expect(result.current.fetcher({}, old.signal)).rejects.toBe("late"); });
  expect(result.current.error).toBe("");
});

it("only corrects empty out-of-range pages and stops at page one", () => {
  expect(recoverEmptyPage(page)).toBe(page);
  const empty = { data: [], pagination: { page: 4, limit: 10, total: 13, totalPages: 2 } };
  expect(recoverEmptyPage(empty).pagination.page).toBe(2);
  const none = { data: [], pagination: { ...empty.pagination, total: 0, totalPages: 0, page: 1 } };
  expect(recoverEmptyPage(none)).toBe(none);
});
