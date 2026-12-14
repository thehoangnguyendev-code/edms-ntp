import React from 'react';
import { Link, MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ canManage: true, go: vi.fn(), load: vi.fn(), save: vi.fn(), duties: vi.fn() }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ hasPermissionAlias: () => state.canManage }) }));
vi.mock('@/hooks/useLeaveGuard', () => ({ useLeaveGuard: () => ({ go: state.go, modal: null }) }));
vi.mock('@/components/ui/toast/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/components/ui/page/PageHeader', () => ({ PageHeader: ({ title, actions }: any) => <header><h1>{title}</h1>{actions}</header> }));
vi.mock('@/api/settings', () => ({ settingsApi: { getDocumentPropertiesConfig: state.load, updateDocumentPropertiesConfig: state.save, getDocumentDutyReminders: state.duties } }));
vi.mock("@/features/settings/api/documentNameFormats", () => ({ documentNameFormatApi: { getFormats: async () => [] } }));
import { DocumentPropertiesView } from '@/features/settings/document-administration/DocumentPropertiesView';

beforeEach(() => {
  state.canManage = true; state.go.mockClear(); state.save.mockReset(); state.load.mockReset();
  state.duties.mockReset(); state.duties.mockResolvedValue({ duties: [
    { code: 'REVIEW_PLAN', enabled: true, value: 3, unit: 'MONTHS', lookaheadMonths: 3, lastSentOn: null, nextDueOn: '2027-02-28', recipients: [{ fullName: 'An Officer', department: 'Quality Assurance' }] },
    { code: 'EFFECTIVE_LIST', enabled: true, value: 12, unit: 'MONTHS', lookaheadMonths: 3, lastSentOn: '2026-01-02', nextDueOn: '2027-01-02', recipients: [] },
    { code: 'CONTROLLED_COPY_LIST', enabled: false, value: 1, unit: 'MONTHS', lookaheadMonths: 3, lastSentOn: null, nextDueOn: null, recipients: [{ fullName: 'An Officer', department: 'Quality Assurance' }] },
  ] });
  state.load.mockResolvedValue({ maxFileSizeMB: 25, enableWatermark: false, allowDownload: true, serialNumberDigits: 4, knowledgeVisibilityMode: 'OWN_DEPARTMENT' });
});
afterEach(cleanup);

