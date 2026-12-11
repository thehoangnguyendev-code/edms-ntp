import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ assessment: vi.fn() }));
const files = vi.hoisted(() => ({ list: vi.fn(), uploadEvidence: vi.fn() }));
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingActivitiesApi: api, trainingFilesApi: files }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/features/training-activities/shared/TrainingScannedTestsModal", () => ({ TrainingScannedTestsModal: () => <div>SCANNED TESTS</div> }));

import { WorkspaceResultsTable } from "@/features/training-activities/activities/components/workspace/WorkspaceResultsTable";
import type { TrainingParticipant } from "@/api/trainingActivities";

const person = (n: number, over: Partial<TrainingParticipant> = {}): TrainingParticipant => ({
  id: `p${n}`, sessionId: "s1", personUserId: `u${n}`, fullName: `Trainee ${n}`, employeeCode: `E-${n}`, department: "QA", state: "ATTENDED", result: "PENDING", ...over,
});
const props = (people: TrainingParticipant[], over: Record<string, unknown> = {}) => ({
  activityId: "a1", people, passPercent: 80, locked: false, canRecord: true, canRelease: false, onRelease: vi.fn(), assessmentMethod: "TEST", onActivity: vi.fn(), ...over,
});
const score = (n: number) => screen.getByLabelText(`Score of Trainee ${n}`) as HTMLInputElement;
const maxField = () => screen.getByLabelText("Maximum score of the test") as HTMLInputElement;

beforeEach(() => {
  api.assessment.mockReset();
  files.list.mockReset();
  files.list.mockResolvedValue({ evidence: [], canUploadEvidence: true });
});
afterEach(cleanup);

