import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({ mine: vi.fn(), receive: vi.fn() }));
vi.mock("@/api/trainingActivities", () => ({ trainingCopyApi: api, trainingError: () => "error" }));
vi.mock("@/components/ui/toast/Toast", () => {
  const showToast = vi.fn();
  return { useToast: () => ({ showToast }) };
});
vi.mock("@/hooks/listFilters", () => ({
  useDepartmentNameOptions: () => [{ label: "Quality Assurance", value: "Quality Assurance" }],
  useDateRange: (key: string, label: string) => ({ from: "", to: "", isSet: false, clear: vi.fn(), filter: { id: key, label, from: "", to: "", onChange: vi.fn() }, params: () => ({}) }),
  resettingDates: (dates: unknown[]) => dates,
}));
vi.mock("@/components/table/ReportListToolbar", () => ({
  ReportListToolbar: ({ search, onSearch, filters, dates, onClear, children }: any) => <div>
    <input aria-label="Search" value={search} onChange={(event) => onSearch(event.target.value)} />
    {filters.map((filter: any) => <select key={filter.id} aria-label={filter.label} value={filter.value} onChange={(event) => filter.onChange(event.target.value)}>{filter.options.map((option: any) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>)}
    {dates.map((d: any) => <span key={d.id}>{d.label}</span>)}
    <button onClick={onClear}>Clear Filters</button>{children}
  </div>,
}));

import { MyTrainingCopiesTab } from "@/features/training-activities/my-training/tabs/MyTrainingCopiesTab";

const row = { id: "c1", objectType: "TRAINING_REQUIREMENT", objectId: "r1", objectName: "REQ/2026-003", fromDepartment: "Quality Assurance", sentAt: "2026-10-18T02:00:00Z", sentByName: "Sender A", note: "E2E copy", receivedAt: "2026-10-18T03:00:00Z", receivedByName: "Receiver B", canReceive: false };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  sessionStorage.clear();
  vi.clearAllMocks();
  api.mine.mockImplementation(async (params: any) => ({ data: [row], pagination: { page: params.page, limit: params.limit, total: 1, totalPages: 1 } }));
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("Copies Received", () => {
  it("returns to the last available pending page after receipt", async () => {
    let done = false;
    api.receive.mockImplementation(async () => { done = true; });
    api.mine.mockImplementation(async ({ page }) => ({
      data: page === 2 && done ? [] : [{ ...row, receivedAt: null, canReceive: true }],
      pagination: { page, limit: 10, total: done ? 10 : 11, totalPages: done ? 1 : 2 },
    }));
    render(<MemoryRouter><MyTrainingCopiesTab /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "PENDING" } });
    fireEvent.click(await screen.findByRole("button", { name: /next page|^next$/i }));
    await waitFor(() => expect(api.mine.mock.calls.at(-1)[0].page).toBe(2));
    fireEvent.click(await screen.findByRole("button", { name: /confirm received/i }));
    await waitFor(() => expect(api.mine.mock.calls.at(-1)[0]).toMatchObject({ page: 1, state: "PENDING" }));
    expect(await screen.findByText(row.objectName)).toBeInTheDocument();
  });
  it("shows who and when in separate columns", async () => {
    render(<MemoryRouter><MyTrainingCopiesTab /></MemoryRouter>);
    await screen.findByText("REQ/2026-003");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["No.", "Type", "Reference", "From department", "Sent By", "Sent On", "Note", "Status", "Received By", "Received On", "Action"]);
    expect(screen.getByRole("cell", { name: "Received" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm received/i })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Sender A" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Receiver B" })).toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: /^18\/10\/2026 \d{2}:00:00$/ })).toHaveLength(2);
  });

  it("confirms a pending copy from Action and refreshes its status", async () => {
    api.mine.mockResolvedValueOnce({ data: [{ ...row, receivedAt: null, receivedByName: null, canReceive: true }], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
    render(<MemoryRouter><MyTrainingCopiesTab /></MemoryRouter>);
    const button = await screen.findByRole("button", { name: /Confirm received/i });
    expect(screen.getByRole("cell", { name: "Not received" })).not.toContainElement(button);
    expect(screen.getAllByRole("cell").at(-1)).toContainElement(button);
    fireEvent.click(button);
    expect(api.receive).toHaveBeenCalledWith(row.id);
    expect(await screen.findByRole("cell", { name: "Received" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm received/i })).not.toBeInTheDocument();
  });

  it("sends search and filters to the server and clears them", async () => {
    render(<MemoryRouter><MyTrainingCopiesTab /></MemoryRouter>);
    await waitFor(() => expect(api.mine).toHaveBeenCalled());
    expect(screen.getByText("Sent Date Range")).toBeInTheDocument();
    expect(screen.getByText("Received Date Range")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "TRAINING_REQUIREMENT" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "PENDING" } });
    fireEvent.change(screen.getByLabelText("From department"), { target: { value: "Quality Assurance" } });
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "REQ" } });
    await waitFor(() => expect(api.mine).toHaveBeenLastCalledWith(expect.objectContaining({ objectType: "TRAINING_REQUIREMENT", state: "PENDING", fromDepartment: "Quality Assurance", search: "REQ", page: 1 }), expect.anything()));
    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(api.mine).toHaveBeenLastCalledWith(expect.objectContaining({ objectType: undefined, state: undefined, fromDepartment: undefined, search: undefined }), expect.anything()));
  });
});
