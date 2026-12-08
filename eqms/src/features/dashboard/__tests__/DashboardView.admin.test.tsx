import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardAdminStats, DashboardSummary, DashboardSystemMonitoring } from '@/features/dashboard/api/dashboard';

const api = vi.hoisted(() => ({
  getSummary: vi.fn(),
  getPendingWorkflowActions: vi.fn(),
  getAdminStats: vi.fn(),
  getRecentActivity: vi.fn(),
  getEffectiveDocumentsByType: vi.fn(),
  getInsightKeys: vi.fn(),
  getAttention: vi.fn(),
  getInsight: vi.fn(),
  getSystemMonitoring: vi.fn(),
}));
const permissions = vi.hoisted(() => ({ granted: new Set<string>() }));
const preferences = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));

const documents = vi.hoisted(() => ({ getDocumentsPage: vi.fn() }));
const realtime = vi.hoisted(() => ({ listeners: new Set<(event: { type: string; data: string }) => void>() }));

vi.mock('@/features/dashboard/api/dashboard', () => ({ dashboardApi: api }));
vi.mock('@/api/userUiPreferences', () => ({ DASHBOARD_LAYOUT_PREFERENCE: 'dashboard-layout', userUiPreferencesApi: preferences }));
vi.mock('@/components/ui/toast/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/realtime/notificationRealtime', () => ({
  subscribeNotificationRealtime: (listener: (event: { type: string; data: string }) => void) => {
    realtime.listeners.add(listener);
    return () => { realtime.listeners.delete(listener); };
  },
}));
const emit = (type: string) => act(async () => { realtime.listeners.forEach((listener) => listener({ type, data: '{}' })); });
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ hasPermission: (code: string) => permissions.granted.has(code) }) }));
vi.mock('@/api/documents', () => ({ documentApi: documents }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'Ada', lastName: 'Lovelace', username: 'ada' } }) }));
vi.mock('@/features/documents/shared/useDocumentPermissions', () => ({ useDocumentPermissions: () => ({ canCreateDocumentShell: true }) }));

import { DashboardView } from '@/features/dashboard/DashboardView';

// the library brings each card in when it scrolls into view; jsdom has no IntersectionObserver, every browser does
class NoIntersectionObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', NoIntersectionObserver);

// the system-wide cards wait in the widget library: this person has added them
const added = ['audit-activity', 'documents-by-status', 'active-sessions', 'users-by-status', 'compliance-queues', 'system-runtime', 'locked-accounts', 'electronic-signatures']
  .map((id) => ({ id, visible: true, width: 'half' }));

// Field names mirror com.eqms.dto.dashboard.DashboardSummaryResponse.
const summary: DashboardSummary = {
  totalEffectiveDocuments: 30, pendingReview: 40, pendingApproval: 30, pendingTraining: 5, myPendingTasks: 35, totalDocuments: 100,
};

const stats: DashboardAdminStats = {
  totalUsers: 10, activeUsers: 7, inactiveUsers: 3, totalDocuments: 100,
  documentsByStatus: { ACTIVE: 60, DRAFT: 20, OBSOLETED: 5, CLOSED_CANCELLED: 5 },
  revisionsByStatus: { PENDING_REVIEW: 4, PENDING_APPROVAL: 2, PENDING_TRAINING: 1, READY_FOR_PUBLISHING: 3 },
  auditEventsLast30Days: 12, auditActivityByDay: [{ label: '01 Oct', value: 12 }],
};

// Field names mirror com.eqms.dto.dashboard.DashboardSystemMonitoringResponse.
const monitoring: DashboardSystemMonitoring = {
  generatedAt: '2026-10-07T10:00:00Z',
  runtime: { applicationVersion: '1.2.3', startedAt: '06/10/2026 10:00', uptimeMillis: (3 * 24 * 60 + 4 * 60 + 9) * 60_000, heapUsedBytes: 400 * 1024 * 1024, heapMaxBytes: 1000 * 1024 * 1024, availableProcessors: 8 },
  database: { schemaMigrationVersion: '551', appliedMigrations: 551, poolActive: 3, poolIdle: 7, poolMax: 10 },
  security: { usersByStatus: { Active: 7, Inactive: 1, Pending: 1, Suspended: 1, Terminated: 0 }, lockedAccounts: 1, activeSessions: 5, failedLogins24h: 9, electronicSignatures30d: 40 },
  compliance: { openAccessReviews: 2, openAuditTrailReviews: 0, openControlledCopyDiscrepancies: 4 },
};

const renderInRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.getEffectiveDocumentsByType.mockResolvedValue([]);
  api.getInsightKeys.mockResolvedValue([]);
  api.getAttention.mockResolvedValue([]);
  api.getSystemMonitoring.mockResolvedValue(monitoring);
  permissions.granted = new Set(['dashboard.admin.view']);
  preferences.get.mockReset();
  preferences.get.mockResolvedValue({ widgets: added });
  documents.getDocumentsPage.mockReset();
  documents.getDocumentsPage.mockResolvedValue({ data: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 0 } });
});

