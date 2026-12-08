import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import apiClient, { ACCOUNT_NOTICE_STORAGE_KEY } from '@/lib/api-client';
import { SESSION_ENDED_EVENT } from '@/lib/navigation/routeRedirect';

const refuse = (code: string): AxiosAdapter => async (config) => {
  throw new AxiosError('refused', 'ERR_BAD_REQUEST', config, null, { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { code } });
};

afterEach(() => { sessionStorage.clear(); });

describe('a session that reached its maximum duration', () => {
  it.each(['/documents', '/auth/reauthenticate', '/auth/refresh'])('signs out and says why (%s)', async (url) => {
    const ended = vi.fn();
    window.addEventListener(SESSION_ENDED_EVENT, ended);
    await expect(apiClient.post(url, {}, { adapter: refuse('SESSION_MAX_LIFETIME') })).rejects.toBeTruthy();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sessionStorage.getItem(ACCOUNT_NOTICE_STORAGE_KEY)!).title).toBe('Session Ended');
    window.removeEventListener(SESSION_ENDED_EVENT, ended);
  });
});
