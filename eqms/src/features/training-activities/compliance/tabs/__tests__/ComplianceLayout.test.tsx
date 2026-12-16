import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ComplianceCompletionTab } from "@/features/training-activities/compliance/tabs/ComplianceCompletionTab";
import { ComplianceGapsTab } from "@/features/training-activities/compliance/tabs/ComplianceGapsTab";

const api = vi.hoisted(() => ({ positions: vi.fn(), matrixCompletion: vi.fn(), coverage: vi.fn(), gapTrainings: vi.fn() }));
const access = vi.hoisted(() => ({ organize: false }));
vi.mock("@/api/trainingActivities", async (original) => ({ ...(await original<object>()), trainingComplianceApi: api }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => access.organize }) }));

const department = { id: "department", label: "Department", value: "qa", options: [{ label: "Quality Assurance", value: "qa" }], onChange: vi.fn() };
const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  access.organize = false;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = vi.fn().mockImplementation((query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  api.positions.mockImplementation((_department?: string, senior?: boolean) => Promise.resolve(senior ? [] : [{ id: "dco", name: "DCO Staff", code: "DCO", peopleCount: 3, rowCount: 1 }]));
  api.matrixCompletion.mockResolvedValue({ hasEffectiveMatrix: true, data: [], columns: [], pagination: { ...pagination, total: 0 }, columnPagination: pagination });
  api.gapTrainings.mockResolvedValue({ matrixVersionNo: 1, data: [{ id: "gmp", title: "GMP basics", people: 3, missing: 3, updateNeeded: 0, due: 0 }] });
  api.coverage.mockResolvedValue({ data: [{ pid: "p1", fullName: "Trainee One", employeeCode: "TEST-01", positionName: "DCO Staff", title: "GMP basics", status: "MISSING", annualRequired: true }], pagination });
});
afterEach(cleanup);

