import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";

const get = vi.fn();
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/api/trainingActivities", async () => {
  const actual = await vi.importActual<typeof import("@/api/trainingActivities")>("@/api/trainingActivities");
  return { ...actual, trainingExamApi: { ...actual.trainingExamApi, get: (...a: unknown[]) => get(...a) } };
});

import { TrainingExamBlock } from "@/features/training-activities/activities/components/TrainingExamBlock";

const exam = {
  canSeeKey: true, minutes: 20,
  questions: [{ id: "q1", qNo: 1, kind: "SINGLE", prompt: "Which area needs Grade A?", points: 2, options: [{ id: "A", text: "Filling zone" }, { id: "B", text: "Corridor" }], correct: ["A"] }],
};

describe("Test in the system block", () => {
  beforeEach(() => get.mockResolvedValue(exam));

  it("keeps the current activity's questions when the first request finishes last", async () => {
    let finish!: (data: typeof exam) => void;
    get.mockImplementationOnce(() => new Promise<typeof exam>(resolve => { finish = resolve; }))
      .mockResolvedValue({ ...exam, questions: [{ ...exam.questions[0], prompt: "Current question" }] });
    const { rerender } = render(<TrainingExamBlock activityId="a" />);
    rerender(<TrainingExamBlock activityId="b" />);
    expect(await screen.findByText(/Current question/)).toBeTruthy();
    await act(async () => { finish(exam); });
    expect(screen.getByText(/Current question/)).toBeTruthy();
    expect(screen.queryByText(/Which area needs/)).toBeNull();
  });

  it("marks the right answer for a person who may see the key", async () => {
    render(<TrainingExamBlock activityId="a1" />);
    expect(await screen.findByText("Right")).toBeTruthy();
  });

  it("never shows the right answer in the Session Workspace, even to a person who may see the key", async () => {
    render(<TrainingExamBlock activityId="a1" hideKey />);
    expect(await screen.findByText(/Which area needs Grade A[?]/)).toBeTruthy();
    expect(screen.queryByText("Right")).toBeNull();
    // the Workspace shows the question, its kind and points, and not even the choices
    expect(screen.queryByText("Filling zone")).toBeNull();
    expect(screen.getByText(/One right answer · 2 pt/)).toBeTruthy();
  });

  it("keeps the long explanation out of the page, behind the help button", async () => {
    render(<TrainingExamBlock activityId="a1" hideKey />);
    await screen.findByText(/Which area needs Grade A[?]/);
    expect(screen.queryByText(/graded automatically/)).toBeNull();
    expect(screen.getByRole("button", { name: "About Test in the system" })).toBeTruthy();
  });
});

describe("Test in the system block: summary", () => {
  it("tells the screen how many questions it holds, and nothing when it has none", async () => {
    const onSummary = vi.fn();
    get.mockResolvedValue(exam);
    const { unmount } = render(<TrainingExamBlock activityId="a1" hideKey onSummary={onSummary} />);
    await screen.findByText(/Which area needs Grade A[?]/);
    expect(onSummary).toHaveBeenLastCalledWith(1);
    unmount();
    const none = vi.fn();
    get.mockResolvedValue({ ...exam, questions: [] });
    render(<TrainingExamBlock activityId="a1" hideKey onSummary={none} />);
    await vi.waitFor(() => expect(none).toHaveBeenLastCalledWith(undefined));
  });
});
