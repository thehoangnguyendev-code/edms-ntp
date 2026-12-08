import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ComplianceSummaryTab } from "@/features/training-activities/compliance/tabs/ComplianceSummaryTab";

const api = vi.hoisted(() => ({ summary: vi.fn(), summaryPositions: vi.fn(), printSummary: vi.fn() }));
vi.mock("@/api/trainingActivities", async (original) => ({ ...(await original<object>()), trainingComplianceApi: api }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
// One function for every render, as the real hook gives: the table asks again when it changes.
const toast = vi.hoisted(() => ({ showToast: () => undefined }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u" } }) }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

const summary = { hasEffectiveMatrix: true, percentTrained: 37, ok: 186, required: 502, missing: 294 };
const rows = { data: [{ id: "analyst", name: "QC Analyst", people: 11, ok: 1, due: 0, updateNeeded: 0, missing: 2 }], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } };
const department = { id: "department", label: "Department", value: "qc", options: [{ label: "Quality Control", value: "qc" }], onChange: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

describe("Compliance summary: the figures and the table are shown together", () => {
  it.each(["figures", "table"])("holds the %s until the other answer has arrived", async (first) => {
    const figures = deferred<typeof summary>();
    const positions = deferred<typeof rows>();
    api.summary.mockReturnValue(figures.promise);
    api.summaryPositions.mockReturnValue(positions.promise);
    render(<MemoryRouter><ComplianceSummaryTab departmentId="qc" departmentFilter={department} /></MemoryRouter>);

    await act(async () => { if (first === "figures") figures.resolve(summary); else positions.resolve(rows); });
    expect(screen.queryByText("294")).toBeNull();
    expect(screen.queryByText("QC Analyst")).toBeNull();

    await act(async () => { if (first === "figures") positions.resolve(rows); else figures.resolve(summary); });
    expect(screen.getByText("294")).toBeTruthy();
    expect(screen.getByText("QC Analyst")).toBeTruthy();
  });
});
