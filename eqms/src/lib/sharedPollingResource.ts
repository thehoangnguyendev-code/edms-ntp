export interface SharedPollingResource<T> {
  getSnapshot: () => T | undefined;
  subscribe: (listener: () => void) => () => void;
  refresh: () => Promise<void>;
}

/**
 * One loader/timer per resource, even when many components consume it.
 * `firstLoadRetryMs`: while nothing has been loaded yet, a failed load is asked again after this long, then after twice as long and so on up to
 * the interval, so that a screen opened while the server is starting does not stay on its stored copy for a whole interval.
 */
export const createSharedPollingResource = <T>(loader: () => Promise<T>, intervalMs: number, options: { firstLoadRetryMs?: number } = {}): SharedPollingResource<T> => {
  let snapshot: T | undefined;
  let inFlight: Promise<void> | null = null;
  let timer: number | null = null;
  let subscribers = 0;
  const listeners = new Set<() => void>();
  let retryTimer: number | null = null;
  let retryMs = options.firstLoadRetryMs;

  const retryFirstLoad = () => {
    if (retryMs === undefined || snapshot !== undefined || retryTimer !== null || subscribers === 0) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      void refresh();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, intervalMs);
  };
  const notify = () => listeners.forEach((listener) => listener());
  const refresh = async (): Promise<void> => {
    if (inFlight) return inFlight;
    inFlight = loader().then((value) => {
      snapshot = value;
      notify();
    }).catch(() => {
      // Keep the last verified snapshot during transient outages.
      retryFirstLoad();
    }).finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
  const stop = () => {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    retryTimer = null;
    retryMs = options.firstLoadRetryMs;
  };
  const start = () => {
    if (timer !== null) return;
    void refresh();
    timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, intervalMs);
  };
  const handleVisibility = () => {
    if (!document.hidden && subscribers > 0) void refresh();
  };
  document.addEventListener('visibilitychange', handleVisibility);

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      subscribers += 1;
      start();
      return () => {
        listeners.delete(listener);
        subscribers = Math.max(0, subscribers - 1);
        if (subscribers === 0) stop();
      };
    },
    refresh,
  };
};
