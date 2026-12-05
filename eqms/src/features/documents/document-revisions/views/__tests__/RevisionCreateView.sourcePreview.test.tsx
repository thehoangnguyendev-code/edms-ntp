import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const boundary = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  upload: vi.fn(),
  snapshot: vi.fn(),
  viewConfig: vi.fn(),
  editor: vi.fn(),
  destroyed: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/api/documents", () => ({ documentApi: {
  getWorkflowSteps: vi.fn(async () => ({ revision: [], document: [], legacyImportSkippedSteps: [] })),
  getRevisionById: vi.fn(async () => boundary.current),
  getRevisionByIdSnapshot: boundary.snapshot,
  uploadRevisionFile: boundary.upload,
  getRevisionOnlyOfficeViewConfig: boundary.viewConfig,
  getRevisionComparisonInfo: vi.fn(async () => ({ comparisonAvailable: false })),
  getEffectiveSourceOption: vi.fn(async () => ({ available: false, unavailableReason: "NO_EFFECTIVE_REVISION" })),
} }));
vi.mock("@/features/documents/shared/useDocumentPermissions", () => ({
  useDocumentPermissions: () => ({ user: { id: "author-1", fullName: "Author" }, canUseDocumentTemplate: false }),
}));
vi.mock("@/features/documents/hooks/useRevisionActionCapabilities", () => ({
  useRevisionActionCapabilities: () => ({ loading: false, can: (action: string) => action === "uploadSource", refresh: vi.fn(async () => null) }),
}));
vi.mock("@/hooks/useNavigateWithLoading", () => ({ useNavigateWithLoading: () => ({ navigateTo: vi.fn() }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: boundary.toast }) }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ actions }: { actions: React.ReactNode }) => <div>{actions}</div> }));
vi.mock("@/components/ui/workflow-stepper/WorkflowStepper", () => ({ WorkflowStepper: () => null }));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({ ESignatureModal: () => null }));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ createRevision: vi.fn() }));
vi.mock("@/lib/realtime/notificationRealtime", () => ({ subscribeNotificationRealtime: () => () => {} }));
vi.mock("@/features/documents/document-list/document-creation/UploadRevisionModal", () => ({ UploadRevisionModal: () => null }));
vi.mock("@/components/document-viewer/OnlyOfficeCapacityNotice", () => ({ OnlyOfficeCapacityNotice: () => null }));
vi.mock("@/components/document-viewer/DocumentPdfViewer", () => ({ DocumentPdfViewer: () => null }));
vi.mock("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { DocumentTab: all.DocumentTab };
});
vi.mock("@/features/documents/document-revisions/workspace-tabs/GeneralInformationTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { GeneralInformationTab: all.GeneralInformationTab };
});
vi.mock("@/features/documents/document-revisions/shared/components/WorkingNotesTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { WorkingNotesTab: all.WorkingNotesTab };
});
vi.mock("@/features/documents/document-revisions/shared/components/InfoFromDocumentTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { InfoFromDocumentTab: all.InfoFromDocumentTab };
});
vi.mock("@/features/documents/document-revisions/shared/components/TrainingInformationTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { TrainingInformationTab: all.TrainingInformationTab };
});
vi.mock("@/components/signatures/SignatureFields", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { SignaturesTab: all.SignaturesTab };
});
vi.mock("@/components/audit-trail/AuditTrailTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { AuditTrailTab: all.AuditTrailTab };
});
vi.mock("@/features/documents/document-revisions/workspace-tabs/OriginalDocumentTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { OriginalDocumentTab: all.OriginalDocumentTab };
});
vi.mock("@/features/documents/document-revisions/workspace-tabs/RevisionWorkspaceReviewersTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { RevisionWorkspaceReviewersTab: all.RevisionWorkspaceReviewersTab };
});
vi.mock("@/features/documents/document-revisions/workspace-tabs/RevisionWorkspaceApproversTab", async (importOriginal) => {
  const all: any = await ((async () => {
  const { DocumentTab } = await import("@/features/documents/document-revisions/detail-revision/tabs/DocumentTab");
  return {
    DocumentTab, GeneralInformationTab: () => null, WorkingNotesTab: () => null,
    InfoFromDocumentTab: () => null, TrainingInformationTab: () => null, SignaturesTab: () => null,
    AuditTrailTab: () => null, OriginalDocumentTab: () => null,
    RevisionWorkspaceReviewersTab: () => null, RevisionWorkspaceApproversTab: () => null,
  };
}) as (...args: any[]) => any)(importOriginal);
  return { RevisionWorkspaceApproversTab: all.RevisionWorkspaceApproversTab };
});

