import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardSummary } from '@/features/dashboard/api/dashboard';

const api = vi.hoisted(() => ({
  getSummary: vi.fn(),
  getPendingWorkflowActions: vi.fn(),
  getAdminStats: vi.fn(),
  getRecentActivity: vi.fn(),
  getEffectiveDocumentsByType: vi.fn(),
  getInsightKeys: vi.fn(),
  getAttention: vi.fn(),
  getInsight: vi.fn(),
}));

const documents = vi.hoisted(() => ({ getDocumentsPage: vi.fn() }));

vi.mock('@/features/dashboard/api/dashboard', () => ({ dashboardApi: api }));
vi.mock('@/api/userUiPreferences', () => ({ DASHBOARD_LAYOUT_PREFERENCE: 'dashboard-layout', userUiPreferencesApi: { get: vi.fn().mockResolvedValue({}), save: vi.fn() } }));
vi.mock('@/components/ui/toast/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/api/documents', () => ({ documentApi: documents }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'Ada', lastName: 'Lovelace', username: 'ada' } }) }));
vi.mock('@/features/documents/shared/useDocumentPermissions', () => ({ useDocumentPermissions: () => ({ canCreateDocumentShell: true }) }));

import { UserDashboard } from '@/features/dashboard/user/UserDashboard';

// Field names mirror com.eqms.dto.dashboard.DashboardSummaryResponse.
const summary: DashboardSummary = {
  totalEffectiveDocuments: 30, pendingReview: 40, pendingApproval: 30, pendingTraining: 5, myPendingTasks: 35, totalDocuments: 100,
};

const renderInRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.getEffectiveDocumentsByType.mockResolvedValue([]);
  api.getInsightKeys.mockResolvedValue([]);
  api.getAttention.mockResolvedValue([]);
  documents.getDocumentsPage.mockReset();
  documents.getDocumentsPage.mockResolvedValue({ data: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 0 } });
});

describe('UserDashboard figures', () => {
  it('computes workflow shares from the open items the person may see', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    renderInRouter(<UserDashboard />);
    // 40 of 75 open items; the server already counted them through the person's Revision list
    const review = (await screen.findByText('Review')).closest('li') as HTMLElement;
    expect(review).toHaveTextContent('40');
    expect(review).toHaveTextContent('53%');
    expect(screen.getByText('75 revisions in review, approval or training')).toBeInTheDocument();
  });

  it('no longer offers the cards taken off the library', async () => {
    api.getSummary.mockResolvedValue(summary);
    api.getPendingWorkflowActions.mockResolvedValue([]);
    renderInRouter(<UserDashboard />);
    await screen.findByText('75 revisions in review, approval or training');
    for (const gone of ['Pending work', 'My pending actions', 'Pending review', 'Pending approval', 'Pending training', 'Effective documents', 'Document activity']) {
      expect(screen.queryByRole('region', { name: gone })).toBeNull();
      expect(screen.queryByLabelText(gone)).toBeNull();
    }
    expect(screen.queryByLabelText('Search pending work')).toBeNull();
  });

  it('says the pipeline is unavailable instead of drawing zeros when the summary cannot be loaded', async () => {
    api.getSummary.mockRejectedValue(new Error('boom'));
    api.getPendingWorkflowActions.mockResolvedValue([]);
    renderInRouter(<UserDashboard />);
    expect(await screen.findByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Review: 0/ })).toBeNull();
  });
});
