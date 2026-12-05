import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StorageProviderCards } from '@/features/settings/configuration/tabs/StorageProviderCards';
afterEach(cleanup);
it('preserves all storage provider values, labels and warning badges with one moving frame', () => {
  const change = vi.fn();
  function Demo() { const [value, setValue] = useState<'minio' | 'nas' | 'local'>('minio'); return <StorageProviderCards value={value} onChange={v => { change(v); setValue(v); }} />; }
  render(<Demo />);
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(screen.getByText('Recommended')).toBeInTheDocument(); expect(screen.getByText('Not backed up')).toBeInTheDocument();
  expect(screen.getAllByTestId('radio-card-frame')).toHaveLength(1);
  fireEvent.click(screen.getByRole('radio', { name: /Network Attached Storage/ })); expect(change).toHaveBeenLastCalledWith('nas');
  fireEvent.click(screen.getByRole('radio', { name: /Local Server/ })); expect(change).toHaveBeenLastCalledWith('local');
  expect(screen.getByRole('radio', { name: /Local Server/ })).toBeChecked();
});
