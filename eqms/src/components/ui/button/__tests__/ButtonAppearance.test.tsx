import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Button } from '../Button';
import { ButtonAppearanceProvider } from '../ButtonAppearanceContext';
import { normalizeButtonAppearance } from '@/config/button-appearance';

vi.mock('@/components/ui/loading/LoadingIndicator', () => ({ LoadingIndicator: ({ color }: { color: string }) => <span data-testid="indicator" data-color={color} /> }));
afterEach(cleanup);

it('keeps original classes with no saved choice and honors explicit layout overrides', () => {
  render(<><Button>Original</Button><ButtonAppearanceProvider value={{ radius: 'pill', sizes: { default: 'lg' } }}><Button className="rounded-none h-8">Override</Button></ButtonAppearanceProvider></>);
  expect(screen.getByText('Original').className).toContain('bg-emerald-600');
  expect(screen.getByText('Original').className).toContain('md:h-11');
  expect(screen.getByText('Override').className).toContain('rounded-none');
  expect(screen.getByText('Override').className).not.toContain('rounded-full');
});

it('changes presentation, keeping ref, submit type, click, disabled and loading semantics', () => {
  const click = vi.fn(); const ref = { current: null as HTMLButtonElement | null };
  render(<ButtonAppearanceProvider value={{ radius: 'pill', variants: { default: 'outline' }, sizes: { default: 'sm' } }}>
    <Button ref={ref} type="submit" onClick={click}>Action</Button>
    <Button disabled onClick={click}>Locked</Button><Button loading onClick={click}>Saving</Button>
  </ButtonAppearanceProvider>);
  const action = screen.getByRole('button', { name: 'Action' });
  expect(action).toBe(ref.current); expect(action.getAttribute('type')).toBe('submit');
  expect(action.className).toContain('rounded-full'); expect(action.className).toContain('border-emerald-600');
  expect(action.className).toContain('md:h-9');
  fireEvent.click(action); fireEvent.click(screen.getByRole('button', { name: 'Locked' })); fireEvent.click(screen.getByRole('button', { name: 'Saving' }));
  expect(click).toHaveBeenCalledTimes(1); expect(screen.getByTestId('indicator').getAttribute('data-color')).toBe('currentColor');
});

it('preserves danger red and icon proportions even with malformed configuration', () => {
  const value = { variants: { destructive: 'soft' }, sizes: { icon: 'xl', default: 'icon' }, radius: 'url(evil)' };
  expect(normalizeButtonAppearance(value)).toEqual({ variants: { destructive: 'soft' } });
  render(<ButtonAppearanceProvider value={value}><Button variant="destructive">Delete</Button><Button size="icon" aria-label="Add">+</Button></ButtonAppearanceProvider>);
  expect(screen.getByText('Delete').className).toContain('text-red-700');
  expect(screen.getByRole('button', { name: 'Add' }).className).toContain('w-11');
  expect(normalizeButtonAppearance({ variants: { destructive: 'link', fake: 'filled' } })).toEqual({});
});

it('isolates an unsaved preview and updates all consumers when published settings change', () => {
  const view = (radius: string) => <ButtonAppearanceProvider value={{ radius }}>
    <Button>Published</Button><ButtonAppearanceProvider value={{ radius: 'square' }}><Button>Draft</Button></ButtonAppearanceProvider>
  </ButtonAppearanceProvider>;
  const rendered = render(view('small'));
  expect(screen.getByText('Published').className).toContain('rounded');
  expect(screen.getByText('Draft').className).toContain('rounded-none');
  rendered.rerender(view('pill'));
  expect(screen.getByText('Published').className).toContain('rounded-full');
  expect(screen.getByText('Draft').className).toContain('rounded-none');
});
