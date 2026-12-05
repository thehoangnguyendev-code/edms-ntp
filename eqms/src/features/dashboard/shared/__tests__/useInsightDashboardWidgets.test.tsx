import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSIGHT_CARD_KEYS, useInsightDashboardWidgets } from '@/features/dashboard/shared/useInsightDashboardWidgets';
import { DASHBOARD_WIDGETS, LIBRARY_ONLY_WIDGETS } from '@/components/dashboard/dashboardWidgetCatalog';
import type { DashboardInsight } from '@/features/dashboard/api/dashboard';

const api = vi.hoisted(() => ({ keys: vi.fn(), insight: vi.fn() }));
vi.mock('@/features/dashboard/api/dashboard', () => ({ dashboardApi: { getInsightKeys: api.keys, getInsight: api.insight } }));

const insight = (over: Partial<DashboardInsight>): DashboardInsight => ({
  key: 'x', value: null, total: null, percent: null, thresholdDays: null, items: [], series: [], generatedAt: '2026-12-03T00:00:00Z', ...over,
});
const Cards = () => <>{useInsightDashboardWidgets().map((w) => <div key={w.id} data-card={w.id}>{w.content}</div>)}</>;

beforeEach(() => { api.keys.mockReset(); api.insight.mockReset(); });
afterEach(cleanup);

describe('Module insight cards', () => {
  it('knows 32 cards, each listed in the widget catalogue and kept in the library', () => {
    expect(INSIGHT_CARD_KEYS).toHaveLength(32);
    expect(new Set(INSIGHT_CARD_KEYS).size).toBe(32);
    const catalogue = DASHBOARD_WIDGETS.map(([id]) => id);
    INSIGHT_CARD_KEYS.forEach((key) => {
      expect(catalogue).toContain(key);
      expect(LIBRARY_ONLY_WIDGETS.has(key)).toBe(true);
    });
  });

  it('offers only the cards the server lists for the person, none shown by default', async () => {
    api.keys.mockResolvedValue(['training-gaps', 'unknown-card']);
    let ids: string[] = [];
    let defaults: (boolean | undefined)[] = [];
    const Probe = () => { const w = useInsightDashboardWidgets(); ids = w.map((x) => x.id); defaults = w.map((x) => x.defaultVisible); return null; };
    render(<Probe />);
    await waitFor(() => expect(ids).toEqual(['training-gaps']));
    expect(defaults).toEqual([false]);
  });

  it('labels the codes of notification sending and of training methods, never the raw code', async () => {
    api.keys.mockResolvedValue(['system-notification-queue', 'training-sessions-upcoming']);
    api.insight.mockImplementation(async (key: string) => key === 'system-notification-queue'
      ? insight({ key, value: 3, total: 2, items: [{ code: 'QUEUE_PENDING', label: null, count: 2, detail: null, at: null, id: null }, { code: 'EMAIL_UNKNOWN', label: null, count: 1, detail: null, at: null, id: null }] })
      : insight({ key, value: 1, items: [{ code: 'SELF_READING', label: 'TR-0001 SOP reading', count: 4, detail: 'Room A', at: '2026-12-05T02:00:00Z', id: 's1' }] }));
    render(<MemoryRouter><Cards /></MemoryRouter>);
    expect(await screen.findByText('Waiting to be sent')).toBeTruthy();
    expect(screen.getByText('E-mails with unknown outcome')).toBeTruthy();
    expect(await screen.findByText(/Self-reading · Room A/)).toBeTruthy();
    expect(screen.queryByText(/QUEUE_PENDING|SELF_READING/)).toBeNull();
  });

  it('says the card could not be loaded instead of showing zeros', async () => {
    api.keys.mockResolvedValue(['security-inactive-accounts']);
    api.insight.mockRejectedValue(new Error('403'));
    render(<MemoryRouter><Cards /></MemoryRouter>);
    expect(await screen.findByText('Accounts not used for 90 days could not be loaded.')).toBeTruthy();
  });
});
