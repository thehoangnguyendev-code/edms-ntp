import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  impactDetail: vi.fn(), requiredPeople: vi.fn(), impactAssessments: vi.fn(), impactAssessmentPeople: vi.fn(), impactSubmissions: vi.fn(), impactSubmissionPeople: vi.fn(),
}));
const page = (data: unknown[]) => ({ data, pagination: { page: 1, limit: 10, total: data.length, totalPages: 1 } });
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingFollowUpApi: api }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: () => undefined }) }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/audit-trail/AuditTrailTab", () => ({ AuditTrailTab: () => <div>audit-tab</div> }));
vi.mock("@/components/training/RequiredPeopleDialog", () => ({ RequiredPeopleEditor: ({ readOnly, list, signing }: { readOnly?: boolean; signing?: boolean; list?: { people: { fullName: string }[] } }) => <div>people-list {readOnly ? "read-only" : "editable"} {list?.people.map((p) => p.fullName).join(",")}{signing ? " signing" : ""}</div> }));
vi.mock("@/features/training-activities/matrices/DocumentImpactAssessmentView", () => ({
  IMPACT_COLOR: { PENDING: "red", MATRIX_UPDATE_PENDING: "amber", DONE: "emerald" },
  IMPACT_LABEL: { PENDING: "Pending Impact Assessment", MATRIX_UPDATE_PENDING: "Pending Matrix Update", DONE: "Done" },
  NEXT_ACTION_LABEL: { ASSESS: "Assess the impact", SEND_LIST: "Send the list of people to Document Control" },
  OUTCOME_LABEL: { MATRIX_UPDATE_NEEDED: "The matrix must be updated", NO_TRAINING_IMPACT: "No training impact" },
}));

import { DocumentImpactAssessmentDetailView } from "@/features/training-activities/matrices/DocumentImpactAssessmentDetailView";

const detail = {
  id: "line1", documentId: "doc1", documentNumber: "SOP.10292", documentName: "Cleaning", revisionNumber: "02", departmentName: "Quality Assurance", trainingNumber: "TRN/QA/26-002", activityId: "act1", activityStatus: "PLANNED",
  createdAt: "2026-10-20T00:00:00Z", impactStatus: "DONE", outcome: "MATRIX_UPDATE_NEEDED", assessedByName: "An Nguyen", assessedAt: "2026-11-20T03:00:00Z", assessmentReason: "New SOP", canAssess: true, canOpen: true,
  needsTraining: true, canSendList: true, listPending: true, nextAction: "SEND_LIST", positionNames: ["QA Specialist"], effectiveMatrixVersion: 3,
};

beforeEach(() => {
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.values(api).forEach((f) => f.mockReset());
  api.impactDetail.mockResolvedValue(detail);
  api.requiredPeople.mockResolvedValue({ people: [{ personId: "p1", fullName: "Binh Tran", email: "binh@example.com", source: "POSITION" }], needsTraining: true, pending: true });
  api.impactAssessments.mockResolvedValue(page([
    { id: "as2", outcome: "NO_TRAINING_IMPACT", reason: "Editorial change only", assessedAt: "2026-11-21T03:00:00Z", assessedByName: "An Nguyen", signed: true, positionNames: null, hasPreviousList: true },
    { id: "as1", outcome: "MATRIX_UPDATE_NEEDED", reason: null, assessedAt: "2026-11-20T03:00:00Z", assessedByName: "An Nguyen", signed: false, positionNames: "QA Specialist", hasPreviousList: false },
  ]));
  api.impactSubmissions.mockResolvedValue(page([{ id: "s1", submittedAt: "2026-11-22T03:00:00Z", submittedByName: "An Nguyen", peopleCount: 4, signed: true }]));
  api.impactAssessmentPeople.mockResolvedValue([{ fullName: "Old Person", source: "POSITION" }]);
  api.impactSubmissionPeople.mockResolvedValue([{ fullName: "Sent Person", source: "ADDED", reason: "Covers the shift" }]);
  try { window.localStorage.clear(); } catch { /* storage may be unavailable */ }
});
afterEach(cleanup);

