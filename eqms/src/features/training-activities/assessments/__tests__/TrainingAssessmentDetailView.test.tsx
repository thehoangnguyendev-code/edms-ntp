import { expectLatestRoute } from "@/__tests__/expectLatestRoute";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), create: vi.fn(), update: vi.fn(), submit: vi.fn(), returnToDraft: vi.fn(), approve: vi.fn(), upgradeRevision: vi.fn(), obsolete: vi.fn(), list: vi.fn(), approved: vi.fn(), preview: vi.fn(), revisions: vi.fn() }));
// The stepper of an assessment that is being created comes from the server (GET /training/workflows/new/ASSESSMENT); this is what it answers.
const NEW_ASSESSMENT_WORKFLOW = {
  steps: [
    { code: "DRAFT", label: "Draft", terminal: false },
    { code: "PENDING_APPROVAL", label: "Pending Approval", terminal: false },
    { code: "EFFECTIVE", label: "Effective", terminal: false },
    { code: "OBSOLETED", label: "Obsoleted", terminal: true },
  ],
  currentStepIndex: 0,
  skippedSteps: [],
  terminalProgressStep: "",
};
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingAssessmentsApi: api, trainingWorkflowApi: { newRecord: vi.fn(async () => NEW_ASSESSMENT_WORKFLOW) } }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/audit-trail/AuditTrailTab", () => ({ AuditTrailTab: () => <div>audit</div> }));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => true }));
vi.mock("@/components/document-viewer/DocumentPdfViewer", () => ({
  DocumentPdfViewer: ({ fileUrl }: { fileUrl: string }) => <span data-testid="pdf">{fileUrl}</span>,
}));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({
  ESignatureModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: (d: { signatureToken: string; reason: string }) => void }) => (isOpen ? <button onClick={() => onConfirm({ signatureToken: "tok", reason: "retired" })}>SIGN</button> : null),
}));

import { TrainingAssessmentDetailView, distributePoints, itemIssues, itemValid, reorderAnswers, type Draft } from "@/features/training-activities/assessments/TrainingAssessmentDetailView";

const NO_CAPS = { edit: false, obsolete: false, submit: false, returnToDraft: false, approve: false, upgradeRevision: false };
const detail = (over: Record<string, unknown> = {}, caps: Record<string, boolean> = {}) => ({
  id: "d1", code: "TAS-0001", versionNo: 1, revisionNumber: "0.0.1", name: "Kiểm tra SOP.0006", kind: "QUESTIONS", status: "DRAFT", version: 3, itemCount: 1, maxScore: 2,
  updatedAt: "2026-10-24T07:00:00Z", updatedByName: "Designer", approvedAt: null, approvedByName: null, createdByName: "Designer", usedByActivities: 0,
  items: [{ no: 1, kind: "SINGLE", prompt: "Câu 1", options: [{ id: "A", text: "Một" }, { id: "B", text: "Hai" }], correct: ["A"], points: 2, modelAnswer: null }],
  capabilities: { ...NO_CAPS, edit: true, obsolete: true, submit: true, ...caps }, approveBlocker: null, ...over,
});
const draftOf = (points: string): Draft => ({ id: "x", kind: "ESSAY", prompt: "q", options: [], correct: [], points, modelAnswer: "", optionLayout: "VERTICAL", answerLines: "" });

const renderPage = (path: string, isNew = false) =>
  render(
    <BreadcrumbProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/training-management/tests-library/:assessmentId/edit" element={<TrainingAssessmentDetailView mode="edit" />} />
          <Route path="/training-management/tests-library/:assessmentId" element={<TrainingAssessmentDetailView />} />
          <Route path="/training-management/assessments/new" element={<TrainingAssessmentDetailView isNew />} />
          <Route path="/training-management/assessments/:assessmentId/edit" element={<TrainingAssessmentDetailView mode="edit" />} />
          <Route path="/training-management/assessments/:assessmentId" element={<TrainingAssessmentDetailView isNew={isNew} />} />
        </Routes>
      </MemoryRouter>
    </BreadcrumbProvider>,
  );
const openItems = async () => fireEvent.click(await screen.findByRole("tab", { name: /Questions|Checklist Lines/ }));
const totalField = () => screen.getByLabelText("Total Score") as HTMLInputElement;

