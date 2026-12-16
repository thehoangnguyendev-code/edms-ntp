import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedPollingResource } from '../sharedPollingResource';

const INTERVAL = 30_000;

describe('createSharedPollingResource first load', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const failing = (times: number) => {
    let calls = 0;
    return vi.fn(async () => {
      calls += 1;
      if (calls <= times) throw new Error('server is starting');
      return 'loaded';
    });
  };

  it('asks again soon, waiting longer each time, until the first answer arrives', async () => {
    const loader = failing(2);
    const resource = createSharedPollingResource(loader, INTERVAL, { firstLoadRetryMs: 1_000 });
    const stop = resource.subscribe(() => undefined);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(loader).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loader).toHaveBeenCalledTimes(3);
    expect(resource.getSnapshot()).toBe('loaded');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(loader).toHaveBeenCalledTimes(3);
    stop();
  });

  it('stops asking when nobody is listening any more', async () => {
    const loader = failing(10);
    const resource = createSharedPollingResource(loader, INTERVAL, { firstLoadRetryMs: 1_000 });
    const stop = resource.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    stop();

    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('waits for the normal interval when no retry is asked for', async () => {
    const loader = failing(1);
    const resource = createSharedPollingResource(loader, INTERVAL);
    const stop = resource.subscribe(() => undefined);

    await vi.advanceTimersByTimeAsync(INTERVAL - 1);
    expect(loader).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(loader).toHaveBeenCalledTimes(2);
    stop();
  });
});