const open = async () => {
  render(<MemoryRouter initialEntries={["/training-management/document-impact-assessment/line1"]}><Routes><Route path="/training-management/document-impact-assessment/:distributionId" element={<DocumentImpactAssessmentDetailView />} /><Route path="*" element={<div>elsewhere</div>} /></Routes></MemoryRouter>);
  await screen.findByDisplayValue("SOP.10292");
};

describe("Document Impact Assessment Details", () => {
  it("shows the line, with the tabs of the people, the history of the assessments, the lists sent and the audit trail", async () => {
    await open();

    expect(screen.getByRole("heading", { name: "Document Impact Assessment Details" })).toBeTruthy();
    expect(screen.getByDisplayValue("QA Specialist")).toBeTruthy();
    for (const tab of ["People to Be Trained", "Assessment History", "Lists Sent", "Audit Trail"]) expect(screen.getAllByText(tab).length).toBeGreaterThan(0);
  });

  it("lists every assessment with its reason and signature, and opens the list that an assessment replaced", async () => {
    await open();
    fireEvent.click(screen.getByText("Assessment History"));

    expect(await screen.findByText("Editorial change only")).toBeTruthy();
    expect(screen.getByText("Signed")).toBeTruthy();
    expect(screen.getAllByText("Not signed").length).toBeGreaterThan(0);
    expect(api.impactAssessments).toHaveBeenCalledWith("line1", expect.objectContaining({ page: 1, limit: 10 }));
    // only the assessment that replaced a list offers it
    const views = screen.getAllByRole("button", { name: "View" });
    expect(views).toHaveLength(1);
    fireEvent.click(views[0]);
    expect(await screen.findByText("Old Person")).toBeTruthy();
    expect(api.impactAssessmentPeople).toHaveBeenCalledWith("line1", "as2");
  });

  it("lists the lists sent to Document Control and shows who was on one when it was sent", async () => {
    await open();
    fireEvent.click(screen.getByText("Lists Sent"));

    expect(await screen.findByText("4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByText("Sent Person")).toBeTruthy();
    expect(screen.getByText("Covers the shift")).toBeTruthy();
    expect(api.impactSubmissionPeople).toHaveBeenCalledWith("line1", "s1");
  });

  it("shows the commands the server allows and none of them when it allows nothing", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Assess Again" })).toBeTruthy();
    // the list is changed and sent in the tab itself, never through a second window
    // nothing waits to be sent: no command to send it
    expect(screen.queryByRole("button", { name: "Send the list to DCO" })).toBeNull();
    fireEvent.click(screen.getByText("People to Be Trained"));
    expect(await screen.findByText("people-list editable Binh Tran")).toBeTruthy();
    cleanup();

    api.impactDetail.mockResolvedValue({ ...detail, canAssess: false, canSendList: false, listPending: false });
    await open();
    expect(screen.queryByRole("button", { name: "Assess Again" })).toBeNull();
    // a person who may only look sees the same list in the tab, unchangeable
    fireEvent.click(screen.getByText("People to Be Trained"));
    expect(await screen.findByText("people-list read-only Binh Tran")).toBeTruthy();
  });

  it("sends the list from the actions of the page: the signing opens over the tab of the people", async () => {
    api.requiredPeople.mockResolvedValue({ people: [{ personId: "p1", fullName: "Binh Tran", email: "binh@example.com", source: "POSITION" }], needsTraining: true, pending: true, canEdit: true, canSubmit: true });
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Send the list to DCO" }));
    expect(await screen.findByText("people-list editable Binh Tran signing")).toBeTruthy();
  });

  it("says why the page cannot be opened when the server refuses it, and reads nothing else", async () => {
    api.impactDetail.mockRejectedValue({ response: { status: 403, data: { message: "TRAINING_SCOPE_DENIED" } } });
    render(<MemoryRouter initialEntries={["/training-management/document-impact-assessment/line1"]}><Routes><Route path="/training-management/document-impact-assessment/:distributionId" element={<DocumentImpactAssessmentDetailView />} /></Routes></MemoryRouter>);

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByText("SOP.10292")).toBeNull();
  });
});
