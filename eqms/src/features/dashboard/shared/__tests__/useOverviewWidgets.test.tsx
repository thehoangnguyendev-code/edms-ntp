import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOverviewWidgets } from '@/features/dashboard/shared/useOverviewWidgets';
import type { DashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardSummary } from '@/features/dashboard/api/dashboard';

const api = vi.hoisted(() => ({ actions: vi.fn(), attention: vi.fn(), insight: vi.fn(), counts: vi.fn(), tasks: vi.fn() }));
const perms = vi.hoisted(() => ({ granted: new Set<string>() }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ hasPermission: (code: string) => perms.granted.has(code) }) }));
vi.mock('@/features/dashboard/api/dashboard', () => ({ dashboardApi: { getPendingWorkflowActions: api.actions, getAttention: api.attention, getInsight: api.insight } }));
vi.mock('@/api/myTraining', () => ({ myTrainingApi: { counts: api.counts, tasks: api.tasks } }));

const summary = (data: Partial<DashboardSummary> | null, error = false): DashboardResource<DashboardSummary> => ({
  data: data ? { totalEffectiveDocuments: 0, pendingReview: 0, pendingApproval: 0, pendingTraining: 0, myPendingTasks: 0, totalDocuments: 0, ...data } : null,
  loading: false, error, reload: vi.fn(),
} as unknown as DashboardResource<DashboardSummary>);
const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const Cards = ({ s }: { s: DashboardResource<DashboardSummary> }) => <>{useOverviewWidgets(s).map((card) => <div key={card.id} data-card={card.id}>{card.content}</div>)}</>;
const show = (s = summary({ myPendingTasks: 4 })) => render(<MemoryRouter><Cards s={s} /><Where /></MemoryRouter>);
const isoInDays = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((part) => String(part).padStart(2, '0')).join('-'); };

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  perms.granted = new Set();
  api.actions.mockResolvedValue([]);
  api.attention.mockResolvedValue([]);
});
afterEach(cleanup);

describe('Dashboard overview cards (A + C)', () => {
  it('are three ordinary widgets that lead the dashboard', () => {
    show();
    expect(Array.from(document.querySelectorAll<HTMLElement>('[data-card]')).map((card) => card.dataset.card)).toEqual(['overview-my-figures', 'overview-my-work', 'overview-attention']);
  });

  it('shows only the figures of the modules the person may open, from the server', async () => {
    show();
    const figures = screen.getByLabelText('My figures');
    expect(within(figures).getByText('Work waiting for me')).toBeTruthy();
    expect(within(figures).queryByText('My trainings')).toBeNull();
    expect(within(figures).queryByText('My documents due for review')).toBeNull();
    expect(api.counts).not.toHaveBeenCalled();
    expect(api.insight).not.toHaveBeenCalled();
  });

  it('lists overdue trainings before reviews and opens each where it is done', async () => {
    perms.granted = new Set(['training.self.view']);
    api.counts.mockResolvedValue({ tasks: 1, signatures: 0, total: 1 });
    api.tasks.mockResolvedValue({ data: [{ participantId: 'p1', activityId: 'a1', trainingNumber: 'TR-2026-0098', topics: 'SOP.0003', status: 'IN_PROGRESS', dueDate: isoInDays(-3), method: 'SELF_READING', state: 'INVITED' }] });
    api.actions.mockResolvedValue([{ revisionId: 'r1', documentId: 'd1', documentNumber: 'SOP.0014', documentName: 'Cleaning', revisionNumber: '03', status: 'PENDING_APPROVAL', taskType: 'APPROVAL', createdAt: new Date().toISOString() }]);
    show();
    const first = await screen.findByRole('button', { name: 'TR-2026-0098 – SOP.0003' });
    const second = screen.getByRole('button', { name: 'Approve SOP.0014 – Cleaning, revision 03' });
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(first).getByText('Overdue 3 days')).toBeTruthy();
    fireEvent.click(second);
    expect(screen.getByTestId('where').textContent).toBe('/documents/d1/revisions/r1');
  });

  it('groups what needs attention, says when a card failed, and opens the screen of the card', async () => {
    api.attention.mockResolvedValue([
      { key: 'doc-review-due', severity: 'CRITICAL', count: 6, failed: false },
      { key: 'doc-stuck-revisions', severity: 'WARNING', count: 70, failed: false },
      { key: 'security-sod-violations', severity: 'WARNING', count: null, failed: true },
    ]);
    show();
    expect(await screen.findByText('6 documents overdue for periodic review')).toBeTruthy();
    expect(screen.getByText('To act on · 1')).toBeTruthy();
    expect(screen.getByText('To watch · 2')).toBeTruthy();
    expect(screen.getByText('Segregation of duties violations could not be loaded.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Handle/ })).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: /Handle/ })[0]);
    expect(screen.getByTestId('where').textContent).toBe('/documents/all');
  });

  it('says so when nothing needs attention, and shows an error with retry rather than a zero', async () => {
    show(summary(null, true));
    expect(await screen.findByText('Nothing needs attention.')).toBeTruthy();
    expect(screen.getByText('Some of your figures could not be loaded.')).toBeTruthy();
    expect(within(screen.getByLabelText('My figures')).queryByText('0')).toBeNull();
  });
});
