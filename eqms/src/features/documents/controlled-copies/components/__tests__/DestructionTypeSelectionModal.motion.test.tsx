import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('@/components/ui/modal/FormModal', () => ({ FormModal: ({ isOpen, children, onConfirm, onClose }: any) => isOpen ? <div role="dialog">{children}<button onClick={onConfirm}>Continue</button><button onClick={onClose}>Cancel</button></div> : null }));
import { DestructionTypeSelectionModal } from '@/features/documents/controlled-copies/components/DestructionTypeSelectionModal';
afterEach(cleanup);
it('preserves the allowed Lost-only scope and confirms the exact machine value', () => {
  const confirm = vi.fn();
  render(<DestructionTypeSelectionModal isOpen onClose={vi.fn()} onConfirm={confirm} allowedTypes={['Lost']} />);
  expect(screen.queryByRole('radio', { name: /^Damaged/ })).toBeNull();
  expect(screen.getByRole('radio', { name: /^Lost/ })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('radio-card-frame')).toHaveClass('border-amber-400');
  expect(confirm).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(confirm).toHaveBeenCalledWith('Lost');
});
it('keeps evidence hints, local selection and explicit confirmation/cancel separate', () => {
  const confirm = vi.fn(), close = vi.fn();
  render(<DestructionTypeSelectionModal isOpen onClose={close} onConfirm={confirm} allowedTypes={['Damaged', 'Lost']} />);
  expect(screen.getByText('Evidence photos required')).toBeInTheDocument();
  expect(screen.getByText('No evidence photos')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /^Lost/ })); expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' })); expect(confirm).toHaveBeenCalledWith('Lost');
});

it('does not confirm a selected type when the user cancels', () => {
  const confirm = vi.fn(), close = vi.fn();
  render(<DestructionTypeSelectionModal isOpen onClose={close} onConfirm={confirm} allowedTypes={['Damaged', 'Lost']} />);
  fireEvent.click(screen.getByRole('radio', { name: /^Lost/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(close).toHaveBeenCalledOnce(); expect(confirm).not.toHaveBeenCalled();
});
