import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ numberInfo: vi.fn() }));
vi.mock("@/services/api/trainingActivities", () => ({ trainingLegacyApi: api }));
vi.mock("@/services/api/dictionary", () => ({ dictionaryApi: { getDepartments: () => Promise.resolve([{ id: "qc", name: "Quality Control", isActive: true }]) } }));
vi.mock("@/components/ui/select/Select", () => ({
  Select: ({ value, onChange, options, placeholder }: any) => (
    <select aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}));
vi.mock("@/features/training-activities/shared/ProposedParticipantsField", () => ({
  ProposedParticipantsField: ({ labels, onPendingChange }: any) => <div data-testid="people"><h5>{labels?.title}</h5><button onClick={() => onPendingChange([{ personId: "u1", fullName: "An" }])}>Add</button></div>,
}));
vi.mock("@/features/training-activities/shared/TrainingFileDropzone", () => ({
  TrainingFileDropzone: ({ label, onChange }: any) => <button onClick={() => onChange(new File(["%PDF"], "scan.pdf"))}>{label}</button>,
}));

import { LegacyTrainingEvidence, emptyLegacyTrainingEvidence, type LegacyTrainingEvidenceValue } from "../legacy-import-tabs/LegacyTrainingEvidence";


function Harness({ number, onState, lost }: { number: string; onState?: (s: any) => void; lost?: boolean }) {
  const [value, setValue] = React.useState<LegacyTrainingEvidenceValue>({ ...emptyLegacyTrainingEvidence(), notEvidenced: Boolean(lost) });
  return (
    <>
      <LegacyTrainingEvidence revisionLabel="1.0.0" trainingNumber={number} value={value} onChange={setValue} onNumberState={onState ?? (() => {})} showValidation />
      <output data-testid="value">{JSON.stringify({ lost: value.notEvidenced, scan: value.scan?.name ?? null, people: value.trainees.length, topic: value.topic, trainer: value.trainer, method: value.method })}</output>
    </>
  );
}

const waitInfo = () => act(async () => { await new Promise((r) => setTimeout(r, 500)); });

beforeEach(() => {
  vi.clearAllMocks();
  api.numberInfo.mockResolvedValue({ number: "N", exists: false });
});

describe("Legacy Import: the paper training record of a revision", () => {
  it("asks for the topic, the trainer, the mode, the scan and the persons trained when the number is new, and not for a verifier", async () => {
    render(<Harness number="TRN/QA/26-500" />);
    await waitInfo();
    expect(screen.getByText(/Scan of the paper training record/)).toBeTruthy();
    expect(screen.getByTestId("people")).toBeTruthy();
    expect(screen.getByText(/cannot be deleted or replaced/)).toBeTruthy();
    expect(screen.queryByText(/Who verifies/)).toBeNull();
    fireEvent.click(screen.getByText(/Scan of the paper training record/));
    fireEvent.click(screen.getByText("Add"));
    fireEvent.change(screen.getByLabelText(/Training Topic/), { target: { value: "Gowning" } });
    fireEvent.change(screen.getByLabelText(/Trainer/), { target: { value: "Nguyen Van A" } });
    fireEvent.change(screen.getByLabelText("Select mode..."), { target: { value: "CLASSROOM" } });
    expect(JSON.parse(screen.getByTestId("value").textContent as string)).toEqual({
      lost: false, scan: "scan.pdf", people: 1, topic: "Gowning", trainer: "Nguyen Van A", method: "CLASSROOM",
    });
  });

  it("does not offer the persons trained, the topic, the trainer and the mode until the Training Number is typed", async () => {
    render(<Harness number="" />);
    await waitInfo();
    expect(screen.queryByTestId("people")).toBeNull();
    expect(screen.queryByLabelText(/Training Topic/)).toBeNull();
    expect(screen.getByText(/only when the Training Number of the paper record is entered/)).toBeTruthy();
  });

  it("when the paper is lost (the choice of the revision): asks for the reason and shows no scan, persons or topic", async () => {
    render(<Harness number="TRN/QA/26-500" lost />);
    await waitInfo();
    expect(screen.getByText("Say why there is no evidence.")).toBeTruthy();
    expect(screen.queryByTestId("people")).toBeNull();
    expect(screen.queryByLabelText(/Training Topic/)).toBeNull();
  });

  it("keeps the people who left the company: a person without an account has a name, an employee ID and a department", async () => {
    render(<Harness number="TRN/QA/26-501" />);
    await waitInfo();
    fireEvent.click(screen.getByText("Add a person without an account"));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Pham Van Cu" } });
    fireEvent.change(screen.getByLabelText("Employee ID"), { target: { value: "NTP.0099" } });
    await waitFor(() => expect(screen.getByText("Quality Control")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Department"), { target: { value: "qc" } });
    expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Pham Van Cu");
    fireEvent.click(screen.getByLabelText("Remove 1"));
    expect(screen.queryByLabelText("Full name")).toBeNull();
  });

  it("joins the evidence that is already on file for a number shared with other documents", async () => {
    const onState = vi.fn();
    api.numberInfo.mockResolvedValue({ number: "N", exists: true, legacy: true, evidenceStatus: "VERIFIED", traineeCount: 2, documents: [{ documentNumber: "SOP.0010", documentName: "x", revisionNumber: "1.0.0" }] });
    render(<Harness number="TRN/QA/26-982" onState={onState} />);
    await waitInfo();
    expect(screen.getByText(/already filed with SOP\.0010 Rev 1\.0\.0 \(filed, 2 trained\)/)).toBeTruthy();
    expect(screen.queryByText(/Scan of the paper training record/)).toBeNull();
    await waitFor(() => expect(onState).toHaveBeenLastCalledWith({ joins: true, problem: "" }));
  });

  it("refuses a number that Training Management issued", async () => {
    const onState = vi.fn();
    api.numberInfo.mockResolvedValue({ number: "N", exists: true, legacy: false });
    render(<Harness number="TRN/QA/26-001" onState={onState} />);
    await waitInfo();
    expect(screen.getByText(/was issued by Training Management/)).toBeTruthy();
    expect(screen.queryByText(/Scan of the paper training record/)).toBeNull();
    await waitFor(() => expect(onState.mock.calls.at(-1)?.[0].problem).toMatch(/issued by Training Management/));
  });
});
