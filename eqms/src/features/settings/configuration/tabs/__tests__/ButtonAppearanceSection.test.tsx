import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ButtonAppearanceSection } from '../ButtonAppearanceSection';
import { changedGeneralTabs, revertGeneralTab } from '../generalTabs';
import type { GeneralConfig } from '../../configuration.types';

vi.mock('@/components/ui/select/Select', () => ({ Select: ({ label, value, options, onChange, ...rest }: any) => { const name = label ?? rest['aria-label']; return <label>{name}<select aria-label={name} value={value} onChange={e => onChange(e.target.value)}>{options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>; } }));
afterEach(cleanup);
it('edits only the token of the row it is on', () => {
  const change = vi.fn();
  render(<ButtonAppearanceSection value={{ radius: 'pill', variants: { outline: 'soft' } }} onChange={change} />);
  fireEvent.change(screen.getByLabelText('Primary - Visual style'), { target: { value: 'outline' } });
  expect(change).toHaveBeenLastCalledWith({ radius: 'pill', variants: { outline: 'soft', default: 'outline' } });
  fireEvent.change(screen.getByLabelText('Outline - Visual style'), { target: { value: 'inherit' } });
  expect(change).toHaveBeenLastCalledWith({ radius: 'pill', variants: {} });
  fireEvent.click(screen.getByRole('radio', { name: 'Square' }));
  expect(change).toHaveBeenLastCalledWith({ radius: 'square', variants: { outline: 'soft' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Use default' }));
  expect(change).toHaveBeenLastCalledWith({ variants: { outline: 'soft' } });
});
it('keeps icon sizes to icon sizes and destructive away from link', () => {
  render(<ButtonAppearanceSection value={null} onChange={vi.fn()} />);
  expect(screen.getByLabelText('Small icon - Display as').querySelector('option[value="xl"]')).toBeNull();
  expect(screen.getByLabelText('Small icon - Display as').querySelector('option[value="icon-lg"]')).not.toBeNull();
  expect(screen.getByLabelText('Destructive - Visual style').querySelector('option[value="link"]')).toBeNull();
  expect(screen.getByLabelText('Primary - Visual style').querySelector('option[value="link"]')).not.toBeNull();
});
it('includes button drafts in the Appearance dirty dot and tab reset without resetting other tabs', () => {
  const saved = { systemName: 'Original', appearance: {} } as GeneralConfig;
  const draft = { ...saved, systemName: 'Draft name', appearance: { buttonAppearance: { radius: 'pill' } } } as GeneralConfig;
  expect(changedGeneralTabs(draft, saved)).toEqual(new Set(['branding', 'appearance']));
  const reverted = revertGeneralTab(draft, saved, 'appearance');
  expect(reverted.systemName).toBe('Draft name'); expect(reverted.appearance.buttonAppearance).toBeUndefined();
  expect(changedGeneralTabs(reverted, saved)).toEqual(new Set(['branding']));
});