describe('DashboardView for an administrator: figures', () => {
  it('reports statuses outside the listed codes as Other and ties percentages to the total', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue({ ...stats, totalDocuments: 110 });
    renderInRouter(<DashboardView />);

    const byStatus = await screen.findByRole('region', { name: 'Documents by status' });
    // the legend row (the chart also writes the name under its column, now that it is drawn without a measured size)
    expect(await within(byStatus).findByText('Other', { selector: 'li span.block' })).toBeInTheDocument();
    expect(within(byStatus).getByText('110 total')).toBeInTheDocument();
  });

  it('keeps the page usable when admin stats fail', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockRejectedValue(new Error('boom'));
    renderInRouter(<DashboardView />);
    expect(await screen.findByText('Documents by status could not be loaded.')).toBeInTheDocument();
    // the person's own figures still show
    expect(await screen.findByRole('region', { name: 'Active sessions' })).toBeInTheDocument();
  });

  it('no longer offers the cards taken off the library', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue(stats);
    renderInRouter(<DashboardView />);
    await screen.findByRole('region', { name: 'Documents by status' });
    for (const id of ['admin-total-users', 'admin-total-documents', 'admin-revisions-in-flight', 'admin-audit-events', 'revision-pipeline', 'pending-work',
      'system-uptime', 'database-connections', 'failed-logins', 'open-access-reviews', 'open-controlled-copy-discrepancies']) {
      expect(document.querySelector(`[data-dashboard-widget="${id}"]`)).toBeNull();
    }
  });

  it('lists every document status, including those with no document, in the redesigned card', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue({ ...stats, documentsByStatus: { ACTIVE: 60, DRAFT: 40, OBSOLETED: 0, CLOSED_CANCELLED: 0 } });
    renderInRouter(<DashboardView />);

    const byStatus = await screen.findByRole('region', { name: 'Documents by status' });
    await within(byStatus).findByText('100 total');
    expect(within(byStatus).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Effective6060%', 'Draft4040%', 'Cancelled00%', 'Obsolete00%',
    ]);
    expect(within(byStatus).getByRole('tab', { name: /Donut/ })).toBeInTheDocument();
  });
});

