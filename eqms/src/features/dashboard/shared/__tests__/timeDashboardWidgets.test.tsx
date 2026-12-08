import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { timeDashboardWidgets } from '@/features/dashboard/shared/timeDashboardWidgets';

const Cards = () => <>{timeDashboardWidgets().map((card) => <div key={card.id}>{card.content}</div>)}</>;

// 31/12/2026 23:59:59 at the site (UTC+7)
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T16:59:59Z')); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('current time and month calendar', () => {
  it('writes the time of the site as dd/MM/yyyy HH:mm:ss and keeps it running', () => {
    render(<Cards />);
    const clock = screen.getByRole('region', { name: 'Current time' });
    expect(within(clock).getByText('31/12/2026')).toBeInTheDocument();
    expect(within(clock).getByText('23:59:59')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(within(clock).getByText('01/01/2027')).toBeInTheDocument();
    expect(within(clock).getByText('00:00:00')).toBeInTheDocument();
  });

  it('shows the current month with today marked, and moves on after midnight', () => {
    render(<Cards />);
    const calendar = screen.getByRole('region', { name: 'Calendar' });
    expect(within(calendar).getByText('31')).toHaveAttribute('aria-current', 'date');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(within(calendar).getByText('1')).toHaveAttribute('aria-current', 'date');
    expect(within(calendar).getByText('Month 01/2027')).toBeInTheDocument();
  });
});
