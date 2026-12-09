import '@testing-library/jest-dom/vitest';
import { beforeEach, vi } from 'vitest';
// from the dom package, not the react one: loading React here would come before the AnimationEvent shim some tests declare with vi.hoisted
import { configure } from '@testing-library/dom';
import { setCatalogLanguage } from './src/i18n/catalog';

// waitFor/findBy give up after 1 second by default. When the whole suite runs at once a screen can take longer than that to
// settle, and the test failed for time, not for what it checks (the same reason testTimeout is 30 seconds in vitest.config.ts).
configure({ asyncUtilTimeout: 5000 });

// `tr` reads the last language painted by the provider; a test that switches language must not leak that state into
// the next test, which expects the English fallback.
beforeEach(() => setCatalogLanguage('en'));

// Each test starts a fresh view session. Persistence across unmount/Back is tested
// inside a test; an unrelated test must not inherit the previous one's active tab.
beforeEach(() => {
  for (const key of Object.keys(window.sessionStorage)) {
    if (key.startsWith('eqms.navigation.') || (key.startsWith('eqms.list.') && key.includes('.view:'))) {
      window.sessionStorage.removeItem(key);
    }
  }
});

// No test reaches the CDN of the icon libraries: the newest icons are read from there while the application runs (see remoteIcons.tsx), and a test that wants them
// stubs fetch itself. Without this a test that opens the icon picker would make a real request.
const realFetch = globalThis.fetch?.bind(globalThis);
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.includes('cdn.jsdelivr.net')) return Promise.reject(new TypeError('The icon CDN is not reached by the tests'));
  return realFetch ? realFetch(input, init) : Promise.reject(new TypeError('fetch is not available'));
}) as typeof fetch;

// A table asks the server for the saved column layout of the person. No server answers in a test, and the hook then tries again after a delay,
// which could fire after the test environment was removed ("window is not defined" in CI). Every test gets "nothing saved" at once; a test that
// checks saved layouts mocks the API itself.
vi.mock('@/api/tablePreferences', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./src/api/tablePreferences')>();
  return { ...actual, tablePreferencesApi: { ...actual.tablePreferencesApi, get: async () => [] } };
});
