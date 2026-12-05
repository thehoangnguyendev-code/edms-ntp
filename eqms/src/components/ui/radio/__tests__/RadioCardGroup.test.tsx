import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Radio, RadioGroup } from '@/components/ui/radio/Radio';
import { RadioCardGroup } from '@/components/ui/radio/RadioCardGroup';

afterEach(cleanup);
it('automatically gives card RadioGroups one moving frame and preserves numeric values', () => {
  const changed = vi.fn();
  function Demo() { const [value, setValue] = useState<string | number>(0); return <RadioGroup label="Type" name="numeric" variant="card" layout="horizontal" value={value} onChange={v => { changed(v); setValue(v); }} options={[{ value: 0, label: 'Zero' }, { value: 2, label: 'Two' }]} />; }
  render(<Demo />);
  expect(screen.getAllByTestId('radio-card-frame')).toHaveLength(1);
  expect(screen.getByRole('radiogroup')).toHaveClass('sm:grid-cols-2');
  fireEvent.click(screen.getByRole('radio', { name: 'Two' }));
  expect(changed).toHaveBeenLastCalledWith(2);
  expect(screen.getByRole('radio', { name: 'Two' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Two' }).closest('[data-radio-card]')).toHaveAttribute('data-selected', 'true');
});
it('leaves plain radios unchanged and creates no decorative frame for them', () => {
  render(<RadioGroup name="plain" value="a" onChange={vi.fn()} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />);
  expect(screen.queryByTestId('radio-card-frame')).toBeNull();
  expect(screen.getByRole('radio', { name: 'A' })).toBeChecked();
});
it('keeps disabled card choices and the whole disabled group non-editable', () => {
  const changed = vi.fn(); const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }];
  const view = render(<RadioGroup name="locked" variant="card" value="a" onChange={changed} options={options} />);
  fireEvent.click(screen.getByRole('radio', { name: 'B' })); expect(changed).not.toHaveBeenCalled();
  view.rerender(<RadioGroup name="locked" variant="card" disabled value="a" onChange={changed} options={options} />);
  fireEvent.click(screen.getByRole('radio', { name: 'A' })); expect(changed).not.toHaveBeenCalled();
  expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-disabled', 'true');
});
it('keeps independent and nested card groups from stealing one another’s selection frame', () => {
  render(<RadioCardGroup value="none" aria-label="Outer"><Radio variant="card" name="outer" value="a" checked={false} label="Outer A" /><RadioCardGroup value="b" aria-label="Inner"><Radio variant="card" name="inner" value="b" checked label="Inner B" /></RadioCardGroup></RadioCardGroup>);
  const outer = screen.getByRole('radiogroup', { name: 'Outer' }); const inner = screen.getByRole('radiogroup', { name: 'Inner' });
  expect(outer.querySelector(':scope > [data-testid="radio-card-frame"]')).toHaveStyle({ visibility: 'hidden' });
  expect(within(inner).getByTestId('radio-card-frame')).not.toHaveStyle({ visibility: 'hidden' });
  expect(within(inner).getByTestId('radio-card-frame')).toHaveAttribute('aria-hidden', 'true');
});