import { RevisionCreateView } from "@/features/documents/document-revisions/views/RevisionCreateView";

const storedSource = (checksum: string) => ({
  sourceFileChecksum: checksum, sourceStorageObjectKey: `sources/${checksum}.docx`,
  sourceStorageVersionId: `version-${checksum}`, sourceUploadedAt: `2026-10-16T0${checksum === "old" ? 1 : 2}:00:00Z`,
});

beforeEach(() => {
  vi.clearAllMocks();
  boundary.current = {
    id: "revision-1", documentId: "document-1", documentNumber: "SOP.0001", documentName: "Test",
    revisionNumber: "1.0.0", status: "Draft", statusCode: "DRAFT", editingStatus: "IN_PROGRESS",
    reviewers: [], approvers: [], coAuthors: [], signatures: [], workingNotes: [],
    previewType: "SOURCE_DOCX", ...storedSource("old"),
  };
  boundary.snapshot.mockImplementation(async () => boundary.current);
  boundary.viewConfig.mockImplementation(async () => ({ document: { key: boundary.current.sourceFileChecksum } }));
  window.DocsAPI = { DocEditor: vi.fn(function (_id: string, config: Record<string, unknown>) {
    boundary.editor(config);
    return { destroyEditor: boundary.destroyed };
  }) };
});

afterEach(() => { delete window.DocsAPI; });

function openWorkspace() {
  return render(<MemoryRouter initialEntries={["/revisions/revision-1?tab=document"]}>
    <Routes><Route path="/revisions/:id" element={<RevisionCreateView />} /></Routes>
  </MemoryRouter>);
}

function chooseFile(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [new File(["new source"], "replacement.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })] },
  });
}

describe("Revision source preview refresh", () => {
  it("reloads the signed viewer config after the first upload", async () => {
    boundary.current = { ...boundary.current, sourceFileChecksum: null, sourceStorageObjectKey: null };
    boundary.upload.mockImplementation(async () => {
      boundary.current = { ...boundary.current, ...storedSource("new") };
      return { success: true }; // The mutation may return only a lightweight action response.
    });
    const { container } = openWorkspace();
    await screen.findAllByRole("button", { name: "Upload Source File" });
    chooseFile(container);
    await waitFor(() => expect(boundary.editor).toHaveBeenLastCalledWith(expect.objectContaining({ document: { key: "new" } })));
    expect(boundary.snapshot).toHaveBeenCalledWith("revision-1", { force: true });
  });

  it("offers no way to replace a file the Draft already has", async () => {
    openWorkspace();
    await waitFor(() => expect(boundary.editor).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Replace Source File" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Upload Source File" })).toBeNull();
  });

  it("keeps the current viewer when upload fails", async () => {
    boundary.upload.mockRejectedValue(new Error("Upload rejected"));
    const { container } = openWorkspace();
    await waitFor(() => expect(boundary.editor).toHaveBeenCalledTimes(1));
    chooseFile(container);
    await waitFor(() => expect(boundary.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Upload failed" })));
    expect(boundary.editor).toHaveBeenCalledTimes(1);
    expect(boundary.destroyed).not.toHaveBeenCalled();
  });
});
