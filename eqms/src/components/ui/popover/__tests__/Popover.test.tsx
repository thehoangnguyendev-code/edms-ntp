import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Popover } from '@/components/ui/popover/Popover';

afterEach(cleanup);

describe('Be UI Gooey shared Popover', () => {
  it('opens on click, never on hover or focus, preserves custom trigger and content', async () => {
    const user = userEvent.setup();
    render(<Popover title="Information" trigger={<span>Details</span>} content={<p>Complete explanation</p>} />);
    const trigger = screen.getByRole('button', { name: 'Information' });
    await user.hover(trigger);
    trigger.focus();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Information' })).toHaveTextContent('Complete explanation');
    await user.click(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('supports keyboard activation, Escape and focus return without closing a host modal', async () => {
    const user = userEvent.setup(); const modalEscape = vi.fn();
    document.addEventListener('keydown', modalEscape);
    render(<Popover title="Help" content="Explanation" />);
    const trigger = screen.getByRole('button', { name: 'Help' });
    trigger.focus(); await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveFocus();
    modalEscape.mockClear();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(modalEscape).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
    document.removeEventListener('keydown', modalEscape);
  });
  it('does not activate its table row and allows interaction with content', async () => {
    const user = userEvent.setup(); const row = vi.fn(); const action = vi.fn();
    render(<div onClick={row}><Popover title="Options" content={<button onClick={action}>Open related page</button>} /></div>);
    await user.click(screen.getByRole('button', { name: 'Options' }));
    await user.click(screen.getByRole('button', { name: 'Open related page' }));
    expect(action).toHaveBeenCalledOnce(); expect(row).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('closes only the innermost popover on Escape', async () => {
    const user = userEvent.setup();
    render(<Popover title="Outer" content={<Popover title="Inner" content="Nested information" />} />);
    await user.click(screen.getByRole('button', { name: 'Outer' }));
    await user.click(screen.getByRole('button', { name: 'Inner' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Inner' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeInTheDocument();
  });
  it('handles rapid close and reopen without stale close timers', async () => {
    render(<Popover title="Quick" content="Retained content" placement="top" />);
    const trigger = screen.getByRole('button', { name: 'Quick' });
    fireEvent.click(trigger); fireEvent.click(trigger); fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Retained content'));
  });
});
