import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ documentImpactAssessments: vi.fn(), impactContext: vi.fn(), impactPositions: vi.fn(), assess: vi.fn() }));
const page = (data: unknown[]) => ({ data, pagination: { page: 1, limit: 10, total: data.length, totalPages: 1 } });
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingFollowUpApi: api, trainingRecordsApi: { myDepartment: () => Promise.resolve({ id: "d1" }) } }));
vi.mock("@/api/dictionary", () => ({ dictionaryApi: { getDepartments: () => Promise.resolve([{ id: "d1", name: "Quality Assurance" }]) } }));
const toast = vi.hoisted(() => ({ showToast: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
const permissions = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (code: string) => permissions.codes.has(code) }) }));

import { DocumentImpactAssessmentView } from "@/features/training-activities/matrices/DocumentImpactAssessmentView";

const row = { id: "a1", trainingNumber: "TRN/QA/26-002", trainingTopics: "SOP.10292 Cleaning", activityStatus: "PLANNED", documentId: "doc1", documentNumber: "SOP.10292", documentName: "Cleaning", revisionNumber: "02", departmentName: "Quality Assurance", createdAt: "2026-10-20T00:00:00Z", impactStatus: "PENDING", canAssess: true, canOpen: true };
const context = { activityId: "a1", trainingNumber: "TRN/QA/26-002", documentNumber: "SOP.10292", documentName: "Cleaning", revisionNumber: "02", effectiveMatrix: { id: "m1", versionNo: 3 }, inEffectiveMatrix: false, positionsInMatrix: [], positions: [{ id: "p1", name: "QA Specialist" }, { id: "p2", name: "Operator" }], latest: [] };

beforeEach(() => {
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.values(api).forEach((f) => f.mockReset());
  permissions.codes = new Set();
  api.documentImpactAssessments.mockResolvedValue(page([row]));
  api.impactContext.mockResolvedValue(context);
  api.impactPositions.mockResolvedValue(page([{ id: "p1", code: "QAS", name: "QA Specialist", inMatrix: false }]));
  try { window.localStorage.clear(); } catch { /* storage may be unavailable */ }
});
afterEach(cleanup);

const openDialog = async () => {
  render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
  await screen.findByText("SOP.10292");
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  fireEvent.click(await screen.findByText("Assess Impact"));
  await screen.findByText("Result of the assessment");
};

