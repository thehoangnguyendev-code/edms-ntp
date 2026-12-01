import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ requiredPeople: vi.fn(), addRequiredPeople: vi.fn(), removeRequiredPerson: vi.fn(), submitRequiredPeople: vi.fn() }));
vi.mock("@/services/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingFollowUpApi: api }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("../../shared/ProposedParticipantsPicker", () => ({ ProposedParticipantsPicker: ({ onChange }: { onChange: (ids: string[], people: unknown[]) => void }) => <button type="button" onClick={() => onChange(["p9"], [])}>Choose Dana</button> }));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({
  ESignatureModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: (d: { signatureToken: string }) => void }) => (isOpen ? <button type="button" onClick={() => onConfirm({ signatureToken: "tok" })}>Sign now</button> : null),
}));

import { RequiredPeopleDialog } from "../RequiredPeopleDialog";

const line = { id: "l1", documentId: "d1", documentNumber: "SOP.10500", documentName: "Cleaning", revisionNumber: "0.0.1", departmentName: "Production", createdAt: "2026-11-28T00:00:00Z", impactStatus: "DONE", canAssess: true } as never;
const people = [
  { personId: "p1", fullName: "Anne Tran", email: "anne.tran@example.local", workPositions: JSON.stringify([{ name: "Analyst", named: false }, { name: "Operator", named: true }]), employeeCode: "E-001", department: "Production", position: "Specialist", accountStatus: "Active", source: "POSITION", reason: null },
  { personId: "p2", fullName: "Binh Le", email: null, employeeCode: "E-002", department: "Production", position: "Operator", accountStatus: "Suspended", source: "ADDED", reason: "New in the area" },
];
const full = (over: object = {}) => ({ distributionId: "l1", needsTraining: true, pending: true, people, submission: null, canEdit: true, canSubmit: true, ...over });

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); toast.showToast.mockReset(); api.requiredPeople.mockResolvedValue(full()); });
afterEach(cleanup);

describe("RequiredPeopleDialog", () => {
  it("shows the people of the department who must be trained, why each is on the list, and who is away", async () => {
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);

    expect(await screen.findByText("Anne Tran")).toBeTruthy();
    expect(screen.getByText("By position")).toBeTruthy();
    expect(screen.getByText("New in the area")).toBeTruthy();
    expect(screen.getByText("Away")).toBeTruthy();
  });

  it("shows the e-mail of each person (a dash when there is none), and Add People on the right with a plus icon", async () => {
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);

    expect(await screen.findByText("anne.tran@example.local")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Email" })).toBeTruthy();
    const add = screen.getByRole("button", { name: "Add People" });
    expect(add.querySelector("svg")).toBeTruthy();
    expect(add.parentElement?.className).toContain("justify-end");
  });

  /** Which Work Position puts a person on the list: the positions the person holds, the ones the assessment named first; the job title is a separate column. */
  it("shows the Work Positions the assessment named for each person, counts the others, and keeps the job title as its own column", async () => {
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByText("Anne Tran");

    expect(screen.getByRole("columnheader", { name: "Work Position" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Job Title" })).toBeTruthy();
    // the named position is shown by name; the other one Anne holds is only counted, its name on hover
    const row = screen.getByText("Anne Tran").closest("tr") as HTMLElement;
    expect(within(row).getByText("Operator")).toBeTruthy();
    expect(within(row).queryByText("Analyst")).toBeNull();
    // pressing the count opens a drawer with every position of the person (the other one by name)
    fireEvent.click(within(row).getByRole("button", { name: /Show the 2 Work Positions of Anne Tran/ }));
    expect(await screen.findByText("Analyst")).toBeTruthy();
    expect(screen.getByText("Other Work Positions of the person")).toBeTruthy();
    // a person who holds none shows a dash
    expect((screen.getByText("Binh Le").closest("tr") as HTMLElement).textContent).toContain("—");
  });

  it("does not offer to send a list that cannot be sent, nor to change one that cannot be changed", async () => {
    api.requiredPeople.mockResolvedValue(full({ canEdit: false, canSubmit: false }));
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByText("Anne Tran");

    expect((screen.getByRole("button", { name: "Send to Document Control" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Add People" })).toBeNull();
    expect(screen.queryByLabelText("Take off Anne Tran")).toBeNull();
  });

  it("sends the list with a signature and closes", async () => {
    api.submitRequiredPeople.mockResolvedValue(full({ pending: false }));
    const onClose = vi.fn();
    render(<RequiredPeopleDialog line={line} onClose={onClose} onChanged={vi.fn()} />);
    await screen.findByText("Anne Tran");

    fireEvent.click(screen.getByRole("button", { name: "Send to Document Control" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign now" }));

    await waitFor(() => expect(api.submitRequiredPeople).toHaveBeenCalledWith("l1", "tok"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("takes a person off with a confirmation only, no reason is asked for", async () => {
    api.removeRequiredPerson.mockResolvedValue(full({ people: [people[1]] }));
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByText("Anne Tran");

    fireEvent.click(screen.getByLabelText("Take off Anne Tran"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect((within(dialog).getByRole("button", { name: "Take off" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Take off" }));

    await waitFor(() => expect(api.removeRequiredPerson).toHaveBeenCalledWith("l1", "p1"));
  });

  it("adds people chosen on the picker only with a reason", async () => {
    api.addRequiredPeople.mockResolvedValue(full());
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByText("Anne Tran");

    fireEvent.click(screen.getByRole("button", { name: "Add People" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose Dana" }));
    expect((within(dialog).getByRole("button", { name: /^Add/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Moved to the area" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(api.addRequiredPeople).toHaveBeenCalledWith("l1", ["p9"], "Moved to the area"));
  });

  it("tells when the list was sent and changed afterwards", async () => {
    api.requiredPeople.mockResolvedValue(full({ submission: { submittedAt: "2026-11-28T08:00:00Z", submittedByName: "Bob Head", peopleCount: 2 } }));
    render(<RequiredPeopleDialog line={line} onClose={vi.fn()} onChanged={vi.fn()} />);

    expect(await screen.findByText(/It was changed afterwards: send it again/)).toBeTruthy();
  });
});
