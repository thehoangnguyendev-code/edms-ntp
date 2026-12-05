import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DashboardWidgets } from '@/features/dashboard/shared/DashboardWidgets';
import { flowLayout, readSaved } from '@/components/dashboard/dashboardLayout';

const preferences = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/api/userUiPreferences', () => ({ DASHBOARD_LAYOUT_PREFERENCE: 'dashboard-layout', userUiPreferencesApi: preferences }));
vi.mock('@/lib/api-client', () => ({ api: { get: vi.fn().mockResolvedValue({ data: {} }), delete: vi.fn().mockResolvedValue({}) } }));
vi.mock('@/components/ui/toast/Toast', () => ({ useToast: () => toast }));
// the library brings each card in when it scrolls into view; jsdom has no IntersectionObserver, every browser does
class NoIntersectionObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', NoIntersectionObserver);
// the grid's width: wide (12 columns) unless a test makes it narrow; jsdom lays nothing out
const grid = vi.hoisted(() => ({ width: 1280 }));
vi.mock('react-grid-layout', async (original) => ({
  ...(await original<typeof import('react-grid-layout')>()),
  useContainerWidth: () => ({ width: grid.width, mounted: true, containerRef: { current: null }, measureWidth: () => {} }),
}));
const widgets = [
  { id: 'my-documents', label: 'My documents', width: 'half' as const, content: <p>Allowed content</p> },
  { id: 'pending-work', label: 'Pending work', width: 'half' as const, content: <p>Pending content</p> },
];
const edit = async () => {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Customize Dashboard' })).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: 'Customize Dashboard' }));
};
const handle = () => screen.getByRole('button', { name: /^Resize My documents/ });
const widen = () => fireEvent.keyDown(handle(), { key: 'ArrowRight' });
const tile = (id: string) => document.querySelector<HTMLElement>(`[data-dashboard-widget="${id}"]`);
/** Where the grid put a card: react-grid-layout places it with a transform. */
const at = (id: string) => {
  const [x, y] = (tile(id)!.parentElement!.style.transform.match(/-?[\d.]+/g) ?? ['0', '0']).map(Number);
  return { x, y };
};
/** The cards in reading order, as a person sees them (top to bottom, left to right), not as they are in the DOM. */
const order = () => Array.from(document.querySelectorAll<HTMLElement>('[data-dashboard-widget]'))
  .map((item) => ({ id: item.dataset.dashboardWidget!, ...at(item.dataset.dashboardWidget!) }))
  .sort((a, b) => a.y - b.y || a.x - b.x).map((item) => item.id);
beforeEach(() => { grid.width = 1280; Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => [] }); Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [] }); vi.clearAllMocks(); preferences.get.mockResolvedValue({ widgets: [] }); preferences.save.mockResolvedValue(undefined); });

it('keeps the library about presence only, takes a card off from the library and saves only authorized preferences, with places', async () => {
  preferences.get.mockResolvedValue({ widgets: [{ id: 'admin-kpis', visible: true, width: 'full' }] });
  render(<DashboardWidgets widgets={widgets} />);
  await edit();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Widget Library' }));
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /^Resize/ })).toBeNull(); // a card's size is chosen on the card
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Document Control/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Remove My documents' }));
  expect(tile('my-documents')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Layout' }));
  await waitFor(() => expect(preferences.save).toHaveBeenCalledWith('dashboard-layout', expect.objectContaining({ widgets: expect.arrayContaining([
    expect.objectContaining({ id: 'my-documents', visible: false }),
    expect.objectContaining({ id: 'pending-work', visible: true, y: 0, w: 6 }),
    { id: 'admin-kpis', visible: true, width: 'full' }, // a card this page does not offer is kept as it was saved
  ]) })));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Customize Dashboard' })).toBeInTheDocument());
  expect(screen.queryByText('Administrative content')).toBeNull();
});

it('moves a card with the keyboard and cancels every change without writing to the server', async () => {
  render(<DashboardWidgets widgets={widgets} />); await edit();
  expect(order()).toEqual(['my-documents', 'pending-work']);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Move Pending work' }), { key: 'ArrowUp' });
  await waitFor(() => expect(order()).toEqual(['pending-work', 'my-documents']));
  widen();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(order()).toEqual(['my-documents', 'pending-work']));
  expect(tile('my-documents')).toHaveAttribute('data-widget-w', '6');
  expect(preferences.save).not.toHaveBeenCalled();
});