describe("DocumentImpactAssessmentView", () => {
  it("lists every document of the department by default, not only the ones not done yet", async () => {
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);

    expect(await screen.findByText("SOP.10292")).toBeTruthy();
    expect(screen.getByText("Pending Impact Assessment")).toBeTruthy();
    const params = api.documentImpactAssessments.mock.calls[0][0];
    expect(params.status).toBeUndefined();
    expect(params.needs).toBeUndefined();
    // no column sorts by default: the server puts what the department can act on first (a sort by the status code would put "done" first)
    expect(params.sortBy).toBeFalsy();
  });

  it("has the 'Waiting for me' tab like the other lists: it asks the server for the own department's waiting lines", async () => {
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");
    fireEvent.click(screen.getByRole("tab", { name: /Waiting for me/ }));

    await waitFor(() => expect(api.documentImpactAssessments.mock.calls.at(-1)![0]).toMatchObject({ waitingForMe: true, departmentId: "d1" }));
    expect(screen.getByRole("tab", { name: /All Document Impact Assessments/ })).toBeTruthy();
  });

  it("says what is left to do in a filter and a column", async () => {
    api.documentImpactAssessments.mockResolvedValue(page([{ ...row, nextAction: "ASSESS" }]));
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");

    expect(screen.getAllByText("Action Needed").length).toBeGreaterThan(0);
    expect(screen.getByText("Assess the impact")).toBeTruthy();
  });

  it("opens on the own department and lets any person choose another department to look at (DEC-TRAINING-2026-12-01-02)", async () => {
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");

    expect((screen.getAllByRole("combobox")[0] as HTMLButtonElement).disabled).toBe(false);
    expect(api.documentImpactAssessments.mock.calls[0][0].departmentId).toBe("d1");
  });

  it("says what is left to do on a line that was implemented before its assessment", async () => {
    api.documentImpactAssessments.mockResolvedValue(page([{ ...row, activityStatus: "COMPLETED", canAssess: false, deviation: true, nextAction: "DEVIATION" }]));
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");

    expect(screen.getByText("Implemented before the assessment")).toBeTruthy();
  });

  it("shows the department of each line, since the filter lets a person look at another department", async () => {
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);

    expect(await screen.findByText("SOP.10292")).toBeTruthy();
    expect(screen.getAllByText("Department").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Quality Assurance").length).toBeGreaterThan(0);
  });

  it("offers 'Handle as a Deviation' only for a line implemented before its assessment, and records nothing", async () => {
    api.documentImpactAssessments.mockResolvedValue(page([{ ...row, activityStatus: "COMPLETED", canAssess: false, deviation: true }]));
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));

    expect(screen.queryByText("Assess Impact")).toBeNull();
    fireEvent.click(await screen.findByText("Handle as a Deviation"));
    expect(await screen.findByText(/This is a deviation from the SOP/)).toBeTruthy();
    expect(api.assess).not.toHaveBeenCalled();
  });

  it("does not offer 'Handle as a Deviation' for a line that can still be assessed", async () => {
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.10292");
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));

    expect(await screen.findByText("Assess Impact")).toBeTruthy();
    expect(screen.queryByText("Handle as a Deviation")).toBeNull();
  });

  it("tells what the effective matrix has and cannot go on until the result and the reason are given", async () => {
    await openDialog();

    expect(api.impactContext).toHaveBeenCalledWith("a1");
    expect(screen.getByText(/does not have this document/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("needs the positions to be trained when training is needed", async () => {
    await openDialog();

    fireEvent.click(screen.getByRole("radio", { name: /^Training is needed on the document/ }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByLabelText("Select QA Specialist"));
    await waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
  });

  /** DEC-TRAINING-2026-12-01-01: "Training is needed" is saved at once, with no signature; the list sent to Document Control carries the signature. */
  it("saves 'training is needed' at once, without a signature", async () => {
    api.assess.mockResolvedValue({});
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: /^Training is needed on the document/ }));
    fireEvent.click(await screen.findByLabelText("Select QA Specialist"));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.assess).toHaveBeenCalledTimes(1));
    expect(api.assess).toHaveBeenCalledWith("a1", expect.objectContaining({ outcome: "TRAINING_NEEDED", positionIds: ["p1"], signatureToken: undefined }));
    expect(screen.queryByText("Electronic Signature")).toBeNull();
  });

  it("goes to the signature, not to the server, for 'no training impact'", async () => {
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: /^No training impact/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));

    await screen.findByText("Electronic Signature");
    expect(api.assess).not.toHaveBeenCalled();
  });

  it("offers two answers only (SOP.0003 5.3.1): training is needed, or no training; there is no 'already covers' to choose", async () => {
    await openDialog();

    expect(screen.getByRole("radio", { name: /^Training is needed on the document/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /^No training impact/ })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /already covers the document/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^The matrix must be updated/ })).toBeNull();
  });

  it("has no reason field of its own: the basis for 'no training' is the reason of the signature", async () => {
    await openDialog();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: /^No training impact/ }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText("Basis for no training")).toBeNull();
    expect(screen.queryByText("Reason")).toBeNull();
    expect(screen.getByText(/Give the basis in the reason of your signature/)).toBeTruthy();
  });

  it("shows the Work Positions as a table that the server searches, sorts and pages, and keeps the choice across pages", async () => {
    const pageOf = (n: number, total: number) => ({ data: [{ id: `p${n}`, code: `C${n}`, name: `Position ${n}`, inMatrix: n === 2 }], pagination: { page: n, limit: 10, total, totalPages: 2 } });
    api.impactPositions.mockImplementation((_id: string, params: { page?: number }) => Promise.resolve(pageOf(params.page ?? 1, 6)));
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: /^Training is needed on the document/ }));

    expect(await screen.findByText("Position 1")).toBeTruthy();
    expect(api.impactPositions).toHaveBeenCalledWith("a1", expect.objectContaining({ page: 1, limit: 10, sortBy: "name" }));
    fireEvent.click(screen.getByLabelText("Select Position 1"));
    expect(screen.getByText("1 selected")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Position 2")).toBeTruthy();
    expect(api.impactPositions).toHaveBeenCalledWith("a1", expect.objectContaining({ page: 2 }));
    expect(screen.getByText("1 selected")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Select Position 2"));
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Search Work Positions" }), { target: { value: "qa" } });
    await waitFor(() => expect(api.impactPositions).toHaveBeenCalledWith("a1", expect.objectContaining({ search: "qa", page: 1 })));
    fireEvent.click(screen.getByRole("columnheader", { name: /Code/ }));
    await waitFor(() => expect(api.impactPositions).toHaveBeenCalledWith("a1", expect.objectContaining({ sortBy: "code" })));
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(screen.getByText("0 selected")).toBeTruthy();
  });

  it("selects every Work Position that matches, on all the pages, from the header box, and clears them with it", async () => {
    const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_v, i) => ({ id: `p${from + i}`, code: `C${from + i}`, name: `Position ${from + i}`, inMatrix: false }));
    // 120 positions: the page shown has 10; the ids of all of them are read 100 at a time
    api.impactPositions.mockImplementation((_id: string, params: { page?: number; limit?: number }) => {
      const limit = params.limit ?? 10, page = params.page ?? 1;
      return Promise.resolve({ data: rows((page - 1) * limit + 1, Math.min(page * limit, 120)), pagination: { page, limit, total: 120, totalPages: Math.ceil(120 / limit) } });
    });
    await openDialog();
    fireEvent.click(screen.getByRole("radio", { name: /^Training is needed on the document/ }));
    expect(await screen.findByText("Position 1")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Select all the Work Positions"));
    expect(await screen.findByText("120 selected")).toBeTruthy();
    expect(api.impactPositions).toHaveBeenCalledWith("a1", expect.objectContaining({ page: 2, limit: 100 }));
    fireEvent.click(screen.getByLabelText("Select all the Work Positions"));
    expect(await screen.findByText("0 selected")).toBeTruthy();
  });
  it("offers the detail of a line the person may open, and nothing at all for a line of another department", async () => {
    api.documentImpactAssessments.mockResolvedValue(page([row, { ...row, id: "b2", documentNumber: "SOP.20001", canOpen: false, canAssess: false }]));
    render(<MemoryRouter><DocumentImpactAssessmentView /></MemoryRouter>);
    await screen.findByText("SOP.20001");

    // only the line of the own department has the menu; the other department is looked at in the list and nowhere else
    expect(screen.getAllByRole("button", { name: "More actions" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByText("View Details")).toBeTruthy();
  });

});
