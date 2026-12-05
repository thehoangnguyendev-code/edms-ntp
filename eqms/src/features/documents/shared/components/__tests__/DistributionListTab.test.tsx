import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ forDocument: vi.fn(), forRevision: vi.fn(), saveForDocument: vi.fn(), saveForRevision: vi.fn() }));
vi.mock("@/features/documents/api/distribution", () => ({ distributionApi: api }));
vi.mock("@/api/dictionary", () => ({
  dictionaryApi: {
    getDepartments: () => Promise.resolve([
      { id: "qa", name: "Quality Assurance", isActive: true, departmentHeadName: "Ann Head" },
      { id: "prod", name: "Production", isActive: true, departmentHeadName: "Bob Head" },
      { id: "ctl", name: "Document Control", isActive: true, departmentHeadName: null },
    ]),
  },
}));
const training = vi.hoisted(() => ({ requiredPeople: vi.fn() }));
vi.mock("@/api/trainingActivities", async (original) => ({ ...(await original<object>()), trainingFollowUpApi: training }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));

import { DistributionListTab } from "@/features/documents/shared/components/DistributionListTab";

const line = (over: object) => ({ id: "l1", departmentId: "qa", departmentName: "Quality Assurance", headName: "Ann Head", headActive: true, locked: true, ...over });
const list = (over: object = {}) => ({
  documentId: "d1", revisionId: "r1", departmentId: "qa", mode: "FREE", editable: true, canAdd: true,
  lines: [
    line({ stage: "DONE", impactStatus: "DONE", outcome: "NO_TRAINING_IMPACT", needsTraining: false }),
    line({ id: "l2", departmentId: "prod", departmentName: "Production", headName: "Bob Head", locked: false, stage: "LIST_PENDING", impactStatus: "DONE", outcome: "MATRIX_UPDATE_NEEDED", needsTraining: true, requiredCount: 4, listPending: true }),
    line({ id: "l3", departmentId: "ctl", departmentName: "Document Control", headName: null, headActive: false, locked: false, stage: "ASSESSMENT_PENDING", impactStatus: "PENDING" }),
  ],
  ...over,
});

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); training.requiredPeople.mockReset(); toast.showToast.mockReset(); api.forRevision.mockResolvedValue(list()); api.saveForRevision.mockResolvedValue(list()); });
afterEach(cleanup);

