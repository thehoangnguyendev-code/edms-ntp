import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scrollTop = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));

vi.mock('@/app/layout/sidebar/Sidebar', () => ({ Sidebar: () => null }));
vi.mock('@/app/layout/header/Header', () => ({ Header: () => null }));
vi.mock('@/app/layout/footer/Footer', () => ({ Footer: () => null }));
vi.mock('@/app/layout/NetworkStatusMonitor', () => ({ NetworkStatusMonitor: () => null }));
vi.mock('@/app/layout/ServiceStatusMonitor', () => ({ ServiceStatusMonitor: () => null }));
vi.mock('@/app/layout/header/NotificationDock', () => ({ NotificationDock: () => null }));
vi.mock("@/features/auth/components/SessionTimeoutModal", async (importOriginal) => {
  const all: any = await ((() => ({ SessionTimeoutModal: () => null, SessionReplacedModal: () => null })) as (...args: any[]) => any)(importOriginal);
  return { SessionTimeoutModal: all.SessionTimeoutModal };
});
vi.mock("@/features/auth/components/SessionReplacedModal", async (importOriginal) => {
  const all: any = await ((() => ({ SessionTimeoutModal: () => null, SessionReplacedModal: () => null })) as (...args: any[]) => any)(importOriginal);
  return { SessionReplacedModal: all.SessionReplacedModal };
});
vi.mock('@/components/ui/scroll-to-top/ScrollToTop', () => ({
  ScrollToTop: (props: Record<string, unknown>) => {
    scrollTop.props = props;
    return <button data-testid="scroll-top">Top</button>;
  },
}));
vi.mock('@/app/layout/main-layout/useNavigation', () => ({ useNavigation: () => ({ activeId: '', handleNavigate: vi.fn() }) }));
vi.mock('@/app/layout/main-layout/useResponsiveSidebar', () => ({
  useResponsiveSidebar: () => ({ isSidebarCollapsed: false, isMobileMenuOpen: false, toggleSidebar: vi.fn(), closeMobileMenu: vi.fn() }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', username: 'ada' }, logout: vi.fn(), isAuthenticated: false }) }));
vi.mock('@/api/auth', () => ({ authApi: {} }));
vi.mock('@/api/settings', () => ({ settingsApi: {} }));
vi.mock('@/api/userUiPreferences', () => ({
  NOTIFICATION_DOCK_PREFERENCE: 'notification-dock',
  userUiPreferencesApi: { get: vi.fn().mockResolvedValue({}), save: vi.fn().mockResolvedValue(undefined) },
}));

import { MainLayout } from '@/app/layout/main-layout/MainLayout';

const Page = () => {
  const navigate = useNavigate();
  return (
    <div>
      <h1>List</h1>
      <button type="button" onClick={() => navigate('/documents?page=2')}>Next page</button>
      <button type="button" onClick={() => navigate('/other')}>Other screen</button>
    </div>
  );
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() { /* unused */ } disconnect() { /* unused */ } });
  vi.stubGlobal('IntersectionObserver', class { observe() { /* unused */ } disconnect() { /* unused */ } });
  HTMLElement.prototype.scrollTo = vi.fn() as unknown as typeof HTMLElement.prototype.scrollTo;
  render(
    <MemoryRouter initialEntries={['/documents']}>
      <Routes><Route element={<MainLayout />}><Route path="documents" element={<Page />} /><Route path="other" element={<Page />} /></Route></Routes>
    </MemoryRouter>,
  );
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('MainLayout keeps the reader where they are while the table of the same screen changes', () => {
  it('does not scroll to the top when only the query string changes (the page, the sort or a filter)', async () => {
    const scrollTo = HTMLElement.prototype.scrollTo as unknown as ReturnType<typeof vi.fn>;
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))); });
    scrollTo.mockClear();
    fireEvent.click(screen.getByText('Next page'));
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))); });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('still starts a different screen at the top', async () => {
    const scrollTo = HTMLElement.prototype.scrollTo as unknown as ReturnType<typeof vi.fn>;
    scrollTo.mockClear();
    fireEvent.click(screen.getByText('Other screen'));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' }));
  });
});