describe("Results typed in the row of each person", () => {
  it("shows the pass mark of Training Properties as the server sends it, and the result of a typed score with that mark", async () => {
    render(<WorkspaceResultsTable {...props([person(1), person(2)])} />);
    expect(await screen.findByText("80%")).toBeTruthy();
    fireEvent.change(maxField(), { target: { value: "10" } });
    fireEvent.change(score(1), { target: { value: "8" } });
    fireEvent.change(score(2), { target: { value: "7" } });
    expect(screen.getByText(/Qualified \(80%\)/)).toBeTruthy();
    expect(screen.getByText(/Not qualified \(70%\)/)).toBeTruthy();
  });

  it("takes no score when the server sent no pass mark: nothing is invented", async () => {
    render(<WorkspaceResultsTable {...props([person(1)], { passPercent: undefined })} />);
    await waitFor(() => expect(files.list).toHaveBeenCalled());
    expect(screen.queryByLabelText("Score of Trainee 1")).toBeNull();
  });

  it("starts with an empty maximum score and keeps the one already saved", async () => {
    const { unmount } = render(<WorkspaceResultsTable {...props([person(1)])} />);
    expect(maxField().value).toBe("");
    unmount();
    render(<WorkspaceResultsTable {...props([person(1), person(2, { result: "PASSED", lastScore: 9, lastMax: 20, lastPercent: 45 })])} />);
    expect(maxField().value).toBe("20");
  });

  it("refuses a score above the maximum and does not save", async () => {
    render(<WorkspaceResultsTable {...props([person(1)])} />);
    fireEvent.change(maxField(), { target: { value: "10" } });
    fireEvent.change(score(1), { target: { value: "11" } });
    expect((screen.getByRole("button", { name: /Save all/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(score(1), { key: "Enter" });
    expect(api.assessment).not.toHaveBeenCalled();
  });

  it("saves only the rows that were typed with Save all, and leaves the others open for later", async () => {
    api.assessment.mockResolvedValue({ id: "a1" });
    const onActivity = vi.fn();
    render(<WorkspaceResultsTable {...props([person(1), person(2), person(3)], { onActivity })} />);
    fireEvent.change(maxField(), { target: { value: "10" } });
    fireEvent.change(score(1), { target: { value: "9" } });
    fireEvent.change(score(3), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Save all \(2\)/ }));
    await waitFor(() => expect(api.assessment).toHaveBeenCalledTimes(2));
    expect(api.assessment).toHaveBeenNthCalledWith(1, "p1", 9, 10);
    expect(api.assessment).toHaveBeenNthCalledWith(2, "p3", 5, 10);
    expect(api.assessment).not.toHaveBeenCalledWith("p2", expect.anything(), expect.anything());
    await waitFor(() => expect(onActivity).toHaveBeenCalledTimes(2));
    // the second person is still there to be typed
    expect(score(2).value).toBe("");
  });

  it("stops at the first refusal and keeps the rows that were not saved", async () => {
    api.assessment.mockRejectedValueOnce({ response: { data: { message: "TRAINING_ALREADY_FINISHED" } } });
    render(<WorkspaceResultsTable {...props([person(1), person(2)])} />);
    fireEvent.change(maxField(), { target: { value: "10" } });
    fireEvent.change(score(1), { target: { value: "9" } });
    fireEvent.change(score(2), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /Save all/ }));
    await waitFor(() => expect(api.assessment).toHaveBeenCalledTimes(1));
    expect(score(1).value).toBe("9");
    expect(score(2).value).toBe("8");
  });

  it("fills the maximum score from the assessment of the library, and the trainer can still change it", async () => {
    render(<WorkspaceResultsTable {...props([person(1)], { defaultMax: 12 })} />);
    expect(maxField().value).toBe("12");
    fireEvent.change(maxField(), { target: { value: "10" } });
    expect(maxField().value).toBe("10");
  });

  it("a checklist whose lines are not in the library: no maximum, the trainer picks Qualified or Not qualified, and 1 of 1 or 0 of 1 is saved", async () => {
    api.assessment.mockResolvedValue({ id: "a1" });
    render(<WorkspaceResultsTable {...props([person(1), person(2)], { assessmentMethod: "CHECKLIST", passPercent: undefined })} />);
    expect(await screen.findByLabelText("Checklist result of Trainee 1")).toBeTruthy();
    expect(screen.queryByLabelText("Maximum score of the test")).toBeNull();
    expect(screen.queryByLabelText("Score of Trainee 1")).toBeNull();
    fireEvent.change(screen.getByLabelText("Checklist result of Trainee 1"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Checklist result of Trainee 2"), { target: { value: "0" } });
    expect(screen.getByText(/Qualified · not saved/)).toBeTruthy();
    expect(screen.getByText(/Not qualified · not saved/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Save all \(2\)/ }));
    await waitFor(() => expect(api.assessment).toHaveBeenCalledTimes(2));
    expect(api.assessment).toHaveBeenNthCalledWith(1, "p1", 1, 1);
    expect(api.assessment).toHaveBeenNthCalledWith(2, "p2", 0, 1);
  });
  it("a checklist in parts: the part is chosen first, the score is out of its lines and passes with the pass mark", async () => {
    api.assessment.mockResolvedValue({ id: "a1" });
    const checklist = { itemCount: 20, parts: [{ title: "PHẦN A", lines: 10 }, { title: "PHẦN B", lines: 10 }] };
    render(<WorkspaceResultsTable {...props([person(1)], { assessmentMethod: "CHECKLIST", passPercent: 70, checklist })} />);
    const input = await screen.findByLabelText("Score of Trainee 1");
    fireEvent.change(input, { target: { value: "7" } });
    expect(screen.getByText("Choose the part first.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Part of Trainee 1"), { target: { value: "PHẦN B" } });
    expect(screen.getByText(/Qualified \(70%\) · not saved/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Save all \(1\)/ }));
    await waitFor(() => expect(api.assessment).toHaveBeenCalledWith("p1", 7, 10, undefined, "PHẦN B"));
  });

  it("groups the people by what is left to do: To score, Recorded, Absent", async () => {
    render(<WorkspaceResultsTable {...props([person(1), person(2, { result: "PASSED", lastScore: 9, lastMax: 10, lastPercent: 90 }), person(3, { state: "ABSENT" })])} />);
    await waitFor(() => expect(files.list).toHaveBeenCalled());
    expect(screen.getByRole("region", { name: "To score" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recorded" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Absent" })).toBeTruthy();
  });

  it("on a phone a tap on a person opens a sheet; Save and next saves that person and opens the next one to score", async () => {
    api.assessment.mockResolvedValue({ id: "a1" });
    render(<WorkspaceResultsTable {...props([person(1), person(2)])} />);
    fireEvent.change(maxField(), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Open Trainee 1" }));
    const field = await screen.findByLabelText("Score");
    fireEvent.change(field, { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and next" }));
    await waitFor(() => expect(api.assessment).toHaveBeenCalledWith("p1", 9, 10));
    // the sheet now shows the second person
    await waitFor(() => expect(screen.getAllByText("Trainee 2").length).toBeGreaterThan(2));
  });

  it("takes no entry after the training is finished", async () => {
    render(<WorkspaceResultsTable {...props([person(1, { result: "PASSED", lastScore: 9, lastMax: 10, lastPercent: 90 })], { locked: true })} />);
    await waitFor(() => expect(files.list).toHaveBeenCalled());
    expect(screen.queryByLabelText("Score of Trainee 1")).toBeNull();
    expect(screen.queryByRole("button", { name: /Save all/ })).toBeNull();
    expect(screen.getByText("9 / 10")).toBeTruthy();
  });

  it("does not offer a score for a person who was absent, and a person who passed keeps the score as text", async () => {
    render(<WorkspaceResultsTable {...props([person(1, { state: "ABSENT", absenceReason: "On leave" }), person(2, { result: "PASSED", lastScore: 8, lastMax: 10, lastPercent: 80 })])} />);
    await waitFor(() => expect(files.list).toHaveBeenCalled());
    expect(screen.queryByLabelText("Score of Trainee 1")).toBeNull();
    expect(screen.queryByLabelText("Score of Trainee 2")).toBeNull();
    expect(screen.getByText("Absent: On leave")).toBeTruthy();
  });
});