describe("DistributionListTab", () => {
  it("shows where each department stands: assessment, whether training is needed, the people, the list sent", async () => {
    render(<DistributionListTab revisionId="r1" />);

    expect(await screen.findByText("Production")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.getByText("Pending List of People")).toBeTruthy();
    expect(screen.getByText("Pending Impact Assessment")).toBeTruthy();
    expect(screen.getByText("Training needed")).toBeTruthy();
    expect(screen.getByText("No training needed")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByText("Not sent")).toBeTruthy();
    expect(screen.getAllByText("Owns the document").length).toBeGreaterThan(0);
  });

  it("lets Document Control open the count to see the names of the people to be trained, read only", async () => {
    training.requiredPeople.mockResolvedValue({
      distributionId: "l2", documentNumber: "SOP.10600", departmentName: "Production", needsTraining: true, pending: false, canEdit: false, canSubmit: false,
      people: [{ personId: "p1", fullName: "Anne Trainee", employeeCode: "E-001", department: "Production", position: "Operator", source: "POSITION", accountStatus: "Active" }],
      submission: { submittedAt: "2026-12-01T06:00:00Z", submittedByName: "Bob Head", peopleCount: 1 },
    });
    render(<DistributionListTab revisionId="r1" />);
    fireEvent.click(await screen.findByRole("button", { name: "4" }));

    expect(await screen.findByText("Anne Trainee")).toBeTruthy();
    expect(training.requiredPeople).toHaveBeenCalledWith("l2");
    expect(screen.getByText("People to be trained on SOP.10600")).toBeTruthy();
    // nothing can be changed or sent from here
    expect(screen.queryByRole("button", { name: "Add People" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send the list to DCO" })).toBeNull();
    expect(screen.queryByLabelText("Take off Anne Trainee")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1) as HTMLElement);
    await waitFor(() => expect(screen.queryByText("Anne Trainee")).toBeNull());
  });

  it("warns about a department that has no active Department Head", async () => {
    render(<DistributionListTab revisionId="r1" />);

    expect(await screen.findByText(/Document Control: has no active Department Head/)).toBeTruthy();
  });

  it("offers Edit Distribution List only when the server says departments can be added or taken off", async () => {
    api.forRevision.mockResolvedValue(list({ mode: "NONE", canAdd: false, editable: false }));
    render(<DistributionListTab revisionId="r1" />);
    await screen.findByText("Production");

    expect(screen.queryByRole("button", { name: "Edit Distribution List" })).toBeNull();
  });

  it("after the approval a department is only added, with a reason, and the ones already on the list cannot be unticked", async () => {
    api.forRevision.mockResolvedValue(list({ mode: "ADD_ONLY", editable: false, canAdd: true }));
    api.saveForRevision.mockResolvedValue(list({ mode: "ADD_ONLY" }));
    render(<DistributionListTab revisionId="r1" />);
    await screen.findByText("Production");

    fireEvent.click(screen.getByRole("button", { name: "Edit Distribution List" }));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    // every department of the list is fixed; the one that is not on it can be ticked
    expect((within(dialog).getByLabelText("Select Production") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByLabelText("Select Document Control"));
    expect((within(dialog).getByLabelText("Select Document Control") as HTMLInputElement).disabled).toBe(true);
  });

  it("saves the list of a revision with the departments ticked and, after the approval, the reason", async () => {
    api.forRevision.mockResolvedValue(list({ mode: "FREE", lines: [line({})] }));
    api.saveForRevision.mockResolvedValue(list({ mode: "FREE" }));
    render(<DistributionListTab revisionId="r1" />);
    await screen.findByText("Quality Assurance");

    fireEvent.click(screen.getByRole("button", { name: "Edit Distribution List" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Select Production"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.saveForRevision).toHaveBeenCalledTimes(1));
    const [revisionId, ids, reason] = api.saveForRevision.mock.calls[0];
    expect(revisionId).toBe("r1");
    expect([...ids].sort()).toEqual(["prod", "qa"]);
    expect(reason).toBeUndefined();
  });

  it("lets a form tick the departments, keeps the department of the document ticked, and reports the names", async () => {
    const onChange = vi.fn();
    render(<DistributionListTab selectedIds={[]} onSelectedChange={onChange} ownerDepartmentId="qa" />);
    await screen.findByText("Production");

    const owner = screen.getByLabelText("Select Quality Assurance") as HTMLInputElement;
    expect(owner.checked).toBe(true);
    expect(owner.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Select Production"));

    expect(onChange).toHaveBeenCalledWith(["prod"], ["Production"]);
    // a document that is not saved yet reads nothing from the server
    expect(api.forDocument).not.toHaveBeenCalled();
    expect(api.forRevision).not.toHaveBeenCalled();
  });

  it("while the document is being created nothing is ticked beforehand, the department of the document included, and the person is told to tick one", async () => {
    const onChange = vi.fn();
    render(<DistributionListTab selectedIds={[]} onSelectedChange={onChange} ownerDepartmentId="qa" ownerFixed={false} />);
    await screen.findByText("Production");

    const owner = screen.getByLabelText("Select Quality Assurance") as HTMLInputElement;
    expect(owner.checked).toBe(false);
    expect(owner.disabled).toBe(false);
    expect(screen.getByText("0 selected")).toBeTruthy();
    expect(screen.getByText(/Tick at least one department to go on/)).toBeTruthy();
    // the owner is ticked by the person like any other department
    fireEvent.click(owner);
    expect(onChange).toHaveBeenCalledWith(["qa"], ["Quality Assurance"]);
  });

  it("once a department is ticked the reminder goes away", async () => {
    render(<DistributionListTab selectedIds={["prod"]} onSelectedChange={vi.fn()} ownerDepartmentId="qa" ownerFixed={false} />);
    await screen.findByText("Production");

    expect(screen.queryByText(/Tick at least one department to go on/)).toBeNull();
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("warns, while the departments are ticked, about a ticked department that has no head", async () => {
    render(<DistributionListTab selectedIds={["ctl"]} onSelectedChange={vi.fn()} ownerDepartmentId="qa" />);

    expect(await screen.findByText(/Document Control: has no active Department Head/)).toBeTruthy();
  });

  it("is not offered for a template", () => {
    render(<DistributionListTab documentId="d1" isTemplate />);

    expect(screen.getByText(/template is not distributed and needs no training/)).toBeTruthy();
    expect(api.forDocument).not.toHaveBeenCalled();
  });

  it("says what the server refused, in its own words", async () => {
    api.forRevision.mockResolvedValue(list({ mode: "FREE" }));
    api.saveForRevision.mockRejectedValue({ response: { data: { error: { message: "The department Production has already assessed the impact of this document and cannot be taken off the Distribution List." } } } });
    render(<DistributionListTab revisionId="r1" />);
    await screen.findByText("Production");

    fireEvent.click(screen.getByRole("button", { name: "Edit Distribution List" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(toast.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error", message: expect.stringContaining("already assessed") })));
  });

  it("offers no Edit Distribution List button to a person the server does not allow (only Document Control is), and none on a read-only screen", async () => {
    api.forRevision.mockResolvedValue(list({ mode: "NONE", editable: false, canAdd: false }));
    const { unmount } = render(<DistributionListTab revisionId="r1" />);
    await screen.findByText("Production");
    expect(screen.queryByRole("button", { name: "Edit Distribution List" })).toBeNull();
    unmount();

    // even when the server says the list can be changed, a screen that only shows it (the document detail) has no button
    api.forRevision.mockResolvedValue(list({ mode: "FREE", editable: true, canAdd: true }));
    render(<DistributionListTab revisionId="r1" readOnly />);
    await screen.findByText("Production");
    expect(screen.queryByRole("button", { name: "Edit Distribution List" })).toBeNull();
  });
});