describe('DashboardView for an administrator: system monitoring', () => {
  const open = async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue(stats);
    renderInRouter(<DashboardView />);
    return screen.findByRole('region', { name: 'Active sessions' });
  };

  it('shows the real server, database and security figures', async () => {
    const sessions = within(await open());
    expect(await sessions.findByLabelText('5')).toBeInTheDocument();
    expect(sessions.getByText('Locked accounts').previousElementSibling).toHaveTextContent('1');
    expect(within(screen.getByRole('region', { name: 'E-signatures (30 days)' })).getByLabelText('40')).toBeInTheDocument();
    expect(api.getSystemMonitoring).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-dashboard-widget="system-monitoring"]')).toBeNull();
    expect(document.querySelectorAll('[data-dashboard-widget]')).toHaveLength(16); // the 8 everyone starts with (DEC-DASH-2026-12-08-01) and the 8 admin cards this person added
  });

  it('lists every user status, largest first, with its share of all accounts', async () => {
    await open();
    const users = await screen.findByRole('region', { name: 'Users by status' });
    await within(users).findByText('10 user accounts');
    expect(within(users).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Active770%', 'Inactive110%', 'Pending110%', 'Suspended110%', 'Terminated00%',
    ]);
  });

  it('shows each open queue and links only to screens the administrator may open', async () => {
    permissions.granted = new Set(['dashboard.admin.view', 'security.access_review.view']);
    await open();
    const queues = await screen.findByRole('region', { name: 'Compliance queues' });
    await within(queues).findByText('Access reviews');
    const row = (label: string) => within(queues).getByText(label).closest('li') as HTMLElement;

    expect(within(row('Access reviews')).getByText('2')).toBeInTheDocument();
    expect(within(row('Audit trail reviews')).getByTitle('None open')).toHaveTextContent('0');
    expect(within(row('Controlled copy batches')).getByText('4')).toBeInTheDocument();
    expect(within(row('Access reviews')).getByRole('button', { name: 'Open' })).toBeInTheDocument();
    expect(within(row('Audit trail reviews')).queryByRole('button', { name: 'Open' })).toBeNull();
    expect(within(row('Controlled copy batches')).queryByRole('button', { name: 'Open' })).toBeNull();
  });

  it('shows the runtime facts and the time they were read', async () => {
    await open();
    const runtime = await screen.findByRole('region', { name: 'System runtime' });
    await within(runtime).findByText('1.2.3');
    expect(within(runtime).getByText('v551 · 551 migrations')).toBeInTheDocument();
    expect(within(runtime).getByRole('img', { name: 'Heap memory: 40%' })).toBeInTheDocument();
    expect(within(runtime).getByText(/^Checked at /)).toBeInTheDocument();
  });

  it('has no Refresh button: the figures update by themselves', async () => {
    await open();
    await screen.findByRole('region', { name: 'System runtime' });
    expect(screen.queryByRole('button', { name: /Refresh/ })).toBeNull();
    expect(api.getSystemMonitoring).toHaveBeenCalledTimes(1);
  });

  it('reads again each time the server announces that the figures moved on, over the event stream', async () => {
    await open();
    await screen.findByRole('region', { name: 'System runtime' });
    expect(api.getSystemMonitoring).toHaveBeenCalledTimes(1);

    await emit('system-monitoring-changed');
    await vi.waitFor(() => expect(api.getSystemMonitoring).toHaveBeenCalledTimes(2));
    await emit('system-monitoring-changed');
    await vi.waitFor(() => expect(api.getSystemMonitoring).toHaveBeenCalledTimes(3));
  });

  it('reads again when the stream reconnects, ignores other events, and stops listening when the page is left', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue(stats);
    const { unmount } = renderInRouter(<DashboardView />);
    await vi.waitFor(() => expect(api.getSystemMonitoring).toHaveBeenCalledTimes(1));

    await emit('entity-changed');
    await emit('ping');
    expect(api.getSystemMonitoring).toHaveBeenCalledTimes(1);

    await emit('connected'); // the stream (re)opened: whatever was missed is read now
    await vi.waitFor(() => expect(api.getSystemMonitoring).toHaveBeenCalledTimes(2));

    const listening = realtime.listeners.size;
    unmount();
    expect(realtime.listeners.size).toBeLessThan(listening);
    await emit('system-monitoring-changed');
    expect(api.getSystemMonitoring).toHaveBeenCalledTimes(2);
  });

  it('reads nothing while the tab is hidden and reads again at once when it is shown', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    try {
      await open();
      await screen.findByRole('region', { name: 'System runtime' });
      const before = api.getSystemMonitoring.mock.calls.length;

      visibility.mockReturnValue('hidden');
      await emit('system-monitoring-changed');
      expect(api.getSystemMonitoring).toHaveBeenCalledTimes(before);

      visibility.mockReturnValue('visible');
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
      await vi.waitFor(() => expect(api.getSystemMonitoring).toHaveBeenCalledTimes(before + 1));
    } finally {
      visibility.mockRestore();
    }
  });

  it('says so and offers a retry when monitoring cannot be read, without blanking the rest of the page', async () => {
    api.getSystemMonitoring.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(monitoring);
    const strip = await open();
    expect(await screen.findByText('Active sessions could not be loaded.')).toBeInTheDocument();
    expect(within(strip).getAllByText('—')).toHaveLength(2); // this independent card has a value and footer
    expect(await screen.findByRole('region', { name: 'Documents by status' })).toBeInTheDocument(); // the rest of the page still works

    fireEvent.click(screen.getAllByRole('button', { name: /Try again/ })[0]);
    expect(await within(strip).findByLabelText('5')).toBeInTheDocument();
  });
});

describe('DashboardView admin cards', () => {
  const ready = () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    api.getAdminStats.mockResolvedValue(stats);
  };
  const cards = () => Array.from(document.querySelectorAll('[data-dashboard-widget]'), (node) => node.getAttribute('data-dashboard-widget'));

  it('are neither offered nor read for a person without the permission, even if a saved layout names them', async () => {
    ready();
    permissions.granted = new Set();
    renderInRouter(<DashboardView />);
    await vi.waitFor(() => expect(cards()).toContain('overview-my-figures'));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /Add Widgets/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /Add Widgets/ }));
    await screen.findByRole('dialog');
    expect(cards()).not.toContain('active-sessions');
    expect(document.querySelector('[data-widget-library-item="active-sessions"]')).toBeNull();
    expect(screen.queryByText('Admin Only')).toBeNull();
    expect(api.getSystemMonitoring).not.toHaveBeenCalled();
    expect(api.getAdminStats).not.toHaveBeenCalled();
  });

  it('wait in the widget library, marked Admin Only, for a person with the permission and no saved layout', async () => {
    ready();
    preferences.get.mockResolvedValue({});
    renderInRouter(<DashboardView />);
    await vi.waitFor(() => expect(cards()).toContain('overview-my-figures'));
    expect(cards()).not.toContain('active-sessions');
    expect(cards()).not.toContain('documents-by-status');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /Add Widgets/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /Add Widgets/ }));
    const item = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-widget-library-item="active-sessions"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(within(item).getByText('Admin Only')).toBeInTheDocument();
    const personal = document.querySelector<HTMLElement>('[data-widget-library-item="my-documents"]') as HTMLElement;
    expect(within(personal).queryByText('Admin Only')).toBeNull();
  });
});
