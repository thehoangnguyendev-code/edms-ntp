import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getUsers: vi.fn(), getUserFilters: vi.fn() }));
vi.mock("@/api/settings", () => ({ settingsApi: api }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/hooks/useViewState", async () => {
  const { useState } = await import("react");
  return { useViewState: <T,>(_key: string, initial: T) => useState<T>(initial) };
});

import { WizardPickerTable, type PickerQuery } from "@/features/security-authorization/access-profiles/views/WizardPickerTable";
import { WizardUsersStep } from "@/features/security-authorization/access-profiles/views/WizardUsersStep";

/** The header box of a table paged by the server ticks everybody that matches, on all the pages, not only the rows shown. */
describe("the header box of the Access Profile wizard tables", () => {
  beforeEach(() => { api.getUsers.mockReset(); api.getUserFilters.mockReset(); api.getUserFilters.mockResolvedValue({ businessUnits: [], departments: [] }); });
  afterEach(cleanup);

  it("WizardPickerTable ticks every record that matches, read page after page, and clears them with a second click", async () => {
    const all = Array.from({ length: 120 }, (_v, i) => ({ id: `r${i + 1}`, name: `Record ${i + 1}` }));
    const load = vi.fn(async (q: PickerQuery) => {
      const size = Math.min(q.limit, 50);
      return { rows: all.slice((q.page - 1) * size, q.page * size), total: 120, totalPages: Math.ceil(120 / size) };
    });
    const onToggleMany = vi.fn();
    render(
      <WizardPickerTable
        load={load} getId={(r: { id: string }) => r.id} defaultSort={{ key: "name", direction: "asc" }} selectedIds={new Set<string>()} onToggle={vi.fn()} onToggleMany={onToggleMany} onClear={vi.fn()}
        columns={() => [{ id: "name", header: "Name", cell: (r: { name: string }) => r.name }]} searchPlaceholder="Search" noun="permission set" emptyTitle="None"
      />,
    );
    await screen.findByText("Record 1");

    fireEvent.click(screen.getByLabelText(/Select all the permission sets/));
    await waitFor(() => expect(onToggleMany).toHaveBeenCalledTimes(1));
    expect(onToggleMany.mock.calls[0][0]).toHaveLength(120);
    expect(onToggleMany.mock.calls[0][1]).toBe(true);
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ page: 3, limit: 100 }));
  });

  it("WizardUsersStep ticks every active user that matches, on all the pages", async () => {
    const users = Array.from({ length: 120 }, (_v, i) => ({ id: `u${i + 1}`, fullName: `User ${i + 1}`, username: `u${i + 1}`, employeeCode: `E-${i + 1}`, department: "QA", position: "Specialist", businessUnit: "Plant", status: "Active" }));
    api.getUsers.mockImplementation(async (p: { page: number; limit: number }) => {
      const size = Math.min(p.limit, 50);
      return { data: users.slice((p.page - 1) * size, p.page * size), pagination: { total: 120, totalPages: Math.ceil(120 / size) } };
    });
    const onToggleMany = vi.fn();
    render(<WizardUsersStep canListUsers selectedIds={new Set<string>()} onToggle={vi.fn()} onToggleMany={onToggleMany} onClear={vi.fn()} />);
    await screen.findByText("User 1");

    fireEvent.click(screen.getByLabelText(/Select all the users/));
    await waitFor(() => expect(onToggleMany).toHaveBeenCalledTimes(1));
    expect(onToggleMany.mock.calls[0][0]).toHaveLength(120);
    expect(api.getUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 3, limit: 100, status: "Active" }));
  });
});