beforeEach(() => {
  // the page keeps its open tab for the browser tab (useViewState): each test starts without that memory
  window.sessionStorage.clear();
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.values(api).forEach((f) => f.mockReset());
  api.revisions.mockResolvedValue({ data: [{ id: "d1", revisionNumber: "0.0.1", name: "Kiểm tra SOP.0006", status: "DRAFT", createdAt: "2026-10-24T08:00:00Z", createdByName: "Nguyen The Hoang", current: true }], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  URL.createObjectURL = vi.fn((blob: Blob) => `blob:preview-${(blob as Blob & { tag?: string }).tag ?? "x"}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

it("keeps the current TrainingAssessmentDetailView when the previous request resolves last", async () => {
  await expectLatestRoute(
    <TrainingAssessmentDetailView />, "assessmentId", api.get,
    detail({ id: "a", version: 4 }), detail({ id: "b", name: "Current record" }),
  );
});

describe("distributePoints: the total score shared among the questions", () => {
  it("keeps the proportions and adds up to the total exactly", () => {
    expect(distributePoints([draftOf("1"), draftOf("1"), draftOf("2")], 8)).toEqual(["2", "2", "4"]);
    const shared = distributePoints([draftOf("1"), draftOf("1"), draftOf("1")], 10) as string[];
    expect(shared.reduce((a, b) => a + Math.round(Number(b) * 100), 0)).toBe(1000);
    expect(shared.every((x) => Number(x) >= 3.33)).toBe(true);
  });
  it("shares equally when no question has points, and refuses a total too small to give each one a hundredth", () => {
    expect(distributePoints([draftOf("0"), draftOf("")], 10)).toEqual(["5", "5"]);
    expect(distributePoints([draftOf("1"), draftOf("1"), draftOf("1")], 0.02)).toBeNull();
  });
});

describe("Training Assessment (APD.0009) in the library", () => {
  it("has the two types as the SOP names them, no Document and no Remarks", async () => {
    renderPage("/training-management/assessments/new", true);
    expect(await screen.findByText("Essay or multiple-choice test (APD.0009) (SOP default)")).toBeTruthy();
    expect(screen.queryByText(/Document \(for example/)).toBeNull();
    expect(screen.queryByText("Remarks")).toBeNull();
    // the steps come from their own request, which may answer after the page is on screen
    expect((await screen.findAllByText("Draft")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pending Approval").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Effective").length).toBeGreaterThan(0);
  });

  it("a new assessment cannot be created until it is complete, and the draft is created with the typed content", async () => {
    api.create.mockResolvedValue(detail());
    renderPage("/training-management/assessments/new", true);
    const create = (await screen.findAllByRole("button", { name: "Create Draft" }))[0] as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Kiểm tra đào tạo SOP.0006"), { target: { value: "Kiểm tra SOP.0006" } });
    await openItems();
    expect(create.disabled).toBe(true);
    fireEvent.change(document.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Câu 1" } });
    fireEvent.change(screen.getByLabelText("Answer A"), { target: { value: "Một" } });
    fireEvent.change(screen.getByLabelText("Answer B"), { target: { value: "Hai" } });
    expect(create.disabled).toBe(true); // no right answer yet
    fireEvent.click(screen.getAllByRole("checkbox")[0]); // the right answer is A
    await waitFor(() => expect(create.disabled).toBe(false));
    fireEvent.click(create);
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledWith({
      version: undefined, name: "Kiểm tra SOP.0006", kind: "QUESTIONS", essayNumbering: "CONTINUE",
      items: [{ kind: "SINGLE", prompt: "Câu 1", options: [{ text: "Một" }, { text: "Hai" }], correct: ["A"], points: 10, modelAnswer: undefined, optionLayout: "VERTICAL", answerLines: undefined }],
    });
  });

  it("editing the Total Score shares it among the questions in the tab Questions", async () => {
    api.get.mockResolvedValue(detail({ items: [
      { no: 1, kind: "ESSAY", prompt: "A", options: [], correct: [], points: 1, modelAnswer: null },
      { no: 2, kind: "ESSAY", prompt: "B", options: [], correct: [], points: 3, modelAnswer: null },
    ] }));
    renderPage("/training-management/assessments/d1");
    await waitFor(() => expect(totalField().value).toBe("4"));
    fireEvent.change(totalField(), { target: { value: "10" } });
    fireEvent.blur(totalField());
    await waitFor(() => expect(totalField().value).toBe("10"));
    await openItems();
    const fields = Array.from(document.querySelectorAll('input[type="number"]')).map((e) => (e as HTMLInputElement).value);
    expect(fields).toEqual(["2.5", "7.5"]);
    expect(await screen.findByText(/total 10 points/)).toBeTruthy();
  });

  it("a new test is out of 10: adding or taking out a question shares the 10 again, until the points are set by hand", async () => {
    renderPage("/training-management/assessments/new", true);
    expect(totalField().value).toBe("10");
    await openItems();
    const points = () => Array.from(document.querySelectorAll('input[type="number"]')).map((e) => (e as HTMLInputElement).value);
    expect(points()).toEqual(["10"]);
    fireEvent.click(await screen.findByRole("button", { name: "Add a Question" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add a Question" }));
    await waitFor(() => expect(points()).toEqual(["3.34", "3.33", "3.33"]));
    fireEvent.change(document.querySelectorAll('input[type="number"]')[0], { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a Question" }));
    await waitFor(() => expect(points()).toEqual(["5", "3.33", "3.33", "1"]));
  });

  it("a checklist has no score: no Total Score, no Points, a key per line", async () => {
    api.get.mockResolvedValue(detail({ kind: "CHECKLIST", maxScore: null, items: [{ no: 1, kind: "CHECK", prompt: "Khu vực sạch", options: [], correct: ["INCORRECT"], points: 1, modelAnswer: null }] }));
    renderPage("/training-management/assessments/d1");
    await screen.findByText("Checklist test (APD.0009)");
    expect(screen.queryByLabelText("Total Score")).toBeNull();
    await openItems();
    expect(await screen.findByText("Correct (Đúng)")).toBeTruthy();
    expect(screen.queryByText("Points")).toBeNull();
    expect(screen.queryByLabelText("Answer A")).toBeNull();
    expect(((screen.getByRole("radio", { name: "Incorrect (Không đúng)" })) as HTMLInputElement).checked).toBe(true);
  });

  it("a checklist is split into parts: each is titled, numbers its lines from 1 and is saved with them", async () => {
    api.get.mockResolvedValue(detail({ kind: "CHECKLIST", maxScore: null, items: [{ no: 1, kind: "CHECK", prompt: "Khu vực sạch", options: [], correct: ["CORRECT"], points: 1, modelAnswer: null }] }));
    api.update.mockResolvedValue(detail());
    renderPage("/training-management/assessments/d1/edit");
    await openItems();
    fireEvent.click(screen.getByRole("button", { name: "Add a Part" }));
    fireEvent.change(screen.getByLabelText("Title of part 1"), { target: { value: "PHẦN A" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a Part" }));
    fireEvent.change(screen.getByLabelText("Title of part 2"), { target: { value: "PHẦN A" } });
    expect(screen.getByRole("alert").textContent).toContain("Two parts have the same title");
    fireEvent.change(screen.getByLabelText("Title of part 2"), { target: { value: "PHẦN B" } });
    const second = screen.getByRole("region", { name: "Part 2" });
    expect(within(second).getByRole("region", { name: "Line 1" })).toBeTruthy();
    fireEvent.change(second.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Dòng B" } });
    fireEvent.click(within(second).getAllByRole("radio")[0]);
    const save = screen.getAllByRole("button", { name: /Save/ })[0];
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update.mock.calls[0][1].items.map((i: { section?: string; prompt: string }) => [i.section, i.prompt])).toEqual([["PHẦN A", "Khu vực sạch"], ["PHẦN B", "Dòng B"]]);
  });

  it("an essay has a model answer for the trainer and no answers to tick", async () => {
    api.get.mockResolvedValue(detail({ items: [{ no: 1, kind: "ESSAY", prompt: "Mô tả", options: [], correct: [], points: 5, modelAnswer: "Ý chính" }] }));
    renderPage("/training-management/assessments/d1");
    await openItems();
    expect(await screen.findByDisplayValue("Ý chính")).toBeTruthy();
    expect(screen.queryByLabelText("Answer A")).toBeNull();
  });

  it("the answers of a question are dragged by a grip, the questions too: no arrow buttons", async () => {
    api.get.mockResolvedValue(detail({ items: [
      { no: 1, kind: "SINGLE", prompt: "Q1", options: [{ id: "A", text: "Một" }, { id: "B", text: "Hai" }], correct: ["A"], points: 1, modelAnswer: null },
      { no: 2, kind: "ESSAY", prompt: "Q2", options: [], correct: [], points: 1, modelAnswer: null },
    ] }));
    renderPage("/training-management/assessments/d1/edit");
    await openItems();
    expect(await screen.findByLabelText("Drag Question 1")).toBeTruthy();
    expect(screen.getByLabelText("Drag Question 2")).toBeTruthy();
    expect(screen.getByLabelText("Drag answer A")).toBeTruthy();
    expect(screen.getByLabelText("Drag answer B")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Move .* (up|down)/ })).toBeNull();
    // the content of a question stays with it
    expect((screen.getByLabelText("Answer A") as HTMLInputElement).value).toBe("Một");
  });

  it("an effective version has no grip: it cannot be re-ordered", async () => {
    api.get.mockResolvedValue(detail({ status: "EFFECTIVE" }, { ...NO_CAPS, upgradeRevision: true }));
    renderPage("/training-management/assessments/d1");
    await openItems();
    await screen.findByLabelText("Answer A");
    expect(screen.queryByLabelText(/^Drag /)).toBeNull();
  });
});

describe("the lines of an essay question", () => {
  it("are an empty value (the default) or a whole number from 1 to 30", () => {
    for (const [lines, ok] of [["", true], ["1", true], ["30", true], ["0", false], ["31", false], ["2.5", false]] as const) {
      expect(itemValid({ ...draftOf("1"), answerLines: lines, prompt: "q" }), lines).toBe(ok);
    }
  });
});

describe("reorderAnswers: the ticks follow the answers", () => {
  const q = (correct: string[], kind: "SINGLE" | "MULTI" = "SINGLE"): Draft => ({
    id: "q", kind, prompt: "Q", correct, points: "1", modelAnswer: "", optionLayout: "VERTICAL", answerLines: "",
    options: [{ key: "k1", text: "Một" }, { key: "k2", text: "Hai" }, { key: "k3", text: "Ba" }],
  });
  const order = (d: Draft, keys: string[]) => keys.map((k) => d.options.find((o) => o.key === k) as Draft["options"][number]);

  it("the right answer keeps its text when it changes place", () => {
    const d = q(["A"]);
    const moved = reorderAnswers(d, order(d, ["k2", "k1", "k3"]));
    expect(moved.options.map((o) => o.text)).toEqual(["Hai", "Một", "Ba"]);
    expect(moved.correct).toEqual(["B"]); // "Một" is now the second
  });
  it("several right answers each follow their answer, and a drag to the end works", () => {
    const d = q(["A", "C"], "MULTI");
    const moved = reorderAnswers(d, order(d, ["k2", "k3", "k1"]));
    expect(moved.options.map((o) => o.text)).toEqual(["Hai", "Ba", "Một"]);
    expect(moved.correct.sort()).toEqual(["B", "C"]);
  });
  it("an order that does not change leaves the ticks as they are", () => {
    const d = q(["B"]);
    expect(reorderAnswers(d, order(d, ["k1", "k2", "k3"])).correct).toEqual(["B"]);
  });
});
describe("the flow of the assessment", () => {
  it("the flow: the designer saves and submits; the approver signs; the effective version is read only and has Upgrade Revision", async () => {
    api.get.mockResolvedValue(detail());
    api.submit.mockResolvedValue(detail({ status: "PENDING_APPROVAL", submittedByName: "Designer" }, { ...NO_CAPS, returnToDraft: true, approve: true }));
    api.approve.mockResolvedValue(detail({ status: "EFFECTIVE", approvedByName: "Approver", approvedAt: "2026-10-24T08:00:00Z" }, { ...NO_CAPS, upgradeRevision: true }));
    renderPage("/training-management/assessments/d1/edit");
    expect((await screen.findAllByRole("button", { name: "Save Draft" })).length).toBe(1);
    // every command is at the foot of the page only; the header has Back alone
    expect(screen.getAllByRole("button", { name: "Obsolete" }).length).toBe(1);
    expect(screen.queryByRole("button", { name: "Delete Draft" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Submit for Approval" }).length).toBe(1);
    expect(screen.getAllByRole("button", { name: "Preview" }).length).toBe(1);
    expect(screen.queryByRole("button", { name: "Complete Approval" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Submit for Approval" })[0]);
    await waitFor(() => expect(api.submit).toHaveBeenCalledWith("d1"));
    // pending: nothing to edit, the approver may approve or return it
    expect((await screen.findAllByRole("button", { name: "Complete Approval" }))[0]).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Return to Draft" })[0]).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save Draft" })).toBeNull();
    expect((screen.getByPlaceholderText("Kiểm tra đào tạo SOP.0006") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Complete Approval" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "SIGN" }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("d1", "tok"));
    expect((await screen.findAllByRole("button", { name: "Upgrade Revision" })).length).toBe(1);
    expect(screen.queryByRole("button", { name: "Complete Approval" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit for Approval" })).toBeNull();
  });

  it("Upgrade Revision opens the edit screen of the new draft", async () => {
    const draft = detail({ id: "d2", revisionNumber: "1.0.1" });
    api.get.mockImplementation(async (id: string) => (id === "d2" ? draft : detail({ status: "EFFECTIVE" }, { ...NO_CAPS, upgradeRevision: true })));
    api.upgradeRevision.mockResolvedValue(draft);
    renderPage("/training-management/tests-library/d1");
    fireEvent.click((await screen.findAllByRole("button", { name: "Upgrade Revision" }))[0]);
    await waitFor(() => expect(api.upgradeRevision).toHaveBeenCalledWith("d1"));
    expect((await screen.findAllByRole("button", { name: "Save Draft" })).length).toBe(1);
    expect(screen.getAllByText("Edit Training Test").length).toBeGreaterThan(0);
  });

  it("a draft is obsoleted with a reason, not deleted", async () => {
    api.get.mockResolvedValue(detail());
    api.obsolete.mockResolvedValue(detail({ status: "OBSOLETED", obsoletedByName: "Designer", obsoletedAt: "2026-12-11T08:00:00Z", obsoleteReason: "Không dùng nữa" }, NO_CAPS));
    renderPage("/training-management/assessments/d1/edit");
    fireEvent.click(await screen.findByRole("button", { name: "Obsolete" }));
    const confirm = (await screen.findAllByRole("button", { name: "Obsolete" })).at(-1) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(document.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Không dùng nữa" } });
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(api.obsolete).toHaveBeenCalledWith("d1", { reason: "Không dùng nữa" }));
    expect(await screen.findByDisplayValue("Không dùng nữa")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save Draft" })).toBeNull();
  });

  it("an effective test in use is obsoleted after the person is told, with a signature", async () => {
    api.get.mockResolvedValue(detail({ status: "EFFECTIVE", usedByActivities: 2 }, { ...NO_CAPS, obsolete: true }));
    api.obsolete.mockResolvedValue(detail({ status: "OBSOLETED" }, NO_CAPS));
    renderPage("/training-management/assessments/d1");
    fireEvent.click(await screen.findByRole("button", { name: "Obsolete" }));
    expect(await screen.findByText(/2 training activities use this test/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "SIGN" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "SIGN" }));
    await waitFor(() => expect(api.obsolete).toHaveBeenCalledWith("d1", { reason: "retired", signatureToken: "tok" }));
  });

  it("Return to Draft needs a reason", async () => {
    api.get.mockResolvedValue(detail({ status: "PENDING_APPROVAL" }, { ...NO_CAPS, returnToDraft: true, approve: true }));
    api.returnToDraft.mockResolvedValue(detail());
    renderPage("/training-management/assessments/d1");
    fireEvent.click((await screen.findAllByRole("button", { name: "Return to Draft" }))[0]);
    const confirm = (await screen.findAllByRole("button", { name: "Return" })).at(-1) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(document.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Câu 2 sai" } });
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(api.returnToDraft).toHaveBeenCalledWith("d1", "Câu 2 sai"));
    expect((await screen.findAllByRole("button", { name: "Submit for Approval" }))[0]).toBeTruthy();
  });

  it("a person who may approve but sent the draft is told why the approval is not offered", async () => {
    api.get.mockResolvedValue(detail({ status: "PENDING_APPROVAL", approveBlocker: "TRAINING_SEGREGATION_OF_DUTIES" }, { ...NO_CAPS, returnToDraft: true }));
    renderPage("/training-management/assessments/d1");
    expect(await screen.findByText(/You cannot approve this test/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Complete Approval" })).toBeNull();
  });

  it("an effective version cannot be edited: its fields are read only", async () => {
    api.get.mockResolvedValue(detail({ status: "EFFECTIVE" }, { ...NO_CAPS, upgradeRevision: true }));
    renderPage("/training-management/assessments/d1");
    const title = (await screen.findByPlaceholderText("Kiểm tra đào tạo SOP.0006")) as HTMLInputElement;
    expect(title.disabled).toBe(true);
    expect(totalField().disabled).toBe(true);
    await openItems();
    expect((screen.getByLabelText("Answer A") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Add a question/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Move answer/ })).toBeNull();
  });
  it("Preview shows the paper from what is in the editor; the answer key is a tab, made when it is first looked at, and both can be seen at the same time", async () => {
    api.get.mockResolvedValue(detail());
    api.preview.mockImplementation(async (b: { key: boolean; sideBySide?: boolean }) => Object.assign(new Blob(["%PDF"]), { tag: b.sideBySide ? "both" : b.key ? "key" : "paper" }));
    renderPage("/training-management/assessments/d1");
    // an unsaved change is part of the preview
    fireEvent.change(await screen.findByPlaceholderText("Kiểm tra đào tạo SOP.0006"), { target: { value: "Đổi tên chưa lưu" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Preview" })[0]);
    expect(await screen.findByRole("dialog", { name: "Preview: Đổi tên chưa lưu" })).toBeTruthy();
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(api.preview).toHaveBeenCalledWith({
      name: "Đổi tên chưa lưu", kind: "QUESTIONS", essayNumbering: "CONTINUE", key: false, code: "TAS-0001", revisionNumber: "0.0.1",
      items: [{ kind: "SINGLE", prompt: "Câu 1", options: [{ text: "Một" }, { text: "Hai" }], correct: ["A"], points: 2, modelAnswer: undefined, optionLayout: "VERTICAL", answerLines: undefined }],
    });
    expect(screen.getByTestId("pdf").textContent).toBe("blob:preview-paper");
    // no button that swaps the papers: tabs
    expect(screen.queryByRole("button", { name: /Show the/ })).toBeNull();
    expect(within(screen.getByRole("dialog")).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Test Paper", "Answer Key", "Side by Side"]);
    // the answer key is made only when it is looked at
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("tab", { name: "Answer Key" }));
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ key: true })));
    expect(api.preview).toHaveBeenCalledTimes(2);
    expect((await screen.findByTestId("pdf")).textContent).toBe("blob:preview-key");
    // both at the same time: one file with the two papers page beside page, in ONE viewer (scroll and zoom apply to both)
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("tab", { name: "Side by Side" }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(3));
    expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ sideBySide: true }));
    expect((await screen.findByTestId("pdf")).textContent).toBe("blob:preview-both");
    expect(screen.getAllByTestId("pdf").length).toBe(1);
    // going back to a paper that was made does not make it again
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("tab", { name: "Answer Key" }));
    await waitFor(() => expect(screen.getByTestId("pdf").textContent).toBe("blob:preview-key"));
    expect(api.preview).toHaveBeenCalledTimes(3);
    // one button closes the window
    // one "Close" button in the foot of the window (the cross of its corner is the standard one of every window)
    expect(within(screen.getByRole("dialog")).getAllByText("Close").length).toBe(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Close"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Preview/ })).toBeNull());
  });

  it("Preview loads on its own: the other buttons do not look busy, and nothing is created by it", async () => {
    api.get.mockResolvedValue(detail({ status: "EFFECTIVE" }, { ...NO_CAPS, upgradeRevision: true }));
    let release: (b: Blob) => void = () => undefined;
    api.preview.mockImplementation(() => new Promise<Blob>((resolve) => { release = resolve; }));
    renderPage("/training-management/assessments/d1");
    fireEvent.click((await screen.findAllByRole("button", { name: "Preview" }))[0]);
    await waitFor(() => expect(api.preview).toHaveBeenCalled());
    // while the paper is being drawn, Upgrade Revision is not loading (a loading button is disabled)
    for (const button of screen.getAllByRole("button", { name: "Upgrade Revision" })) expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(api.upgradeRevision).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    release(new Blob(["%PDF"]));
    await waitFor(() => expect(screen.getByRole("dialog", { name: /Preview/ })).toBeTruthy());
    for (const button of screen.getAllByRole("button", { name: "Upgrade Revision" })) expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(api.upgradeRevision).not.toHaveBeenCalled();
  });

  it("Preview is not offered while a question is not complete, and a refusal of the server opens nothing", async () => {
    renderPage("/training-management/assessments/new", true);
    const preview = (await screen.findAllByRole("button", { name: "Preview" }))[0] as HTMLButtonElement;
    expect(preview.disabled).toBe(true);
    expect(preview.title).toMatch(/Complete the test name and every question/);
    cleanup();
    api.get.mockResolvedValue(detail());
    api.preview.mockRejectedValue({ response: { data: { message: "TRAINING_ASSESSMENT_ITEM_INVALID" } } });
    renderPage("/training-management/assessments/d1");
    fireEvent.click((await screen.findAllByRole("button", { name: "Preview" }))[0]);
    await waitFor(() => expect(api.preview).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: /Preview/ })).toBeNull();
  });

  it("Preview is also there for an effective version, which is read only", async () => {
    api.get.mockResolvedValue(detail({ status: "EFFECTIVE" }, { ...NO_CAPS, upgradeRevision: true }));
    renderPage("/training-management/assessments/d1");
    expect((await screen.findAllByRole("button", { name: "Preview" })).length).toBe(1);
  });
});

describe("what is missing in a question", () => {
  const single = (over: Partial<Draft>): Draft => ({ ...draftOf("1"), kind: "SINGLE", prompt: "q", options: [{ key: "a", text: "x" }, { key: "b", text: "y" }], correct: ["A"], ...over });
  it("is said in words, one line for each thing, and a complete question has none", () => {
    expect(itemIssues(single({}))).toEqual([]);
    expect(itemIssues(single({ prompt: " ", options: [{ key: "a", text: "" }, { key: "b", text: "y" }], correct: [] }))).toEqual([
      "The question text is missing", "Answer A is empty", "The right answer is not ticked",
    ]);
    expect(itemIssues(single({ points: "0" }))).toEqual(["The points must be above 0 and not more than 100"]);
    expect(itemIssues({ ...draftOf("1"), kind: "MULTI", options: [{ key: "a", text: "x" }, { key: "b", text: "y" }], correct: [] })).toEqual(["No right answer is ticked"]);
    expect(itemValid(single({ correct: [] }))).toBe(false);
  });
});

describe("the questions fold like an accordion", () => {
  const two = () => detail({ items: [
    { no: 1, kind: "SINGLE", prompt: "Q1", options: [{ id: "A", text: "Một" }, { id: "B", text: "Hai" }], correct: ["A"], points: 1, modelAnswer: null },
    { no: 2, kind: "ESSAY", prompt: "Mô tả hai", options: [], correct: [], points: 3, modelAnswer: "Ý" },
  ] });

  it("every question starts open; a click folds one to a line that keeps its text, its points and what is missing, and keeps what was typed", async () => {
    api.get.mockResolvedValue(two());
    renderPage("/training-management/assessments/d1/edit");
    await openItems();
    expect(await screen.findByLabelText("Answer A")).toBeTruthy();
    const first = screen.getByRole("button", { name: /Question 1/, expanded: true });
    fireEvent.change(screen.getByLabelText("Answer A"), { target: { value: "Một sửa" } });
    fireEvent.click(first);
    await waitFor(() => expect(screen.queryByLabelText("Answer A")).toBeNull(), { timeout: 2000 });
    expect(screen.getByRole("button", { name: /Question 1/, expanded: false }).textContent).toMatch(/Q1/);
    expect(screen.getByLabelText("Drag Question 1")).toBeTruthy(); // the grip stays: a folded question is still dragged
    fireEvent.click(screen.getByRole("button", { name: /Question 1/ }));
    expect((await screen.findByLabelText("Answer A") as HTMLInputElement).value).toBe("Một sửa");
  });

  it("Collapse all folds every question and Expand all opens them again", async () => {
    api.get.mockResolvedValue(two());
    renderPage("/training-management/assessments/d1");
    await openItems();
    fireEvent.click(await screen.findByRole("button", { name: "Collapse all" }));
    await waitFor(() => expect(screen.queryByLabelText("Answer A")).toBeNull(), { timeout: 2000 });
    expect(screen.getAllByRole("button", { expanded: false }).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(await screen.findByLabelText("Answer A")).toBeTruthy();
  });

  it("the chip of the first incomplete question opens it when it is folded", async () => {
    renderPage("/training-management/assessments/new", true);
    await openItems();
    fireEvent.click(await screen.findByRole("button", { name: /Question 1/, expanded: true }));
    await waitFor(() => expect(screen.queryByLabelText("Answer A")).toBeNull(), { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: /1 not complete/ }));
    expect(await screen.findByLabelText("Answer A")).toBeTruthy();
  });
});

describe("the paper beside the questions", () => {
  const madePaper = (b: { key: boolean }) => Object.assign(new Blob(["%PDF"]), { tag: b.key ? "key" : "paper" });

  const slow = { timeout: 4000 };

  it("is the real PDF of the server and follows the editor: a moment after the last change it is made again, once for several changes", async () => {
    api.get.mockResolvedValue(detail());
    api.preview.mockImplementation(async (b: { key: boolean }) => madePaper(b));
    renderPage("/training-management/assessments/d1");
    await openItems();
    expect((await screen.findByTestId("pdf", {}, slow)).textContent).toBe("blob:preview-paper");
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("The paper shows your latest changes.")).toBeTruthy();
    // two changes at once: one new paper, with both
    fireEvent.change(screen.getByLabelText("Answer A"), { target: { value: "Một nữa" } });
    fireEvent.change(screen.getByLabelText("Answer B"), { target: { value: "Hai nữa" } });
    expect(await screen.findByText("Changes not shown yet.")).toBeTruthy();
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2), slow);
    expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ items: [expect.objectContaining({ options: [{ text: "Một nữa" }, { text: "Hai nữa" }] })] }));
    await waitFor(() => expect(screen.getByText("The paper shows your latest changes.")).toBeTruthy(), slow);
    expect(api.preview).toHaveBeenCalledTimes(2);
  });

  it("the Answer Key follows the editor too, while it is the tab that is looked at", async () => {
    api.get.mockResolvedValue(detail());
    api.preview.mockImplementation(async (b: { key: boolean }) => madePaper(b));
    renderPage("/training-management/assessments/d1");
    await openItems();
    await screen.findByTestId("pdf", {}, slow);
    fireEvent.click(screen.getByRole("tab", { name: "Answer Key" }));
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ key: true })), slow);
    expect((await screen.findByTestId("pdf", {}, slow)).textContent).toBe("blob:preview-key");
    fireEvent.change(screen.getByLabelText("Answer A"), { target: { value: "Một nữa" } });
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(3), slow);
    expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ key: true, items: [expect.objectContaining({ options: [{ text: "Một nữa" }, { text: "Hai" }] })] }));
  });

  it("the person can switch the automatic update off: the paper is then made and updated by hand, and the answer key is another paper", async () => {
    api.get.mockResolvedValue(detail());
    api.preview.mockImplementation(async (b: { key: boolean }) => madePaper(b));
    renderPage("/training-management/assessments/d1");
    await openItems();
    fireEvent.click(await screen.findByRole("checkbox", { name: /Update automatically/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Make the preview" }));
    expect((await screen.findByTestId("pdf")).textContent).toBe("blob:preview-paper");
    expect(api.preview).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Answer A"), { target: { value: "Một nữa" } });
    expect(await screen.findByText(/does not show your latest changes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Update preview" }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/does not show your latest changes/)).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: "Answer Key" }));
    expect(api.preview).toHaveBeenCalledTimes(2);
    fireEvent.click(await screen.findByRole("button", { name: "Make the preview" }));
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith(expect.objectContaining({ key: true })));
    expect((await screen.findByTestId("pdf")).textContent).toBe("blob:preview-key");
  });

  it("a refusal of the server is not tried again and again by itself", async () => {
    api.get.mockResolvedValue(detail());
    api.preview.mockRejectedValue({ response: { data: { message: "TRAINING_ASSESSMENT_ITEM_INVALID" } } });
    renderPage("/training-management/assessments/d1");
    await openItems();
    expect(await screen.findByText("The paper could not be made. Try again.", {}, slow)).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1600));
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Update preview" })).toBeTruthy();
  });

  it("is not made while a question is not complete, and the question says what is missing", async () => {
    renderPage("/training-management/assessments/new", true);
    await openItems();
    expect(await screen.findByText("Complete the test name and every question or line to see the preview.")).toBeTruthy();
    expect(screen.getByText("The question text is missing")).toBeTruthy();
    expect(screen.getByText("Answer A is empty")).toBeTruthy();
    expect(screen.getByText("The right answer is not ticked")).toBeTruthy();
    expect(api.preview).not.toHaveBeenCalled();
  });
});

describe("Assessment Revision sub-tab", () => {
  it("lists the revisions under the footer buttons of General Information and opens another one", async () => {
    api.get.mockResolvedValue(detail());
    api.revisions.mockResolvedValue({
      data: [
        { id: "d1", revisionNumber: "1.0.1", name: "Kiểm tra SOP.0006", status: "DRAFT", createdAt: "2026-10-24T08:00:00Z", createdByName: "An", current: true },
        { id: "d0", revisionNumber: "1.0.0", name: "Kiểm tra SOP.0006", status: "OBSOLETED", createdAt: "2026-10-20T08:00:00Z", createdByName: "An", current: false },
      ],
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });
    renderPage("/training-management/assessments/d1");

    expect(await screen.findByRole("tab", { name: "Test Revision" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "1.0.0" })).toBeTruthy();
    expect(screen.getAllByText("Test Name").length).toBeGreaterThan(1);
    expect(api.revisions).toHaveBeenCalledWith("d1", expect.objectContaining({ sortBy: "revisionNumber", sortDirection: "desc", page: 1 }));
  });
});