describe("M1 / G1 preserve filter and authorization behavior", () => {
  it.each(["success", "failure"])("ignores a late %s from the previous Gap List department", async (outcome) => {
    let finish!: () => void;
    api.gapTrainings.mockImplementationOnce(() => new Promise((resolve, reject) => {
      finish = () => outcome === "failure" ? reject(new Error("offline")) : resolve({ matrixVersionNo: 2, data: [] });
    }));
    const view = (id: string) => <MemoryRouter><ComplianceGapsTab departmentId={id} departmentFilter={{ ...department, value: id }} /></MemoryRouter>;
    const { rerender } = render(view("qc"));
    expect(api.gapTrainings).toHaveBeenCalledWith("qc");
    rerender(view("qa"));
    await screen.findByText("Required training with a gap");
    await act(async () => finish());
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("combobox", { name: "Required training" }));
    expect(screen.getByRole("option", { name: /GMP basics \(3\)/ })).toBeTruthy();
  });

  it("keeps row mode's server parameters and only offers person filters in person mode", async () => {
    render(<MemoryRouter><ComplianceCompletionTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenCalledWith(expect.objectContaining({ departmentId: "qa", positionId: "dco", columnLimit: 200, page: 1 })));
    expect(screen.getByRole("combobox", { name: "State" })).toBeDisabled();
    fireEvent.click(screen.getAllByRole("tab", { name: /By position/i })[0]);
    expect(screen.getByRole("combobox", { name: "State" })).not.toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Gap analysis" })).toBeTruthy();
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ columnLimit: 200, page: 1 })));
  });

  it("clears the search while retaining the selected department and position", async () => {
    render(<MemoryRouter><ComplianceCompletionTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenCalled());
    fireEvent.change(screen.getAllByRole("textbox", { name: "Search" })[0], { target: { value: "Trainee" } });
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Trainee", positionId: "dco" })));
    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ search: undefined, departmentId: "qa", positionId: "dco" })));
    expect(department.onChange).not.toHaveBeenCalled();
  });

  it("shows a senior manager's own matrix without the department, search, state and gap filters", async () => {
    api.positions.mockImplementation((_department?: string, senior?: boolean) => Promise.resolve(senior ? [{ id: "sm-qm", code: "SM-QM", name: "Quality Manager", peopleCount: 1, rowCount: 3, departmentId: "qa-own" }] : [{ id: "dco", name: "DCO Staff", code: "DCO", peopleCount: 3, rowCount: 1 }]));
    render(<MemoryRouter><ComplianceCompletionTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("combobox", { name: "Matrix" }));
    fireEvent.click(screen.getByRole("option", { name: "Senior management" }));
    await waitFor(() => expect(api.matrixCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ positionId: "sm-qm", departmentId: "qa-own", search: undefined, status: undefined, gapsOnly: false })));
    expect(screen.queryByRole("textbox", { name: "Search" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Department" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "State" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Work Position" })).toBeTruthy();
  });

  it("leaves out the positions the matrix asks nothing of until the person wants them", async () => {
    const column = (positionId: string, name: string, ticked: boolean) => ({ positionId, name, ticked, peopleCount: 1, done: 0, required: 0, cells: {} });
    api.matrixCompletion.mockResolvedValue({ hasEffectiveMatrix: true, data: [], columns: [{ rowId: "r1", group: "SOP", code: "SOP.0003", title: "Training", annual: false }], positionColumns: [column("a", "DCO Staff", true), column("b", "Trial Role", false)], pagination, columnPagination: pagination });
    render(<MemoryRouter><ComplianceCompletionTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    fireEvent.click(screen.getAllByRole("tab", { name: /By position/i })[0]);
    expect(await screen.findByRole("columnheader", { name: "DCO Staff" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Trial Role" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Only Work Positions with a requirement" }));
    expect(screen.getByRole("columnheader", { name: "Trial Role" })).toBeTruthy();
  });

  it("filters by the required training on the server and does not offer selection without organize permission", async () => {
    render(<MemoryRouter><ComplianceGapsTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    await screen.findByText("Trainee One");
    fireEvent.click(screen.getByRole("combobox", { name: "Required training" }));
    fireEvent.click(screen.getByRole("option", { name: /GMP basics \(3\)/ }));
    await waitFor(() => expect(api.coverage).toHaveBeenLastCalledWith(expect.objectContaining({ departmentId: "qa", rowId: "gmp", page: 1 })));
    expect(screen.queryByRole("checkbox", { name: /Select the lines/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to a Training" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Employees" })).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Status" }));
    fireEvent.click(screen.getByRole("option", { name: "Not trained" }));
    await waitFor(() => expect(api.coverage).toHaveBeenLastCalledWith(expect.objectContaining({ status: "MISSING", rowId: "gmp" })));
    fireEvent.click(screen.getByRole("combobox", { name: "Employees" }));
    fireEvent.click(screen.getByRole("option", { name: "New employees only" }));
    await waitFor(() => expect(api.coverage).toHaveBeenLastCalledWith(expect.objectContaining({ newOnly: true, rowId: "gmp" })));
    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(api.coverage).toHaveBeenLastCalledWith(expect.objectContaining({ status: undefined, newOnly: undefined, rowId: undefined, departmentId: "qa" })));
  });

  it("keeps permitted record selection and the add-to-training action", async () => {
    access.organize = true;
    render(<MemoryRouter><ComplianceGapsTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    await screen.findByText("Trainee One");
    fireEvent.click(screen.getByRole("checkbox", { name: /Select Trainee One/ }));
    expect(screen.getByRole("button", { name: "Add to a Training" })).not.toBeDisabled();
  });
});

describe("a choice that mixes trainings", () => {
  it("says why nobody can be added yet, and keeps one training in one click", async () => {
    access.organize = true;
    api.coverage.mockResolvedValue({ data: [
      { pid: "p1", fullName: "Trainee One", title: "Fire safety", status: "MISSING", annualRequired: false },
      { pid: "p2", fullName: "Trainee Two", title: "Laboratory practice", status: "MISSING", annualRequired: true },
    ], pagination: { ...pagination, total: 2 } });
    render(<MemoryRouter><ComplianceGapsTab departmentId="qa" departmentFilter={department} /></MemoryRouter>);
    await screen.findByText("Trainee One");
    fireEvent.click(screen.getByRole("checkbox", { name: /Select Trainee One/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select Trainee Two/ }));

    expect(screen.getByRole("button", { name: "Add to a Training" })).toBeDisabled();
    expect(screen.getByText(/of 2 different trainings/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fire safety (1)" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Laboratory practice (1)" }));
    expect(screen.getByRole("button", { name: "Add to a Training" })).not.toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Select Trainee One/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Select Trainee Two/ })).toBeChecked();
  });
});

