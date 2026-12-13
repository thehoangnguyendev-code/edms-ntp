import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ saveRules: vi.fn(async () => undefined), saveDoc: vi.fn(async () => undefined), dirty: { separation: true, documents: true } }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermissionAlias: () => true }) }));
vi.mock("@/hooks/useSecurityESign", () => ({ useSecurityESign: () => ({ requestSignature: vi.fn(), signatureModal: null }) }));
vi.mock("@/api/settings", () => ({ settingsApi: { listSodConstraintsPaged: vi.fn(async () => ({ data: [], pagination: { total: 0, totalPages: 1 } })), getSodListOptions: vi.fn(async () => ({ severities: [] })) } }));
vi.mock("@/hooks/useDocumentAdministration", () => ({
  useDocumentAdministration: () => ({ isLoading: false, isDirty: mocks.dirty.documents, setIsDirty: vi.fn(), sodRules: {}, setSodRules: vi.fn(), sodRuleDefinitions: [], resetAdministration: vi.fn(), saveAdministration: mocks.saveDoc }),
}));
vi.mock("@/features/security-authorization/sod/useSeparationRules", () => ({
  useSeparationRules: () => ({ rules: [{ id: "r1", moduleKey: "training", moduleLabel: "Training Management", workflowKey: "W", workflowLabel: "Training Matrix", actionLabel: "Approve", relationLabel: "Preparer", enabled: true }],
    draft: { r1: false }, isLoading: false, failed: false, isDirty: mocks.dirty.separation, changed: [], toggle: vi.fn(), reset: vi.fn(), save: mocks.saveRules }),
}));
// the signature window: its title, and a button that signs
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({
  ESignatureModal: ({ isOpen, onConfirm, actionTitle }: { isOpen: boolean; onConfirm: (d: unknown) => void; actionTitle: string }) =>
    isOpen ? <button onClick={() => onConfirm({ reason: "why", signatureToken: actionTitle })}>Sign: {actionTitle}</button> : null,
}));

import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";
import { SegregationOfDutiesView } from "@/features/security-authorization/sod/SegregationOfDutiesView";

const show = () => render(<MemoryRouter><BreadcrumbProvider><SegregationOfDutiesView /></BreadcrumbProvider></MemoryRouter>);

afterEach(() => { cleanup(); mocks.dirty.separation = true; mocks.dirty.documents = true; mocks.saveRules.mockClear(); mocks.saveDoc.mockClear(); });

it("has one Edit button for all the rules, and Save signs each set that changed with its own signature", async () => {
  show();
  expect(screen.queryByText("Edit Revision Integrity Rules")).toBeNull();
  fireEvent.click(screen.getByText("Edit Separation Rules"));
  fireEvent.click(screen.getByText("Save"));
  fireEvent.click(screen.getByText("Sign: Update Separation Rules"));
  await waitFor(() => expect(mocks.saveRules).toHaveBeenCalledWith("why", "Update Separation Rules"));
  fireEvent.click(await screen.findByText("Sign: Update Document Revision Integrity Rules"));
  await waitFor(() => expect(mocks.saveDoc).toHaveBeenCalledWith("why", "Update Document Revision Integrity Rules"));
  expect(await screen.findByText("Edit Separation Rules")).toBeTruthy();
});

it("asks for one signature only when only the revision rules changed", async () => {
  mocks.dirty.separation = false;
  show();
  fireEvent.click(screen.getByText("Edit Separation Rules"));
  fireEvent.click(screen.getByText("Save"));
  expect(screen.queryByText("Sign: Update Separation Rules")).toBeNull();
  fireEvent.click(screen.getByText("Sign: Update Document Revision Integrity Rules"));
  await waitFor(() => expect(mocks.saveDoc).toHaveBeenCalledTimes(1));
  expect(mocks.saveRules).not.toHaveBeenCalled();
});
