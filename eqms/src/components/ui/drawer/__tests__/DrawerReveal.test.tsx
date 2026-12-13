import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Drawer } from '@/components/ui/drawer/Drawer';
import { FilterDrawer } from '@/components/ui/filter/FilterDrawer';

const EXIT_WAIT = { timeout: 4000 };
let shown: { text: string; delay: number }[] = [];

beforeEach(() => {
  shown = [];
  window.innerWidth = 390;
  // jsdom has no animations: note what would be animated, and when
  (HTMLElement.prototype as { animate?: unknown }).animate = function (this: HTMLElement, _frames: unknown, options: { delay: number }) {
    shown.push({ text: this.textContent ?? '', delay: options.delay });
    return {};
  };
});
// the stand-in stays: the closing animation of an unmounted drawer starts after the test, and the file has its own page
afterEach(cleanup);

describe('Drawer content appears from top to bottom', () => {
  it('shows the rows inside a lone wrapper one after the other', () => {
    render(<Drawer title="Details" onClose={vi.fn()}><div><div>First</div><div>Second</div><div>Third</div></div></Drawer>);
    expect(shown.map(item => item.text)).toEqual(['First', 'Second', 'Third']);
    expect(shown[0].delay).toBeLessThan(shown[1].delay);
    expect(shown[1].delay).toBeLessThan(shown[2].delay);
  });

  it('shows data that arrives later, and stops once the person works in the drawer', async () => {
    const rows = (names: string[]) => <Drawer title="Details" onClose={vi.fn()}><div>{names.map(name => <div key={name}>{name}</div>)}</div></Drawer>;
    const { rerender } = render(rows(['Loading']));
    rerender(rows(['Loading', 'Result']));
    await waitFor(() => expect(shown.map(item => item.text)).toContain('Result'));

    fireEvent.pointerDown(screen.getByText('Result'));
    const before = shown.length;
    rerender(rows(['Loading', 'Result', 'Opened by a click']));
    await screen.findByText('Opened by a click');
    expect(shown).toHaveLength(before);
  });
});

describe('FilterDrawer is the shared drawer', () => {
  const handlers = () => ({ onClose: vi.fn(), onClear: vi.fn() });

  it('is a small-screen sheet with its two buttons, and Show Results closes it', async () => {
    const calls = handlers();
    render(<FilterDrawer isOpen {...calls}><div>Status</div></FilterDrawer>);
    expect(screen.getByRole('dialog', { name: 'Filter Options' }).closest('[data-drawer-overlay]')).toHaveClass('md:hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Show Results' }));
    await waitFor(() => expect(calls.onClose).toHaveBeenCalledOnce(), EXIT_WAIT);
    expect(calls.onClear).not.toHaveBeenCalled();
  });

  it('Clear All clears, then closes once', async () => {
    const calls = handlers();
    render(<FilterDrawer isOpen {...calls}><div>Status</div></FilterDrawer>);
    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(calls.onClear).toHaveBeenCalledOnce();
    await waitFor(() => expect(calls.onClose).toHaveBeenCalledOnce(), EXIT_WAIT);
  });
});
