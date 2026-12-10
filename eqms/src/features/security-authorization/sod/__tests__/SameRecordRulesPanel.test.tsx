import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { SeparationRule } from "@/features/security-authorization/api/workflowActionPolicy";
import { SameRecordRulesPanel } from "@/features/security-authorization/sod/SameRecordRulesPanel";

const rule = (over: Partial<SeparationRule>): SeparationRule => ({
  id: "r1", moduleKey: "training", moduleLabel: "Training Management", workflowKey: "TRAINING_MATRIX_VERSION", workflowLabel: "Training Matrix",
  objectType: "TRAINING_MATRIX_VERSION", actionCode: "APPROVE", actionLabel: "Approve", fromStatus: "ANY", fromStatusLabel: null,
  relationCode: "PREPARER", relationLabel: "Preparer", description: null, enabled: true, policyId: "p1", policyActive: true, locked: false, ...over,
});

const rules = [
  rule({}),
  rule({ id: "r2", moduleKey: "report", moduleLabel: "Reports", workflowLabel: "Report Template", relationLabel: "Author", enabled: false }),
  rule({ id: "r3", moduleKey: "report", moduleLabel: "Reports", workflowLabel: "Report Template", relationLabel: "Submitter", locked: true }),
];

const base = {
  isLoading: false, failed: false, isEditing: false, canManage: true, onToggle: vi.fn(),
  rules, draft: { r1: true, r2: false, r3: true },
  documentRules: { isLoading: false, isEditing: false, canManage: true, sodRules: { AUTHOR_NOT_REVIEWER: true }, setSodRules: vi.fn(), setIsDirty: vi.fn(),
    sodRuleDefinitions: [{ code: "AUTHOR_NOT_REVIEWER", label: "Author cannot review", description: "", enabled: true }] },
};

const show = (module = "ALL", over: Partial<React.ComponentProps<typeof SameRecordRulesPanel>> = {}) =>
  render(
    <MemoryRouter>
      <SameRecordRulesPanel {...base} module={module} onModuleChange={vi.fn()} {...over} />
    </MemoryRouter>,
  );

afterEach(cleanup);

it("shows the rules of every module and the document revision rules on one screen", () => {
  show();
  expect(screen.getByText("Training Management · Training Matrix")).toBeTruthy();
  expect(screen.getByText("Reports · Report Template")).toBeTruthy();
  expect(screen.getByText("Author cannot review")).toBeTruthy();
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
});

it("a chosen module leaves only its own rules", () => {
  show("report");
  expect(screen.queryByText("Training Management · Training Matrix")).toBeNull();
  expect(screen.queryByText("Author cannot review")).toBeNull();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
});

it("Document Control shows the revision rules only, without saying that there are no rules", () => {
  show("documents");
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  expect(screen.queryByText(/no separation rules/i)).toBeNull();
});

it("searches the sentence and the name of the step", () => {
  show();
  fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: "submitter" } });
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
});

it("says that nothing matches", () => {
  show();
  fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: "zzzz" } });
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByText("No rule matches these filters.")).toBeTruthy();
});

it("Document Control also lists its rules from the catalogue, such as the author at approval", () => {
  const author = rule({ id: "r4", moduleKey: "documents", moduleLabel: "Document Control", workflowLabel: "Document Revision", relationLabel: "Author", locked: true });
  show("documents", { rules: [...rules, author], draft: { ...base.draft, r4: true } });
  expect(screen.getByText("Document Control · Document Revision")).toBeTruthy();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
});