describe('Document Properties tabs and contextual details', () => {
  it('returns to Visibility on a fresh menu navigation without saving', async () => {
    render(<MemoryRouter initialEntries={['/properties?tab=review']}><Link to="/properties">Menu</Link><DocumentPropertiesView /></MemoryRouter>);
    await screen.findByRole('tab', { name: /^Document Review/, selected: true });
    fireEvent.click(screen.getByText('Menu'));
    expect(screen.getByRole('tab', { name: 'Visibility', selected: true })).toBeInTheDocument();
    expect(state.save).not.toHaveBeenCalled();
  });

  it('shows the six sections as tabs and retains unsaved edits across tabs', async () => {
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: 'Visibility' });
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'document-properties-panel-visibility');
    fireEvent.click(screen.getByRole('tab', { name: /^Numbering & Effective Date/ }));
    const panel = screen.getByRole('tabpanel');
    const serial = within(panel).getAllByRole('spinbutton').find((input) => (input as HTMLInputElement).value === '4')!;
    fireEvent.change(serial, { target: { value: '6' } });
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^Numbering & Effective Date/ }));
    expect(serial).toHaveValue(6);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(state.save).not.toHaveBeenCalled();
    expect(state.load).toHaveBeenCalledOnce();
    state.save.mockImplementation(async (policy) => policy);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const confirmation = await screen.findByRole('dialog', { name: 'Save Document Properties?' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ serialNumberDigits: 6, maxFileSizeMB: 25, knowledgeVisibilityMode: 'OWN_DEPARTMENT' })));
  });
  it('keeps details click-only and retains its guarded navigation action', async () => {
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    const trigger = (await screen.findAllByRole('button', { name: 'More details' }))[0];
    expect(trigger.querySelector('svg')).toBeTruthy();
    expect(trigger).not.toHaveTextContent('Details');
    expect(trigger).toHaveClass('h-4', 'w-4', 'border-0', 'bg-transparent', 'p-0');
    fireEvent.mouseEnter(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Each Access Profile has a');
    fireEvent.click(within(dialog).getByRole('button', { name: /Security & Authorization/ }));
    expect(state.go).toHaveBeenCalledOnce();
    expect(state.save).not.toHaveBeenCalled();
  });
  it('does not grant editing or saving when management permission is absent', async () => {
    state.canManage = false;
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: 'Visibility' });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Numbering & Effective Date/ }));
    expect(within(screen.getByRole('tabpanel')).getAllByRole('spinbutton').every((input) => (input as HTMLInputElement).disabled)).toBe(true);
    expect(state.save).not.toHaveBeenCalled();
  });
  it('shows Add Reminder only in the review header and resets all unsaved changes without saving', async () => {
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: 'Visibility' });
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(within(header).getByRole('button', { name: 'Reset' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add Reminder' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    const add = within(header).getByRole('button', { name: 'Add Reminder' });
    expect(add).toHaveClass('bg-emerald-600');
    expect(add.querySelector('svg')).toBeTruthy();
    expect(within(screen.getByRole('tabpanel')).queryByRole('button', { name: 'Add Reminder' })).toBeNull();
    fireEvent.click(add);
    expect(within(screen.getByRole('tabpanel')).getAllByRole('spinbutton')).toHaveLength(4);
    fireEvent.click(screen.getByRole('tab', { name: /^Numbering & Effective Date/ }));
    expect(screen.queryByRole('button', { name: 'Add Reminder' })).toBeNull();
    const serial = within(screen.getByRole('tabpanel')).getAllByRole('spinbutton').find((input) => (input as HTMLInputElement).value === '4')!;
    fireEvent.change(serial, { target: { value: '8' } });
    fireEvent.click(within(header).getByRole('button', { name: 'Reset' }));
    expect(serial).toHaveValue(4);
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    expect(within(screen.getByRole('tabpanel')).getAllByRole('spinbutton')).toHaveLength(3);
    expect(within(header).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(state.save).not.toHaveBeenCalled();
    expect(state.load).toHaveBeenCalledOnce();
  });
  it('requires confirmation before saving and preserves the reminder limit', async () => {
    state.load.mockResolvedValue({ maxFileSizeMB: 25, enableWatermark: false, allowDownload: true,
      periodicReviewReminders: Array.from({ length: 9 }, () => ({ value: 1, unit: 'DAYS' })) });
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: /^Document Review/ });
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Reminder' }));
    expect(screen.queryByRole('button', { name: 'Add Reminder' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const modal = screen.getByRole('dialog', { name: 'Save Document Properties?' });
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    expect(state.save).not.toHaveBeenCalled();
  });

  it('marks only changed tabs, clears reverted changes and clears every dot on Reset', async () => {
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: 'Visibility' });
    const dot = (name: string) => within(screen.getByRole('tab', { name: new RegExp(name) })).queryByRole('img', { name: 'Not saved yet' });
    expect(screen.queryAllByRole('img', { name: 'Not saved yet' })).toHaveLength(0);
    fireEvent.click(screen.getByRole('tab', { name: /^Numbering & Effective Date/ }));
    const serial = within(screen.getByRole('tabpanel')).getAllByRole('spinbutton').find((input) => (input as HTMLInputElement).value === '4')!;
    fireEvent.change(serial, { target: { value: '6' } });
    expect(dot('Numbering & Effective Date')).toHaveClass('bg-amber-500');
    expect(dot('Visibility')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Reminder' }));
    expect(dot('Document Review')).toBeInTheDocument();
    expect(dot('Numbering & Effective Date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Numbering & Effective Date/ }));
    fireEvent.change(serial, { target: { value: '4' } });
    expect(dot('Numbering & Effective Date')).toBeNull();
    expect(dot('Document Review')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryAllByRole('img', { name: 'Not saved yet' })).toHaveLength(0);
    expect(state.save).not.toHaveBeenCalled();
  });
  it('keeps dots after a failed save and clears them only after successful confirmation', async () => {
    state.save.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(async (policy) => policy);
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: /^Document Review/ });
    fireEvent.click(screen.getByRole('tab', { name: /^Document Review/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Reminder' }));
    for (let attempt = 0; attempt < 2; attempt++) {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      const modal = screen.getByRole('dialog', { name: 'Save Document Properties?' });
      fireEvent.click(within(modal).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(state.save).toHaveBeenCalledTimes(attempt + 1));
      if (attempt === 0) {
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(screen.getByRole('img', { name: 'Not saved yet' })).toBeInTheDocument();
      }
    }
    await waitFor(() => expect(screen.queryAllByRole('img', { name: 'Not saved yet' })).toHaveLength(0));
  });

  it('also tracks visibility, workflow and storage changes independently', async () => {
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    await screen.findByRole('tab', { name: 'Visibility' });
    fireEvent.click(screen.getByRole('checkbox', { name: /All roles/i }));
    fireEvent.click(screen.getByRole('tab', { name: 'Review & Approval Workflow' }));
    fireEvent.change(within(screen.getByRole('tabpanel')).getAllByRole('spinbutton')[0], { target: { value: '8' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Storage & Knowledge Base' }));
    const size = within(screen.getByRole('tabpanel')).getAllByRole('spinbutton').find((input) => (input as HTMLInputElement).value === '25')!;
    fireEvent.change(size, { target: { value: '30' } });
    for (const name of ['Visibility', 'Review & Approval Workflow', 'Storage & Knowledge Base']) {
      expect(within(screen.getByRole('tab', { name: new RegExp(name) })).getByRole('img', { name: 'Not saved yet' })).toHaveClass('bg-amber-500');
    }
    expect(screen.getAllByRole('img', { name: 'Not saved yet' })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryAllByRole('img', { name: 'Not saved yet' })).toHaveLength(0);
  });


  it('sets how often each Document Control duty is told, shows who receives it, and saves the interval in months or days', async () => {
    state.load.mockResolvedValue({ maxFileSizeMB: 25, enableWatermark: false, allowDownload: true });
    state.save.mockImplementation(async (policy) => policy);
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    fireEvent.click(await screen.findByRole('tab', { name: /^Duty Reminders/ }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Document review plan')).toBeInTheDocument();
    expect(within(panel).getByText('List of Effective documents')).toBeInTheDocument();
    // who receives each one (the Admin must know), and the warning where nobody does
    await waitFor(() => expect(within(panel).getAllByText(/An Officer/).length).toBe(2));
    expect(within(panel).getByText(/Nobody holds the permission/)).toBeInTheDocument();
    // the defaults: 3 months, 12 months and 1 month
    const intervals = within(panel).getAllByRole('spinbutton').filter((input) => ['3', '12', '1'].includes((input as HTMLInputElement).value));
    expect(intervals.length).toBeGreaterThanOrEqual(3);
    const plan = within(panel).getAllByRole('spinbutton')[0];
    expect(plan).toHaveValue(3);
    fireEvent.change(plan, { target: { value: '4' } });
    expect(within(screen.getByRole('tab', { name: /^Duty Reminders/ })).getByRole('img', { name: 'Not saved yet' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save Document Properties?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({
      documentDutyReminders: expect.objectContaining({ REVIEW_PLAN: expect.objectContaining({ enabled: true, value: 4, unit: 'MONTHS', lookaheadMonths: 3 }) }),
    })));
    await waitFor(() => expect(state.duties).toHaveBeenCalledTimes(2));   // the people and the next day are read again after a save
  });

  it('does not let a person without the manage permission change a duty', async () => {
    state.canManage = false;
    render(<DocumentPropertiesView />, { wrapper: MemoryRouter });
    fireEvent.click(await screen.findByRole('tab', { name: /^Duty Reminders/ }));
    expect(within(screen.getByRole('tabpanel')).getAllByRole('spinbutton').every((input) => (input as HTMLInputElement).disabled)).toBe(true);
    expect(within(screen.getByRole('tabpanel')).getAllByRole('checkbox').every((input) => (input as HTMLInputElement).disabled)).toBe(true);
  });

});
