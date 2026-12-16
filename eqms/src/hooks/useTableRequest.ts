import { useCallback, useState } from "react";
import type { ServerPageResponse, ServerQuery } from "./useServerTable";

export function withPageRecovery<T>(request: (params: ServerQuery, signal?: AbortSignal) => Promise<ServerPageResponse<T>>) {
  return async (params: ServerQuery, signal?: AbortSignal) =>
    recoverEmptyPage(await request(params, signal));
}

// Some endpoints echo the requested page even after the last row on it was removed.
// useServerTable follows a corrected page number with a new request using the same filters.
export function recoverEmptyPage<T>(result: ServerPageResponse<T>): ServerPageResponse<T> {
  const { page, totalPages } = result.pagination;
  const lastPage = Math.max(1, totalPages);
  return page > lastPage && result.data.length === 0
    ? { ...result, pagination: { ...result.pagination, page: lastPage } }
    : result;
}

/** Keep the inline error in sync with the same request that supplies the visible rows. */
export function useTableRequest<T>(
  request: (params: ServerQuery) => Promise<ServerPageResponse<T>>,
  describe: (error: unknown) => string,
) {
  const [error, setError] = useState("");
  const fetcher = useCallback(async (params: ServerQuery, signal?: AbortSignal) => {
    try {
      const result = await request(params);
      if (!signal?.aborted) setError("");
      return result;
    } catch (failure) {
      if (!signal?.aborted) setError(describe(failure));
      throw failure;
    }
  }, [request, describe]);
  return { fetcher, error, clearError: () => setError("") };
}