it('retains edit mode and the draft when a save fails', async () => {
  preferences.save.mockRejectedValue(new Error('network'));
  render(<DashboardWidgets widgets={widgets} />); await edit();
  widen();
  fireEvent.click(screen.getByRole('button', { name: 'Save Layout' }));
  await waitFor(() => expect(toast.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Unable to save dashboard' })));
  expect(screen.getByRole('button', { name: 'Save Layout' })).toBeEnabled();
  expect(tile('my-documents')).toHaveAttribute('data-widget-w', '7');
});

it('resizes with the keyboard: width by columns (not below 3), height by rows, back to auto height, and saves both', async () => {
  render(<DashboardWidgets widgets={widgets} />); await edit();
  for (let step = 0; step < 4; step += 1) fireEvent.keyDown(handle(), { key: 'ArrowLeft' });
  expect(tile('my-documents')).toHaveAttribute('data-widget-w', '3');
  fireEvent.keyDown(handle(), { key: 'ArrowDown' });
  expect(tile('my-documents')).toHaveAttribute('data-widget-h', '11'); // 10 rows before its content is measured, then one more
  fireEvent.click(screen.getByRole('button', { name: 'Auto height for My documents' }));
  expect(tile('my-documents')).not.toHaveAttribute('data-widget-h');
  fireEvent.keyDown(handle(), { key: 'ArrowDown' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Layout' }));
  await waitFor(() => expect(preferences.save).toHaveBeenCalledWith('dashboard-layout', expect.objectContaining({ widgets: expect.arrayContaining([
    { id: 'my-documents', visible: true, x: 0, y: 0, w: 3, h: 11 },
  ]) })));
});

it('shows the corner that resizes a card only while customising', async () => {
  render(<DashboardWidgets widgets={widgets} />);
  await waitFor(() => expect(tile('my-documents')).not.toBeNull());
  expect(tile('my-documents')!.parentElement).toHaveClass('react-resizable-hide'); // the library hides the corner
  await edit();
  expect(tile('my-documents')!.parentElement).not.toHaveClass('react-resizable-hide');
  expect(document.querySelectorAll('.react-resizable-handle-se')).toHaveLength(2);
});

it('reads an older saved layout (width and height in rows of 80 px) into places, and ignores a height out of range', async () => {
  preferences.get.mockResolvedValue({ widgets: [{ id: 'my-documents', visible: true, width: 'third', height: 5 }, { id: 'pending-work', visible: true, width: 'half', height: 99 }] });
  render(<DashboardWidgets widgets={widgets} />);
  await waitFor(() => expect(tile('my-documents')).toHaveAttribute('data-widget-w', '4'));
  expect(tile('my-documents')).toHaveAttribute('data-widget-h', '18'); // 400 px
  expect(tile('pending-work')).not.toHaveAttribute('data-widget-h');
  expect(order()).toEqual(['my-documents', 'pending-work']);
  expect(at('pending-work').y).toBe(at('my-documents').y); // 1/3 and 1/2 share a row
});

it('reads saved places: the second card first when it is placed above', async () => {
  preferences.get.mockResolvedValue({ widgets: [{ id: 'my-documents', visible: true, x: 0, y: 20, w: 12 }, { id: 'pending-work', visible: true, x: 3, y: 0, w: 9, h: 8 }] });
  render(<DashboardWidgets widgets={widgets} />);
  await waitFor(() => expect(order()).toEqual(['pending-work', 'my-documents']));
  expect(tile('pending-work')).toHaveAttribute('data-widget-h', '8');
  expect(at('pending-work').x).toBeGreaterThan(0);
});

it('lists the cards on a narrow dashboard, where they cannot be moved or resized but can be removed', async () => {
  grid.width = 800;
  render(<DashboardWidgets widgets={widgets} />); await edit();
  expect(screen.getByText('Widen the window to move or resize cards. You can still add and remove cards.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Move My documents' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: /^Resize/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Pending work from the dashboard' }));
  expect(tile('pending-work')).toBeNull();
});

it('lays cards out row after row and reads only well-formed saved cards', () => {
  expect(flowLayout([{ w: 6 }, { w: 6 }, { w: 4 }, { w: 9 }])).toEqual([{ w: 6, x: 0, y: 0 }, { w: 6, x: 6, y: 0 }, { w: 4, x: 0, y: 1 }, { w: 9, x: 0, y: 2 }]);
  expect(readSaved({ id: 'a', visible: true, x: 6, y: 0, w: 7 })).toBeNull(); // does not fit in 12 columns
  expect(readSaved({ id: 'a', visible: true, width: 'huge' })).toBeNull();
  expect(readSaved({ id: 'a', visible: 'yes', w: 3, x: 0, y: 0 })).toBeNull();
  expect(readSaved({ id: 'a', visible: true, x: 0, y: 4, w: 3, h: 2 })).toEqual({ id: 'a', visible: true, x: 0, y: 4, w: 3, h: undefined }); // below the lowest height
});

const withLibrary = [
  ...widgets,
  { id: 'audit-recent-events', label: 'Recent audit events', width: 'half' as const, defaultVisible: false, content: <p>Audit content</p> },
];

it('keeps a library card off the dashboard until it is added, then puts it last and saves it as shown', async () => {
  render(<DashboardWidgets widgets={withLibrary} />); await edit();
  expect(order()).toEqual(['my-documents', 'pending-work']);
  fireEvent.click(screen.getByRole('button', { name: 'Widget Library' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Audit Trail/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add Recent audit events' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(order()).toEqual(['my-documents', 'pending-work', 'audit-recent-events']));
  fireEvent.click(screen.getByRole('button', { name: 'Save Layout' }));
  await waitFor(() => expect(preferences.save).toHaveBeenCalledWith('dashboard-layout', { widgets: expect.arrayContaining([expect.objectContaining({ id: 'audit-recent-events', visible: true, x: 0, w: 6 })]) }));
});

it('does not bring a library card back for a person whose saved layout predates it', async () => {
  preferences.get.mockResolvedValue({ widgets: [{ id: 'my-documents', visible: true, width: 'half' }, { id: 'pending-work', visible: true, width: 'half' }] });
  render(<DashboardWidgets widgets={withLibrary} />);
  await waitFor(() => expect(order()).toEqual(['my-documents', 'pending-work']));
  expect(screen.queryByText('Audit content')).toBeNull();
});

it('filters the library by module chip and shows each card with a sample picture, its name and what it shows', async () => {
  render(<DashboardWidgets widgets={withLibrary} />); await edit();
  fireEvent.click(screen.getByRole('button', { name: 'Widget Library' }));
  const dialog = within(screen.getByRole('dialog'));
  const all = dialog.getByRole('button', { name: /All/ });
  expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(all).toHaveTextContent('3');
  // the preview is a sample picture shipped with the app: the library builds no live card and reads no data
  expect(dialog.queryByText('Audit content')).toBeNull();
  expect(document.querySelector('[data-widget-library-item="audit-recent-events"] img')).toHaveAttribute('src', '/dashboard-previews/audit-recent-events.webp');
  expect(dialog.getAllByText('On your dashboard')).toHaveLength(2); // the footer says it in words, with one button
  expect(dialog.getByRole('button', { name: 'Add Recent audit events' })).toBeInTheDocument();
  const moduleChip = dialog.getByRole('button', { name: /Audit Trail/ });
  fireEvent.click(moduleChip);
  expect(moduleChip).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => expect(dialog.queryByText('My documents', { selector: 'h4' })).toBeNull());
  expect(dialog.getByText('Recent audit events', { selector: 'h4' })).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: /All/ }));
  fireEvent.change(dialog.getByLabelText('Search cards'), { target: { value: 'audit events' } });
  await waitFor(() => expect(dialog.queryByText('My documents', { selector: 'h4' })).toBeNull());
  expect(dialog.getByText('Recent audit events', { selector: 'h4' })).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Search cards'), { target: { value: 'zzz' } });
  expect(dialog.getByText('No card matches.')).toBeInTheDocument();
});

it('takes a card off the dashboard from its own remove button, and it can be added back from the library', async () => {
  render(<DashboardWidgets widgets={widgets} />); await edit();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Pending work from the dashboard' }));
  expect(order()).toEqual(['my-documents']);
  fireEvent.click(screen.getByRole('button', { name: 'Widget Library' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add Pending work' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(order()).toEqual(['my-documents', 'pending-work']));
});

it('opens the library straight from the page, in edit mode', async () => {
  render(<DashboardWidgets widgets={withLibrary} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add Widgets' })).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: 'Add Widgets' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save Layout' })).toBeInTheDocument();
});

it('shows a leading card first, and keeps the page title, even when the saved layout does not know the card yet', async () => {
  preferences.get.mockResolvedValue({ widgets: [{ id: 'my-documents', visible: true, width: 'half' }, { id: 'pending-work', visible: true, width: 'half' }] });
  const leading = { id: 'overview-attention', label: 'Needs attention', width: 'half' as const, leading: true, content: <p>Attention content</p> };
  render(<DashboardWidgets title="Dashboard" widgets={[...widgets, leading]} />);
  // first in reading order, at the top left (a half card leaves room beside it, which the grid fills)
  await waitFor(() => expect(order()[0]).toBe('overview-attention'));
  expect(at('overview-attention')).toEqual({ x: 0, y: 0 });
  await edit();
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Move Needs attention' })).toBeInTheDocument();
});
