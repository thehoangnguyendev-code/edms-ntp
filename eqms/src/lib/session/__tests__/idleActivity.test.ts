import { afterEach, describe, expect, it, vi } from 'vitest';
import { EDITOR_ACTIVITY_MESSAGE, latestActivity, listenForEditorActivity, shareActivity } from '@/lib/session/idleActivity';

const say = (data: unknown, source: Window | null) => window.dispatchEvent(new MessageEvent('message', { data, source }));

afterEach(() => { document.body.innerHTML = ''; window.localStorage.clear(); });

describe('activity for the idle lock', () => {
  it('counts what an editor of this page reports', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const onActivity = vi.fn();
    const stop = listenForEditorActivity(onActivity);
    say({ type: EDITOR_ACTIVITY_MESSAGE }, frame.contentWindow);
    expect(onActivity).toHaveBeenCalledTimes(1);
    stop();
    say({ type: EDITOR_ACTIVITY_MESSAGE }, frame.contentWindow);
    expect(onActivity).toHaveBeenCalledTimes(1);
  });

  it('does not believe a message that is not from a frame of this page, or of another kind', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const onActivity = vi.fn();
    const stop = listenForEditorActivity(onActivity);
    say({ type: EDITOR_ACTIVITY_MESSAGE }, window);
    say({ type: EDITOR_ACTIVITY_MESSAGE }, null);
    say({ type: 'something-else' }, frame.contentWindow);
    say(null, frame.contentWindow);
    expect(onActivity).not.toHaveBeenCalled();
    stop();
  });

  it('takes the latest of this tab and of the other tabs', () => {
    expect(latestActivity(1_000)).toBe(1_000);
    shareActivity(50_000);
    expect(latestActivity(1_000)).toBe(50_000);
    expect(latestActivity(90_000)).toBe(90_000);
  });
});
