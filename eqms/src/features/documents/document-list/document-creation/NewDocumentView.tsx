import { navigateBack } from "@/lib/navigation/backNavigation";
import { useViewState } from "@/hooks/useViewState";
import { numberEntryApi } from "@/features/documents/api/numberEntry";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { ROUTES } from "@/config/routes";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { WorkflowStepper } from "@/components/ui/workflow-stepper/WorkflowStepper";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { NavigationGuardModal } from "@/components/ui/modal/NavigationGuardModal";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { FormModal } from "@/components/ui/modal/FormModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { UploadRevisionModal } from "./UploadRevisionModal";
import { formatDocumentTypeLookupLabel, matchesDocumentTypeLabel } from "@/utils/documents/documentTypeDisplay";
import { useToast } from "@/components/ui/toast";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useDocumentPermissions } from "@/features/documents/shared/useDocumentPermissions";
import { useDocumentControlledCopies } from "@/features/documents/shared/useDocumentControlledCopies";
import { documentApi } from "@/api/documents";
import { dictionaryApi } from "@/api/dictionary";
import { settingsApi } from "@/api/settings";
import { securityApi, type ResourceCapabilities } from "@/api/security";
import { auditTrailApi } from "@/api/auditTrail";
import { distributionApi } from "@/features/documents/api/distribution";
import { DistributionListTab } from "@/features/documents/shared/components/DistributionListTab";
import { secureStorage } from "@/utils/security";
import { collectExcludedWorkflowParticipantIds } from "@/features/documents/shared/workflowParticipantFilters";
import { GeneralTab } from "@/features/documents/document-list/document-creation/new-tabs/GeneralTab";
import { SignatureFields as SignaturesTab } from "@/components/signatures/SignatureFields";
import { AuditTrailTab as AuditTab } from "@/components/audit-trail/AuditTrailTab";
import { DocumentTab, type UploadedFile } from "@/features/documents/document-list/document-creation/new-tabs/DocumentTab";
import { DocumentRevisionsTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/DocumentRevisionsTab";
import { ReviewersTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/ReviewersTab";
import { ApproversTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/ApproversTab";
import { ControlledCopiesTab } from "@/features/documents/document-detail/tabs/subtabs/ControlledCopiesTab";
import { RelatedDocumentsTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/RelatedDocumentsTab";
import { CorrelatedDocumentsTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/CorrelatedDocumentsTab";
import { DocumentRelationships } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/components/DocumentRelationships";
import { type ParentDocument, type RelatedDocument, type Revision } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/subtabs.types";
import type {
  DocumentDetailResponse,
} from "@/features/documents/document-list/documentList.types";
import type { DocumentStatus } from "@/types/document";
import { stepLabels, useWorkflowSteps } from "@/features/documents/shared/useWorkflowSteps";
import {
  mapRevisionSummaryFromApi,
  resolveStatusCode,
  resolveStatusLabel,
} from "@/features/documents/shared/statusMapping";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { newDocument } from "@/components/ui/breadcrumb/breadcrumbs.config";
import {
  buildPreviewVersionCacheBuster,
  loadPdfPreviewFile,
  resolveRevisionPreviewVersionToken,
} from "@/features/documents/shared/previewHelpers";

// Server-side review-requirement / reviewer guardrails throw messages shaped as
// "MACHINE_CODE: human sentence" (DocumentService.applyDraftFields,
// RevisionService.submitForReview). Map the stable code to a self-contained toast so operators
// get an actionable instruction instead of a raw code. Unknown codes fall through to the
// server's own sentence.
const REVIEW_ERROR_CODE_MESSAGES: Record<string, string> = {
  REVIEW_REQUIREMENT_CHANGED:
    "The review requirement changed after this revision was created. Re-open the revision to re-sync, then submit again.",
  REVIEWER_REQUIRED: "Assign and save at least one Reviewer before continuing.",
  APPROVER_REQUIRED: "Assign and save an Approver before continuing.",
};

// True when a save/submit failed on a review-requirement / reviewer guardrail (server messages
// shaped "MACHINE_CODE: ..."). The caller reconciles by refetching Document detail so the
// Reviewers UI and the authoritative reviewRequirement snapshot stop showing stale state.
const isReviewRequirementError = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    response?: { data?: { error?: { message?: string; code?: string }; message?: string } };
    message?: string;
  };
  const code = candidate.response?.data?.error?.code || "";
  const text =
    candidate.response?.data?.error?.message ||
    candidate.response?.data?.message ||
    candidate.message ||
    "";
  return Object.keys(REVIEW_ERROR_CODE_MESSAGES).some(
    (known) => code === known || text.startsWith(known + ":") || text.includes(known),
  );
};

const extractApiMessage = (error: unknown, fallback: string): string => {
  if (typeof error !== "object" || error === null) {
    return fallback;
  }

  const candidate = error as {
    response?: {
      data?: {
        error?: { message?: string; code?: string };
        message?: string;
      };
    };
    message?: string;
  };

  const raw =
    candidate.response?.data?.error?.message ||
    candidate.response?.data?.message ||
    candidate.message ||
    fallback;

  const codeToken =
    candidate.response?.data?.error?.code ||
    (typeof raw === "string" && raw.includes(":") ? raw.split(":", 1)[0].trim() : "");
  if (codeToken && REVIEW_ERROR_CODE_MESSAGES[codeToken]) {
    return REVIEW_ERROR_CODE_MESSAGES[codeToken];
  }
  return raw;
};

// --- Types ---
type TabType = "general" | "distribution" | "document" | "signatures" | "audit";
type SaveAction = "save" | "next-step";
type SubTabId =
  | "revisions"
  | "reviewers"
  | "approvers"
  | "copies"
  | "related"
  | "correlated";

import type { Reviewer, Approver } from "@/features/documents/types/document.types";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { tr, getCatalogLanguage } from "@/i18n";

type WorkflowUserOption = {
  id: string;
  employeeCode: string;
  fullName: string;
  username: string;
  position: string;
  department: string;
  email: string;
};

type LookupOption = {
  label: string;
  value: string;
};

type DocumentTypeLookupOption = LookupOption & {
  shortCode: string;
  /** The review cycle the Admin set for the type; filled into a new document. */
  periodicReviewCycleMonths?: number | null;
};

type SubTypeLookupOption = LookupOption & {
  documentTypeId: string;
  documentType: string;
};

type DepartmentLookupOption = LookupOption & {
  businessUnit?: string;
};

type NewDocumentDraftSnapshot = {
  activeTab?: TabType;
  activeSubtab?: SubTabId;
  screenMode?: "create" | "edit";
  id?: string | null;
  documentNumber?: string;
  createdDateTime?: string;
  owner?: string;
  openedBy?: string;
  isSaved?: boolean;
  isWorkflowSaved?: boolean;
  isRevisionUploaded?: boolean;
  revisionFile?: File | null;
  status?: DocumentStatus;
  formData?: typeof defaultFormData;
  distributionIds?: string[];
  reviewers?: Reviewer[];
  approvers?: Approver[];
  relationshipDocs?: RelatedDocument[];
  correlatedDocuments?: ParentDocument[];
  revisions?: Revision[];
};

const NEW_DOCUMENT_DRAFT_STORAGE_KEY = "eqms.documents.new-document.draft";
const NEW_DOCUMENT_DRAFT_RESUME_KEY = "eqms.documents.new-document.resume";
const REVISION_LIST_REFRESH_KEY = "eqms.documents.revisions.refresh";
const SESSION_SAVE_REQUEST_EVENT = "eqms:session-timeout-save-request";

const readPersistedNewDocumentDraft = (): NewDocumentDraftSnapshot | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(NEW_DOCUMENT_DRAFT_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as NewDocumentDraftSnapshot;
  } catch {
    return null;
  }
};

const persistNewDocumentDraft = (snapshot: NewDocumentDraftSnapshot) => {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.setItem(NEW_DOCUMENT_DRAFT_STORAGE_KEY, JSON.stringify(snapshot));
  window.sessionStorage.setItem(NEW_DOCUMENT_DRAFT_RESUME_KEY, "true");
};

const clearNewDocumentDraft = () => {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.removeItem(NEW_DOCUMENT_DRAFT_STORAGE_KEY);
  window.sessionStorage.removeItem(NEW_DOCUMENT_DRAFT_RESUME_KEY);
};

const markRevisionListForRefresh = () => {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.setItem(REVISION_LIST_REFRESH_KEY, String(Date.now()));
};

const shouldResumePersistedNewDocumentDraft = () => {
  if (typeof window === "undefined") {
    return false;
  }

  return window.sessionStorage.getItem(NEW_DOCUMENT_DRAFT_RESUME_KEY) === "true";
};

const isRestorableNewDocumentDraft = (snapshot?: NewDocumentDraftSnapshot | null) => {
  if (!snapshot) {
    return false;
  }

  const status = resolveStatusCode(snapshot.status);
  return status === "DRAFT" || status === "ACTIVE";
};

const defaultFormData = {
  documentName: "",
  type: "",
  author: "",
  coAuthors: [] as (string | number)[],
  businessUnit: "",
  department: "",
  knowledgeBase: "",
  subType: "",
  periodicReviewCycle: 0,
  periodicReviewNotification: 0,
  language: "English",
  reviewDate: "",
  description: "",
  isTemplate: false,
  titleLocalLanguage: "",
};

const toWorkflowUserOption = (user: { id: string; employeeCode?: string | null; fullName?: string | null; username?: string | null; position?: string | null; department?: string | null; email?: string | null; }) => ({
  id: user.id,
  employeeCode: user.employeeCode || user.username || "",
  fullName: user.fullName || user.username || "",
  username: user.username || "",
  position: user.position || "",
  department: user.department || "",
  email: user.email || "",
});

const toSelectOption = (user: WorkflowUserOption) => ({
  label: user.employeeCode ? `${user.employeeCode} - ${user.fullName}` : user.fullName,
  value: user.id,
});

const resolveLookupValue = (
  candidate: string,
  options: { label: string; value: string }[],
) => options.find((option) => option.value === candidate || matchesDocumentTypeLabel(candidate, option.label) || option.label === candidate)?.value || candidate;

const resolveLookupLabel = (
  candidate: string,
  options: { label: string; value: string }[],
) => options.find((option) => option.value === candidate || option.label === candidate)?.label || candidate;

const resolveWorkflowUser = (value: string, users: WorkflowUserOption[]) => {
  const normalizedValue = String(value || "").trim();
  if (!normalizedValue) {
    return null;
  }

  return (
    users.find(
      (user) =>
        user.id === normalizedValue ||
        user.fullName === normalizedValue ||
        user.username === normalizedValue ||
        user.employeeCode === normalizedValue,
    ) || null
  );
};

const normalizeCoAuthorValues = (values: (string | number)[], users: WorkflowUserOption[]) =>
  (values || [])
    .map((value) => {
      const matchedUser = resolveWorkflowUser(String(value), users);
      return matchedUser?.id || String(value);
    })
    .filter(Boolean);

const readStoredUser = () => {
  try {
    const raw = secureStorage.getItem("user", true);
    if (!raw) return null;
    return JSON.parse(raw) as {
      id?: string;
      firstName?: string;
      lastName?: string;
      fullName?: string;
      username?: string;
    };
  } catch {
    return null;
  }
};

const mapDocumentStatusToLocal = (status?: string | null, statusInfo?: { id?: string; name?: string } | null): DocumentStatus =>
  resolveStatusLabel(status, statusInfo);

const mapRelationDocument = (doc: {
  id: string;
  documentNumber: string;
  documentName: string;
  revisionNumber: string;
  status: string;
  type: string;
  businessUnit: string;
  department: string;
  author: string;
  openedBy: string;
  created?: string;
  createdDate?: string;
  effectiveDate: string;
  validUntil: string;
}): RelatedDocument => ({
  id: doc.id,
  documentNumber: doc.documentNumber,
  created: doc.created || doc.createdDate || "",
  openedBy: doc.openedBy || "",
  documentName: doc.documentName,
  status: doc.status as DocumentStatus,
  type: doc.type,
  revisionNumber: doc.revisionNumber,
  department: doc.department,
  authorCoAuthor: doc.author,
  effectiveDate: doc.effectiveDate || "",
  validUntil: doc.validUntil || "",
});

const mapRevisionSummaryToLocal = (revision: DocumentDetailResponse["revisions"][number]): Revision => {
  const mapped = mapRevisionSummaryFromApi(revision);
  return {
    id: mapped.id,
    revisionNumber: mapped.revisionNumber,
    created: mapped.created,
    openedBy: mapped.openedBy,
    revisionName: mapped.revisionName,
    statusBadge: mapped.statusBadge as Revision["statusBadge"],
    statusCode: mapped.statusCode,
    statusLabel: mapped.statusLabel,
    canOpenAuthoringWorkspace: Boolean(revision.canOpenAuthoringWorkspace),
  };
};

const mapWorkspaceRevisionSummaryToLocal = (revision: {
  id: string;
  revisionNumber: string;
  created: string;
  openedBy: string;
  revisionName: string;
  status?: string;
  statusCode?: string;
  statusInfo?: { id?: string; name?: string };
  canOpenAuthoringWorkspace?: boolean;
}): Revision => {
  const mapped = mapRevisionSummaryFromApi(revision);
  return {
    id: mapped.id,
    revisionNumber: mapped.revisionNumber,
    created: mapped.created,
    openedBy: mapped.openedBy,
    revisionName: mapped.revisionName,
    statusBadge: mapped.statusBadge as Revision["statusBadge"],
    statusCode: mapped.statusCode,
    statusLabel: mapped.statusLabel,
    canOpenAuthoringWorkspace: Boolean(revision.canOpenAuthoringWorkspace),
  };
};

export const NewDocumentView: React.FC = () => {
  const { navigateTo, isNavigating } = useNavigateWithLoading();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeDocumentId } = useParams<{ id?: string }>();
  const { showToast } = useToast();
  const { user } = useAuth();
  const {
    canAdministerDocumentWorkspace,
    canConfigureInitialDocumentWorkflow,
    // Marking a new document as a Template rides on the same permission as creating the document
    // itself -- a Template is a Document like any other, not a separately governed capability.
    // documents.template.manage was retired (see DocumentService#createDocumentDraft).
    canCreateDocumentShell: canManageTemplates,
    canUseDocumentTemplate: canUseTemplate,
  } = useDocumentPermissions();
  // only a person who holds the permission to manage the Distribution List ticks its departments; anybody else sees it and the server leaves it as it is
  const { hasPermission: holdsPermission } = usePermissions();
  const canEditDistribution = holdsPermission("documents.distribution.manage");
  const storedUser = readStoredUser();
  const locationState = location.state as any;
  const preloadedDocumentDetail = locationState?.preloadedDocumentDetail as DocumentDetailResponse | undefined;
  const revisionWorkspaceState = locationState?.workspaceState ?? null;
  const revisionWorkspaceReturnPath = locationState?.workspaceReturnPath as string | undefined;
  const revisionWorkspaceFallbackRevisions: Revision[] = Array.isArray(revisionWorkspaceState?.documentRevisions)
    ? revisionWorkspaceState.documentRevisions.map(mapWorkspaceRevisionSummaryToLocal)
    : [];

  // Helper to read initial state from navigation
  const getInitialData = () => {
    const locState = location.state as any;
    const navigationDraft = locState?.documentData as NewDocumentDraftSnapshot | undefined;
    const explicitDocumentId = String(
      routeDocumentId || navigationDraft?.id || preloadedDocumentDetail?.id || "",
    ).trim();
    const mergeWorkspaceRevisions = (snapshot?: NewDocumentDraftSnapshot | null): NewDocumentDraftSnapshot | null => {
      if (!snapshot) {
        return null;
      }

      return {
        ...snapshot,
        isSaved: snapshot.isSaved ?? Boolean(revisionWorkspaceFallbackRevisions.length),
        isWorkflowSaved: snapshot.isWorkflowSaved ?? Boolean(revisionWorkspaceFallbackRevisions.length),
        revisions:
          snapshot.revisions?.length
            ? snapshot.revisions
            : revisionWorkspaceFallbackRevisions,
        reviewers:
          snapshot.reviewers?.length
            ? snapshot.reviewers
            : revisionWorkspaceState?.revisionReviewers || snapshot.reviewers || [],
        approvers:
          snapshot.approvers?.length
            ? snapshot.approvers
            : revisionWorkspaceState?.revisionApprovers || snapshot.approvers || [],
        relationshipDocs:
          snapshot.relationshipDocs?.length
            ? snapshot.relationshipDocs
            : revisionWorkspaceState?.relationshipDocs || snapshot.relationshipDocs || [],
        correlatedDocuments:
          snapshot.correlatedDocuments?.length
            ? snapshot.correlatedDocuments
            : revisionWorkspaceState?.correlatedDocuments || snapshot.correlatedDocuments || [],
      };
    };

    // An explicit document ID means this is an Edit/Resume flow. It must take
    // precedence over any old session draft and always be hydrated from the API.
    if (explicitDocumentId) {
      return mergeWorkspaceRevisions({
        ...navigationDraft,
        id: explicitDocumentId,
        screenMode: "edit",
        isSaved: true,
      });
    }

    if (isRestorableNewDocumentDraft(navigationDraft)) {
      return mergeWorkspaceRevisions(navigationDraft);
    }

    if (shouldResumePersistedNewDocumentDraft()) {
      const persistedDraft = readPersistedNewDocumentDraft();
      if (isRestorableNewDocumentDraft(persistedDraft)) {
        return mergeWorkspaceRevisions(persistedDraft);
      }
    }

    const persistedDraft = readPersistedNewDocumentDraft();
    if (persistedDraft) {
      clearNewDocumentDraft();
    }

    if (revisionWorkspaceFallbackRevisions.length > 0) {
      return {
        activeTab: "general",
        screenMode: locState?.documentData?.screenMode === "edit" ? "edit" : "create",
        revisions: revisionWorkspaceFallbackRevisions,
        reviewers: revisionWorkspaceState?.revisionReviewers || [],
        approvers: revisionWorkspaceState?.revisionApprovers || [],
        relationshipDocs: revisionWorkspaceState?.relationshipDocs || [],
        correlatedDocuments: revisionWorkspaceState?.correlatedDocuments || [],
        isSaved: true,
        isWorkflowSaved: true,
      } as NewDocumentDraftSnapshot;
    }

    return null;
  };
  const initialData = getInitialData();
  const screenMode = initialData?.screenMode === "edit" ? "edit" : "create";

  const [activeTab, setActiveTab] = useState<TabType>(initialData?.activeTab || "general");
  const [isSaving, setIsSaving] = useState(false);
  const [isValidationModalOpen, setIsValidationModalOpen] = useState(false);
  const [validationModalMessage, setValidationModalMessage] =
    useState<React.ReactNode>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelActivitySummary, setCancelActivitySummary] = useState("");
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showBackSaveModal, setShowBackSaveModal] = useState(false);
  const [saveAction, setSaveAction] = useState<SaveAction>("save");
  const [isObsoleteModalOpen, setIsObsoleteModalOpen] = useState(false);
  const [isUploadRevisionModalOpen, setIsUploadRevisionModalOpen] =
    useState(false);
  const [canStartInitialAuthoring, setCanStartInitialAuthoring] = useState(false);
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);
  const [isLookupLoading, setIsLookupLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(initialData?.isSaved ?? false);
  const [isWorkflowSaved, setIsWorkflowSaved] = useState(
    initialData?.isWorkflowSaved ?? false,
  );
  const [isRevisionUploaded, setIsRevisionUploaded] = useState(initialData?.isRevisionUploaded ?? false);
  const [uploadedRevisionFile, setUploadedRevisionFile] = useState<File | null>(
    initialData?.revisionFile || null,
  );
  const [documentStatus, setDocumentStatus] = useState<DocumentStatus>(initialData?.status || "Draft");
  // Logic follows the status code; the label is only shown.
  const documentStatusCode = resolveStatusCode(documentStatus);
  const [documentId, setDocumentId] = useState<string | null>(initialData?.id || null);
  // Only the total is needed for the tab badge (limit 1); the tab itself loads and pages its own list.
  const { pagination: controlledCopiesPagination } = useDocumentControlledCopies(documentId ?? undefined, {
    limit: 1,
    enabled: isSaved && Boolean(documentId),
  });
  const [canCancelDocument, setCanCancelDocument] = useState(false);
  const [canObsoleteDocument, setCanObsoleteDocument] = useState(false);
  const [maxRevisionFileSizeMB, setMaxRevisionFileSizeMB] = useState(25);
  const [workflowUsers, setWorkflowUsers] = useState<WorkflowUserOption[]>([]);
  // Co-author display names as returned by the backend (already resolved server-side,
  // via DocumentDetailResponse.coAuthors[].fullName) — used directly for the read-only
  // display instead of re-resolving formData.coAuthors (raw user IDs) against the
  // workflowUsers lookup, which can be empty/stale right after hydration and would
  // otherwise fall back to showing the raw UUID.
  const [coAuthorDisplayItems, setCoAuthorDisplayItems] = useState<{ id: string; fullName: string }[]>([]);
  const searchWorkflowUsers = useCallback(async (query: string) => {
    const results = await securityApi.getEligibleUsers("documents.document.view", query);
    return (results || []).map(toWorkflowUserOption).map(toSelectOption);
  }, []);
  const [businessUnitOptions, setBusinessUnitOptions] = useState<LookupOption[]>([]);
  const [departmentOptions, setDepartmentOptions] = useState<DepartmentLookupOption[]>([]);
  const [documentTypeOptions, setDocumentTypeOptions] = useState<LookupOption[]>([]);
  // The stages the Document Type skips (Document Type > Review, Approval, Training): a ticked stage is left out while the document is made.
  const typeFlagsRef = useRef<Record<string, { skipReview: boolean; skipApproval: boolean; skipTraining: boolean }>>({});
  const [typeFlagsVersion, setTypeFlagsVersion] = useState(0);
  const flagsOfType = (key: string | null | undefined) => typeFlagsRef.current[String(key ?? "").trim().toLowerCase()] ?? { skipReview: false, skipApproval: false, skipTraining: false };
  const [documentTypeLookupOptions, setDocumentTypeLookupOptions] = useState<DocumentTypeLookupOption[]>([]);
  const [subTypeLookupOptions, setSubTypeLookupOptions] = useState<SubTypeLookupOption[]>([]);
  // Subtab states
  const [activeSubtab, setActiveSubtab] = useViewState<SubTabId>("NewDocumentView.activeSubtab", "revisions");
  const [isReviewerModalOpen, setIsReviewerModalOpen] = useState(false);
  const [isApproverModalOpen, setIsApproverModalOpen] = useState(false);
  const [isRelatedModalOpen, setIsRelatedModalOpen] = useState(false);
  const [isCorrelatedModalOpen, setIsCorrelatedModalOpen] = useState(false);
  const [revisions, setRevisions] = useState<Revision[]>(initialData?.revisions || revisionWorkspaceFallbackRevisions || []);
  const [relationshipDocs, setRelationshipDocs] = useState<RelatedDocument[]>(
    initialData?.relationshipDocs || revisionWorkspaceState?.relationshipDocs || [],
  );
  const hasUploadedRevision =
    isRevisionUploaded || Boolean(uploadedRevisionFile) || revisions.length > 0;

  // Auto-generated fields
  const [documentNumber, setDocumentNumber] = useState<string>(initialData?.documentNumber || "");
  const [createdDateTime, setCreatedDateTime] = useState<string>(initialData?.createdDateTime || "");
  const [documentOwner, setDocumentOwner] = useState<string>(
    initialData?.owner ||
      storedUser?.fullName ||
      user?.fullName ||
      storedUser?.username ||
      user?.username ||
      "",
  );

  // Set openedBy immediately with current user fullname
  const [openedBy, setOpenedBy] = useState<string>(
    storedUser?.fullName?.trim() ||
      [storedUser?.firstName, storedUser?.lastName].filter(Boolean).join(" ").trim() ||
      storedUser?.username ||
      "Current User",
  );

  // Reviewers and Approvers state
  const [reviewers, setReviewers] = useState<Reviewer[]>(initialData?.reviewers || revisionWorkspaceState?.revisionReviewers || []);
  const [approvers, setApprovers] = useState<Approver[]>(initialData?.approvers || revisionWorkspaceState?.revisionApprovers || []);
  // The departments the document is distributed to (the Distribution List), besides the department of the document that is always on it. Each head assesses the impact of the document
  // on the training matrix and says whether training is needed (SOP.0003 5.3.1; DEC-TRAINING-2026-11-28): nobody ticks "Requires Training" any more.
  const [distributionIds, setDistributionIds] = useState<string[]>(initialData?.distributionIds || []);

  // File state
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Manual numbering (Document Properties > Numbering): AUTO = the server gives the number, MANUAL = the creator types it.
  const [numberModes, setNumberModes] = useState<{ document: "AUTO" | "MANUAL" }>({ document: "AUTO" });
  const [manualDocumentNumber, setManualDocumentNumber] = useState({ value: "", accepted: false });

  useEffect(() => {
    let mounted = true;
    const loadDocumentSettings = async () => {
      try {
        const documentsConfig = await settingsApi.getDocumentsOperationalConfig();
        if (mounted) {
          setNumberModes((prev) => ({ ...prev, document: documentsConfig?.documentNumberEntryMode === "MANUAL" ? "MANUAL" : "AUTO" }));
        }
        const maxSize = Number(documentsConfig?.maxFileSizeMB);
        if (mounted && Number.isFinite(maxSize) && maxSize > 0) {
          setMaxRevisionFileSizeMB(maxSize);
        }
      } catch (error) {
        console.warn("Failed to load document settings, falling back to default max file size:", error);
      } finally {
        if (mounted) {
          setIsSettingsLoading(false);
        }
      }
    };

    void loadDocumentSettings();
    return () => {
      mounted = false;
    };
  }, []);

  // Document Relationships state
  const [correlatedDocuments, setCorrelatedDocuments] = useState<ParentDocument[]>(initialData?.correlatedDocuments || revisionWorkspaceState?.correlatedDocuments || []);
  const [suggestedDocumentCode, setSuggestedDocumentCode] =
    useState<string>("");

  const [formData, setFormData] = useState({
    ...defaultFormData,
    ...(initialData?.formData || {}),
  });

  // The review cycle of the Document Type is filled into a NEW document when the type is chosen (the Admin sets it in Document Types); the Document Control Officer can change it.
  // A type with no cycle leaves the field empty, and an existing draft keeps the cycle it was saved with.
  const previousTypeRef = useRef(formData.type);
  const autoFilledCycleRef = useRef<number | null>(null);
  useEffect(() => {
    if (previousTypeRef.current === formData.type) return;
    previousTypeRef.current = formData.type;
    if (routeDocumentId) return;
    const months = documentTypeLookupOptions.find((option) => option.value === formData.type)?.periodicReviewCycleMonths;
    if (months) {
      autoFilledCycleRef.current = months;
      setFormData((prev) => ({ ...prev, periodicReviewCycle: months }));
    } else if (autoFilledCycleRef.current !== null) {
      const filled = autoFilledCycleRef.current;
      autoFilledCycleRef.current = null;
      setFormData((prev) => (prev.periodicReviewCycle === filled ? { ...prev, periodicReviewCycle: 0 } : prev));
    }
  }, [formData.type, routeDocumentId, documentTypeLookupOptions]);

  // A controlled document template is not distributed and needs no training: the tab is not offered for it.
  useEffect(() => {
    if (formData.isTemplate && activeTab === "distribution") setActiveTab("general");
  }, [activeTab, formData.isTemplate]);

  const selectedAuthor = resolveWorkflowUser(String(formData.author || ""), workflowUsers);
  // Author-only source upload is assignment-based. Compare persistent user IDs
  // only: display names and configurable role labels are not authorization data.
  const normalizedCurrentUserIds = [
    user?.id,
    storedUser?.id,
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
  const normalizedSelectedAuthorIds = [
    selectedAuthor?.id,
    formData.author,
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
  // Upload Revision is the Author's action, never the DCO's -- canStartInitialAuthoring (really
  // "can edit the Document's draft metadata", documents.document.edit_metadata) used to let any
  // DCO who set up the Document bypass the assigned-Author check below. That contradicted the
  // very error toast this flag also gates ("Only the assigned document author can upload the
  // revision file") -- fixed to a pure identity check against the currently-selected Author.
  const canCurrentUserUploadRevision =
    normalizedCurrentUserIds.some((value) => normalizedSelectedAuthorIds.includes(value));
  const canManageDocumentSetup =
    canConfigureInitialDocumentWorkflow && !isWorkflowSaved;
  const normalizedSelectedCoAuthors = Array.from(
    new Set(
      (formData.coAuthors || [])
        .flatMap((value) => {
          const matchedUser = resolveWorkflowUser(String(value), workflowUsers);
          return [
            matchedUser?.id,
            matchedUser?.username,
            matchedUser?.fullName,
            value,
          ];
        })
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  const excludedWorkflowUserIds = useMemo(
    () => collectExcludedWorkflowParticipantIds(workflowUsers, [formData.author, ...(formData.coAuthors || [])]),
    [workflowUsers, formData.author, formData.coAuthors],
  );
  const isWorkflowContributor = normalizedCurrentUserIds.some((value) =>
    normalizedSelectedAuthorIds.includes(value) || normalizedSelectedCoAuthors.includes(value),
  );
  const isContributorReadOnly = !canAdministerDocumentWorkspace && isWorkflowContributor;
  const [lastSavedPayload, setLastSavedPayload] = useState<any>(null);

  const [auditTrailRows, setAuditTrailRows] = useState<any[]>([]);

  /** The departments ticked besides the department of the document (the server puts the department of the document on the list itself). */
  const distributionWithoutOwner = () => {
    const owner = resolveLookupValue(formData.department, departmentOptions);
    return distributionIds.filter((id) => id !== owner);
  };

  const getPayload = () => {
    const normalizedDocumentType = resolveLookupValue(formData.type, documentTypeLookupOptions);
    const normalizedBusinessUnit = resolveLookupValue(formData.businessUnit, businessUnitOptions);
    const normalizedDepartment = resolveLookupValue(formData.department, departmentOptions);
    const normalizedAuthor = resolveWorkflowUser(formData.author, workflowUsers)?.id || formData.author;
    const normalizedCoAuthorIds = Array.from(
      new Set(
        formData.coAuthors
          .map((value) => resolveWorkflowUser(String(value), workflowUsers)?.id || String(value))
          .filter(Boolean),
      ),
    );
    const selectedDepartmentLabel = resolveLookupLabel(normalizedDepartment, departmentOptions);
    const selectedKnowledgeBase =
      resolveLookupLabel(String(formData.knowledgeBase || ""), departmentOptions) ||
      selectedDepartmentLabel ||
      String(formData.knowledgeBase || "").trim();
    return {
      documentName: formData.documentName.trim(),
      titleLocalLanguage: formData.titleLocalLanguage.trim() || undefined,
      documentType: normalizedDocumentType || formData.type,
      author: normalizedAuthor,
      businessUnit: normalizedBusinessUnit || formData.businessUnit,
      department: normalizedDepartment || formData.department,
      knowledgeBase: selectedKnowledgeBase || undefined,
      // Deliberately never `|| undefined` here: the backend treats an OMITTED subType as "leave
      // unchanged" but an explicit "" as "clear it to None" (DocumentService#applyDraftFields).
      // Since this form always has an opinion about Sub-Type (it's a real field on this screen,
      // not an optional partial-update field), always send it -- including "" -- or picking "--
      // None --" and saving silently left the previous Sub-Type in place server-side.
      subType: formData.subType.trim(),
      periodicReviewCycle: formData.periodicReviewCycle || undefined,
      periodicReviewNotification: formData.periodicReviewNotification || undefined,
      language: formData.language || undefined,
      reviewDate: formData.reviewDate.trim() || undefined,
      distributionDepartmentIds: formData.isTemplate || skipsTraining ? [] : canEditDistribution ? distributionWithoutOwner() : undefined,
      description: formData.description.trim() || undefined,
      isTemplate: formData.isTemplate,
      coAuthorIds: normalizedCoAuthorIds,
      reviewerUserIds: reviewRequirement === "NONE" ? [] : reviewers.map((reviewer) => String(reviewer.id)).filter(Boolean),
      approverUserIds: skipsApproval ? [] : approvers.map((approver) => String(approver.id)).filter(Boolean),
      relatedDocumentIds: relationshipDocs.map((doc) => String(doc.id)).filter(Boolean),
      correlatedDocumentIds: correlatedDocuments.map((doc) => String(doc.id)).filter(Boolean),
    };
  };

  const isPayloadEqual = (p1: any, p2: any) => {
    if (!p1 || !p2) return false;
    
    const arrayEqual = (a1: any[], a2: any[]) => {
      if (a1.length !== a2.length) return false;
      const sorted1 = [...a1].sort();
      const sorted2 = [...a2].sort();
      return sorted1.every((val, index) => val === sorted2[index]);
    };

    return (
      (p1.documentName || "") === (p2.documentName || "") &&
      (p1.titleLocalLanguage || "") === (p2.titleLocalLanguage || "") &&
      (p1.documentType || "") === (p2.documentType || "") &&
      (p1.author || "") === (p2.author || "") &&
      (p1.businessUnit || "") === (p2.businessUnit || "") &&
      (p1.department || "") === (p2.department || "") &&
      (p1.knowledgeBase || "") === (p2.knowledgeBase || "") &&
      (p1.subType || "") === (p2.subType || "") &&
      Number(p1.periodicReviewCycle || 0) === Number(p2.periodicReviewCycle || 0) &&
      Number(p1.periodicReviewNotification || 0) === Number(p2.periodicReviewNotification || 0) &&
      (p1.language || "") === (p2.language || "") &&
      (p1.reviewDate || "") === (p2.reviewDate || "") &&
      arrayEqual(p1.distributionDepartmentIds || [], p2.distributionDepartmentIds || []) &&
      (p1.description || "") === (p2.description || "") &&
      Boolean(p1.isTemplate) === Boolean(p2.isTemplate) &&
      arrayEqual(p1.coAuthorIds || [], p2.coAuthorIds || []) &&
      arrayEqual(p1.reviewerUserIds || [], p2.reviewerUserIds || []) &&
      arrayEqual(p1.approverUserIds || [], p2.approverUserIds || []) &&
      arrayEqual(p1.relatedDocumentIds || [], p2.relatedDocumentIds || []) &&
      arrayEqual(p1.correlatedDocumentIds || [], p2.correlatedDocumentIds || [])
    );
  };

  const getDisplayLabel = (options: LookupOption[], value?: string) =>
    options.find((option) => option.value === value || option.label === value)?.label ||
    (value ? value : "—");

  const getUserDisplayName = (id?: string) => {
    const matched = resolveWorkflowUser(String(id || ""), workflowUsers);
    return matched?.fullName || (id ? id : "—");
  };

  // Diff between the last-saved General/Training values and the current in-progress edits,
  // shown to the user for before/after confirmation when they click Save after Next Step.
  const buildSaveChangeSummary = (): { label: string; before: string; after: string }[] => {
    if (!lastSavedPayload) return [];
    const current = getPayload();
    const rows: { label: string; before: string; after: string }[] = [];
    const push = (
      label: string,
      beforeRaw: unknown,
      afterRaw: unknown,
      formatter: (value: unknown) => string = (value) =>
        value === undefined || value === null || value === "" ? "—" : String(value),
    ) => {
      const beforeStr = formatter(beforeRaw);
      const afterStr = formatter(afterRaw);
      if (beforeStr !== afterStr) {
        rows.push({ label, before: beforeStr, after: afterStr });
      }
    };

    push("Document Name", lastSavedPayload.documentName, current.documentName);
    push("Title in Local Language", lastSavedPayload.titleLocalLanguage, current.titleLocalLanguage);
    push("Document Type", lastSavedPayload.documentType, current.documentType, (v) =>
      // Must resolve through resolveLookupValue first (same fuzzy "SOP - Standard Operating
      // Procedure" vs "Standard Operating Procedure" matching getPayload() uses via
      // matchesDocumentTypeLabel), or a value captured before/after a hydration round-trip can
      // end up compared in two different raw representations of the exact same type -- showing
      // a false "changed" diff for a field the user never touched.
      getDisplayLabel(documentTypeOptions, resolveLookupValue(String(v ?? ""), documentTypeLookupOptions)),
    );
    push("Author", lastSavedPayload.author, current.author, (v) => getUserDisplayName(v as string));
    push("Business Unit", lastSavedPayload.businessUnit, current.businessUnit, (v) =>
      getDisplayLabel(businessUnitOptions, resolveLookupValue(String(v ?? ""), businessUnitOptions)),
    );
    push("Department", lastSavedPayload.department, current.department, (v) =>
      getDisplayLabel(departmentOptions, resolveLookupValue(String(v ?? ""), departmentOptions)),
    );
    push("Sub-Type", lastSavedPayload.subType, current.subType);
    push("Periodic Review Cycle (Months)", lastSavedPayload.periodicReviewCycle, current.periodicReviewCycle);
    push(
      "Periodic Review Notification (Days)",
      lastSavedPayload.periodicReviewNotification,
      current.periodicReviewNotification,
    );
    push("Language", lastSavedPayload.language, current.language);
    push("Description", lastSavedPayload.description, current.description);
    push("Is Template?", lastSavedPayload.isTemplate, current.isTemplate, (v) => (v ? "Yes" : "No"));
    push("Distribution List", lastSavedPayload.distributionDepartmentIds, current.distributionDepartmentIds, (v) => `${((v as string[] | undefined) ?? []).length} ${tr("department(s) besides the department of the document")}`);

    return rows;
  };

  useEffect(() => {
    if (isSaved && workflowUsers.length > 0 && !lastSavedPayload && formData.documentName) {
      setLastSavedPayload(getPayload());
    }
  }, [isSaved, workflowUsers, formData, lastSavedPayload]);

  useEffect(() => {
    const excludedIds = new Set(excludedWorkflowUserIds);
    if (excludedIds.size === 0) {
      return;
    }

    const normalizeId = (value: string | number | null | undefined) => String(value || "").trim().toLowerCase();
    const removeExcludedReviewers = (items: Reviewer[]) => {
      const filtered = items.filter((item) => !excludedIds.has(normalizeId(item.id)));
      if (filtered.length === items.length) {
        return items;
      }
      return filtered.map((item, index) => ({ ...item, order: index + 1 }));
    };
    const removeExcludedApprovers = (items: Approver[]) => {
      const filtered = items.filter((item) => !excludedIds.has(normalizeId(item.id)));
      return filtered.length === items.length ? items : filtered;
    };

    setFormData((prev) => {
      const authorMatch = resolveWorkflowUser(String(prev.author || ""), workflowUsers);
      const authorId = normalizeId(authorMatch?.id || prev.author);
      const coAuthorValues = (prev.coAuthors || []).filter((value) => normalizeId(value) !== authorId);
      if (coAuthorValues.length === prev.coAuthors.length) {
        return prev;
      }
      return {
        ...prev,
        coAuthors: coAuthorValues,
      };
    });

    setReviewers((prev) => removeExcludedReviewers(prev));
    setApprovers((prev) => removeExcludedApprovers(prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [excludedWorkflowUserIds, workflowUsers]);

  useEffect(() => {
    const handleSessionSaveRequest = () => {
      persistNewDocumentDraft({
        activeTab,
        activeSubtab,
        screenMode,
        id: documentId,
        documentNumber,
        createdDateTime,
        owner: documentOwner,
        openedBy,
        isSaved,
        isWorkflowSaved,
        isRevisionUploaded,
        status: documentStatus,
        formData,
        distributionIds,
        reviewers,
        approvers,
        relationshipDocs,
        correlatedDocuments,
        revisions,
      });
    };

    window.addEventListener(SESSION_SAVE_REQUEST_EVENT, handleSessionSaveRequest);

    if (!documentId || !isSaved) {
      // Keep listening for session save requests even before first save.
    }

    persistNewDocumentDraft({
      activeTab,
      activeSubtab,
      screenMode,
      id: documentId,
      documentNumber,
      createdDateTime,
      owner: documentOwner,
      openedBy,
      isSaved,
      isWorkflowSaved,
      isRevisionUploaded,
      status: documentStatus,
      formData,
      distributionIds,
      reviewers,
      approvers,
      relationshipDocs,
      correlatedDocuments,
      revisions,
    });
    return () => {
      window.removeEventListener(SESSION_SAVE_REQUEST_EVENT, handleSessionSaveRequest);
    };
  }, [
    activeTab,
    activeSubtab,
    approvers,
    correlatedDocuments,
    createdDateTime,
    documentId,
    documentNumber,
    documentOwner,
    documentStatus,
    formData,
    isRevisionUploaded,
    isWorkflowSaved,
    isSaved,
    openedBy,
    relationshipDocs,
    reviewers,
    revisions,
    distributionIds,
  ]);

  useEffect(() => {
    let mounted = true;

    const loadAuditTrail = async () => {
      if (!documentId || !isSaved) {
        setAuditTrailRows([]);
        return;
      }

      try {
        const response = await auditTrailApi.getByEntity("Document", documentId);
        if (!mounted) return;
        const rows = Array.isArray(response) ? response : (response as any)?.data || [];
        setAuditTrailRows(rows);
      } catch {
        if (!mounted) return;
        setAuditTrailRows([]);
      }
    };

    void loadAuditTrail();

    return () => {
      mounted = false;
    };
  }, [documentId, isSaved]);

  const applyDocumentDetail = async (detail: DocumentDetailResponse, fallbackId?: string) => {
    const resolvedAuthor = resolveWorkflowUser(detail.author || "", workflowUsers);
    const resolvedBusinessUnit = resolveLookupValue(detail.businessUnit || "", businessUnitOptions);
    const resolvedDepartment = resolveLookupValue(detail.department || "", departmentOptions);
    const resolvedDocumentType = documentTypeLookupOptions.find(
      (item) =>
        item.value === detail.type ||
        item.label === detail.type ||
        item.shortCode === detail.type,
    )?.value || resolveLookupValue(detail.type || "", documentTypeOptions);

    setDocumentId(detail.id);
    setDocumentNumber(detail.documentNumber || "");
    setCreatedDateTime(detail.created || "");
    setDocumentOwner(detail.owner || "");
    setDocumentStatus(mapDocumentStatusToLocal(detail.status, detail.statusInfo));
    setOpenedBy(detail.openedBy || "");
    // Cancel/Obsolete/editInitialDraft capabilities are NOT fields on DocumentDetailResponse --
    // they must be fetched from the dedicated capability endpoint (same one DetailDocumentView
    // uses), which evaluates permission + document/revision state + lifecycle policy server-side.
    // The server remains authoritative; do not restore client-side permission inference if this
    // request fails.
    if (detail.id) {
      void securityApi
        .getResourceCapabilities("DOCUMENT_MASTER", detail.id)
        .then((capabilities: ResourceCapabilities) => {
          setCanCancelDocument(Boolean(capabilities.actions.cancel?.allowed));
          setCanObsoleteDocument(Boolean(capabilities.actions.obsolete?.allowed));
          setCanStartInitialAuthoring(Boolean(capabilities.actions.editInitialDraft?.allowed));
        })
        .catch(() => {
          setCanCancelDocument(false);
          setCanObsoleteDocument(false);
          setCanStartInitialAuthoring(false);
        });
    }
    setServerReviewRequirement(detail.reviewRequirement ?? null);
    setIsSaved(true);
    setIsWorkflowSaved(
      (detail.reviewRequirement === "NONE" || flagsOfType(detail.type).skipReview || detail.reviewRequirement === "OPTIONAL" || Boolean(detail.reviewers?.length)) && (flagsOfType(detail.type).skipApproval || Boolean(detail.approvers?.length)),
    );
    setFormData((prev) => ({
      ...prev,
      documentName: detail.documentName || "",
      titleLocalLanguage: detail.titleLocalLanguage || "",
      type: (resolvedDocumentType || detail.type || ""),
      author: resolvedAuthor?.id || detail.author || "",
      coAuthors: detail.coAuthors?.map((item) => item.id).filter(Boolean) || [],
      businessUnit: resolvedBusinessUnit || detail.businessUnit || "",
      department: resolvedDepartment || detail.department || "",
      knowledgeBase:
        resolveLookupLabel(detail.knowledgeBase || "", departmentOptions) ||
        resolveLookupLabel(resolvedDepartment || detail.department || "", departmentOptions) ||
        detail.knowledgeBase ||
        "",
      subType: detail.subType || "",
      periodicReviewCycle:
        detail.periodicReviewCycle ?? prev.periodicReviewCycle,
      periodicReviewNotification:
        detail.periodicReviewNotification ?? prev.periodicReviewNotification,
      language: detail.language || "English",
      reviewDate: detail.reviewDate || "",
      description: detail.description || "",
      isTemplate: Boolean(detail.isTemplate),
    }));
    setCoAuthorDisplayItems(
      (detail.coAuthors || [])
        .filter((item) => item.id)
        .map((item) => ({ id: item.id as string, fullName: item.fullName || item.username || (item.id as string) })),
    );
    setReviewers(
      (detail.reviewers || []).map((item, index) => ({
        id: item.id,
        fullName: item.fullName,
        username: item.username,
        position: item.position,
        email: item.email,
        department: item.department,
        order: item.sequenceOrder ?? index + 1,
      })),
    );
    setApprovers(
      (detail.approvers || []).map((item) => ({
        id: item.id,
        fullName: item.fullName,
        username: item.username,
        position: item.position,
        email: item.email,
        department: item.department,
      })),
    );
    setRelationshipDocs((detail.relatedDocuments || []).map(mapRelationDocument));
    setCorrelatedDocuments((detail.correlatedDocuments || []).map(mapRelationDocument));
    let revisionSummaries = detail.revisions || [];
    if (revisionSummaries.length === 0) {
      try {
        const directRevisions = await documentApi.getDocumentVersions(detail.id || fallbackId || "");
        if (Array.isArray(directRevisions) && directRevisions.length > 0) {
          revisionSummaries = directRevisions;
        }
      } catch (error) {
        if (import.meta.env.DEV) {
          console.error("Failed to load document revisions directly", error);
        }
      }
    }

    const hydratedRevisions = revisionSummaries.map(mapRevisionSummaryToLocal);
    setRevisions((current) => {
      if (hydratedRevisions.length > 0) {
        return hydratedRevisions;
      }
      if (current.length > 0) {
        return current;
      }
      return revisionWorkspaceFallbackRevisions;
    });
    const detailPayload = {
      documentName: detail.documentName || "",
      titleLocalLanguage: detail.titleLocalLanguage || undefined,
      documentType: resolvedDocumentType || detail.type || "",
      author: resolvedAuthor?.id || detail.author || "",
      businessUnit: resolvedBusinessUnit || detail.businessUnit || "",
      department: resolvedDepartment || detail.department || "",
      knowledgeBase: detail.knowledgeBase || undefined,
      subType: detail.subType || undefined,
      periodicReviewCycle: detail.periodicReviewCycle || undefined,
      periodicReviewNotification: detail.periodicReviewNotification || undefined,
      language: detail.language || undefined,
      reviewDate: detail.reviewDate || undefined,
      description: detail.description || "",
      isTemplate: Boolean(detail.isTemplate),
      coAuthorIds: detail.coAuthors?.map((item) => item.id).filter(Boolean) || [],
      reviewerUserIds: detail.reviewers?.map((item) => String(item.id)).filter(Boolean) || [],
      approverUserIds: detail.approvers?.map((item) => String(item.id)).filter(Boolean) || [],
      relatedDocumentIds: detail.relatedDocuments?.map((doc) => String(doc.id)).filter(Boolean) || [],
      correlatedDocumentIds: detail.correlatedDocuments?.map((doc) => String(doc.id)).filter(Boolean) || [],
    };
    // The Distribution List the server holds (the department of the document is always on it and is not part of what the person ticks).
    let savedDistribution: string[] = [];
    if (detail.id && !detail.isTemplate) {
      try {
        const list = await distributionApi.forDocument(detail.id);
        savedDistribution = list.lines.map((line) => line.departmentId).filter((id) => id !== list.departmentId);
      } catch {
        // the tab shows the problem when it is opened
      }
    }
    setDistributionIds(savedDistribution);
    (detailPayload as Record<string, unknown>).distributionDepartmentIds = detail.isTemplate ? [] : savedDistribution;
    setLastSavedPayload(detailPayload);
  };

  // logView=true (the default, used on genuine page-open) hits the endpoint that records a
  // VIEW audit entry and marks the document opened; refreshes after an action (save, upload,
  // obsolete, ...) should pass false to avoid flooding the audit trail with non-view events.
  // TBR-DOC-018: on a 403/409/410 from a Document lifecycle mutation, immediately refetch Document
  // detail (which also refreshes the Revision summary and lifecycle capabilities, via
  // applyDocumentDetail/hydrateDocumentFromBackend below) rather than leaving stale state on
  // screen -- mirrors the pattern already used by ControlledCopiesView.tsx.
  const getHttpStatus = (error: unknown): number | null => {
    const candidate = error as any;
    return candidate?.response?.status || candidate?.status || candidate?.response?.data?.status || null;
  };

  // The page that opened this one hands over a snapshot of the document in the browser history (router state). A reload of the page, for example after the
  // application was rebuilt, reads that snapshot again instead of asking the server, so it must follow what the server has: every time the document is read
  // from the server, the snapshot is replaced by it. Without this a document saved successfully came back, after a reload, as it was when it was opened.
  const refreshReloadSnapshot = (detail: DocumentDetailResponse) => {
    const state = (location.state ?? null) as Record<string, unknown> | null;
    if (!state || (!state.preloadedDocumentDetail && !state.documentData)) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: { ...state, preloadedDocumentDetail: detail, documentData: undefined } });
  };

  const hydrateDocumentFromBackend = async (id: string, logView: boolean = true) => {
    const detail = logView
      ? await documentApi.getDocumentById(id)
      : await documentApi.getDocumentDetailSnapshot(id);
    await applyDocumentDetail(detail, id);
    refreshReloadSnapshot(detail);
  };

  useEffect(() => {
    let mounted = true;

    const loadLookups = async () => {
      setIsLookupLoading(true);
      try {
        const [eligibleUsers, businessUnits, departments, documentTypes, subTypes] = await Promise.all([
          securityApi.getEligibleUsers("documents.document.view"),
          dictionaryApi.getBusinessUnits(),
          dictionaryApi.getDepartments(),
          dictionaryApi.getDocumentTypes(),
          dictionaryApi.getSubTypes(),
        ]);

        if (!mounted) return;

        const businessUnitIdByName = new Map(
          (businessUnits || [])
            .filter((item) => item.isActive)
            .map((item) => [String(item.name).trim(), item.id]),
        );

        setWorkflowUsers((eligibleUsers || []).map(toWorkflowUserOption));
        setBusinessUnitOptions(
          (businessUnits || [])
            .filter((item) => item.isActive)
            .map((item) => ({ raw: true, label: item.name, value: item.id }))
        );
        setDepartmentOptions(
          (departments || [])
            .filter((item) => item.isActive)
            .map((item) => ({
              raw: true, label: item.name,
              value: item.id,
              businessUnit: businessUnitIdByName.get(String(item.businessUnit).trim()) || String(item.businessUnit || ""),
            }))
        );
        const flagsByKey: Record<string, { skipReview: boolean; skipApproval: boolean; skipTraining: boolean }> = {};
        for (const item of documentTypes || []) {
          const flags = { skipReview: Boolean(item.skipReview), skipApproval: Boolean(item.skipApproval), skipTraining: Boolean(item.skipTraining) };
          for (const key of [item.id, item.name, item.shortCode, formatDocumentTypeLookupLabel(item.shortCode, item.name)]) flagsByKey[String(key ?? "").trim().toLowerCase()] = flags;
        }
        typeFlagsRef.current = flagsByKey;
        setTypeFlagsVersion((v) => v + 1);
        setDocumentTypeOptions(
          (documentTypes || [])
            .filter((item) => item.isActive)
            .map((item) => ({ label: formatDocumentTypeLookupLabel(item.shortCode, item.name), value: item.id }))
        );
        setDocumentTypeLookupOptions(
          (documentTypes || [])
            .filter((item) => item.isActive)
            .map((item) => ({ label: formatDocumentTypeLookupLabel(item.shortCode, item.name), value: item.id, shortCode: item.shortCode, periodicReviewCycleMonths: item.periodicReviewCycleMonths ?? null }))
        );
        setSubTypeLookupOptions(
          (subTypes || [])
            .filter((item) => item.isActive)
            .map((item) => ({
              raw: true, label: item.name,
              value: item.name,
              documentTypeId: item.documentTypeId,
              documentType: item.documentType,
            }))
        );

        const initialId = routeDocumentId || initialData?.id || locationState?.documentData?.id || preloadedDocumentDetail?.id || documentId;
        const canUsePreloadedDetail =
          Boolean(preloadedDocumentDetail) &&
          String(preloadedDocumentDetail?.id || "") === String(initialId || "");

        if (canUsePreloadedDetail && preloadedDocumentDetail) {
          await applyDocumentDetail(preloadedDocumentDetail, initialId || undefined);
        } else if (initialId) {
          await hydrateDocumentFromBackend(initialId);
        }
      } catch (error) {
        console.error("Failed to load document creation data", error);
      } finally {
        if (mounted) {
          setIsLookupLoading(false);
        }
      }
    };

    void loadLookups();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (workflowUsers.length === 0) {
      return;
    }

    setFormData((prev) => {
      const authorUser = resolveWorkflowUser(String(prev.author || ""), workflowUsers);
      const normalizedAuthor = authorUser?.id || String(prev.author || "");
      const normalizedCoAuthors = normalizeCoAuthorValues(prev.coAuthors || [], workflowUsers);
      const normalizedDocumentType = resolveLookupValue(String(prev.type || ""), documentTypeLookupOptions);
      const normalizedBusinessUnit = resolveLookupValue(String(prev.businessUnit || ""), businessUnitOptions);
      const normalizedDepartment = resolveLookupValue(String(prev.department || ""), departmentOptions);
      const filteredCoAuthors = normalizedCoAuthors.filter((value) => String(value) !== normalizedAuthor);
      const normalizedKnowledgeBase =
        resolveLookupLabel(String(prev.knowledgeBase || ""), departmentOptions) ||
        resolveLookupLabel(normalizedDepartment, departmentOptions) ||
        "";

      const sameLength = filteredCoAuthors.length === (prev.coAuthors || []).length;
      const sameValues =
        sameLength &&
        filteredCoAuthors.every((value, index) => String(value) === String(prev.coAuthors?.[index] ?? ""));

      const normalizedFieldsUnchanged =
        String(prev.author || "") === normalizedAuthor &&
        String(prev.type || "") === normalizedDocumentType &&
        String(prev.businessUnit || "") === normalizedBusinessUnit &&
        String(prev.department || "") === normalizedDepartment &&
        String(prev.knowledgeBase || "") === normalizedKnowledgeBase;

      if (sameValues && normalizedFieldsUnchanged) {
        return prev;
      }

      return {
        ...prev,
        author: normalizedAuthor,
        type: normalizedDocumentType,
        businessUnit: normalizedBusinessUnit,
        department: normalizedDepartment,
        knowledgeBase: normalizedKnowledgeBase,
        coAuthors: filteredCoAuthors,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowUsers, businessUnitOptions, departmentOptions, documentTypeLookupOptions, formData.author]);

  const subTypeOptionsForSelectedDocumentType = useMemo(() => {
    const normalizedDocumentType = resolveLookupValue(String(formData.type || ""), documentTypeLookupOptions);
    const allowedOptions = subTypeLookupOptions.filter((item) => {
      if (!normalizedDocumentType) return true;
      return String(item.documentTypeId) === normalizedDocumentType;
    });
    const mapped = allowedOptions.map((item) => ({ raw: true, label: item.label, value: item.value }));
    const currentValue = String(formData.subType || "").trim();
    if (!currentValue || mapped.some((option) => option.value === currentValue || option.label === currentValue)) {
      return [{ label: tr("— No Sub-Type —"), value: "" }, ...mapped];
    }
    return [{ label: tr("— No Sub-Type —"), value: "" }, ...mapped, { label: currentValue, value: currentValue }];
  }, [documentTypeLookupOptions, formData.subType, formData.type, subTypeLookupOptions, getCatalogLanguage()]);

  // Document policy comes from the server, never from its classification Sub-Type.
  const [serverReviewRequirement, setServerReviewRequirement] = useState<
    "NONE" | "REQUIRED" | "OPTIONAL" | null
  >(null);
  void typeFlagsVersion;
  const typeFlags = flagsOfType(formData.type);
  const skipsApproval = typeFlags.skipApproval;
  const skipsTraining = typeFlags.skipTraining;
  const reviewRequirement = typeFlags.skipReview ? "NONE" : serverReviewRequirement ?? (documentId ? "REQUIRED" : "OPTIONAL");

  useEffect(() => {
    // Only the persisted legacy document policy can forbid reviewer assignments.
    if (reviewRequirement === "NONE" && reviewers.length > 0) {
      setReviewers([]);
    }
  }, [reviewRequirement, reviewers.length]);

  useEffect(() => {
    if (!formData.subType) return;
    const normalizedDocumentType = resolveLookupValue(String(formData.type || ""), documentTypeLookupOptions);
    const isValid = subTypeLookupOptions.some((item) => {
      if (normalizedDocumentType && String(item.documentTypeId) !== normalizedDocumentType) return false;
      return item.value === formData.subType || item.label === formData.subType;
    });
    if (!isValid) {
      setFormData((prev) => ({
        ...prev,
        subType: "",
      }));
    }
  }, [documentTypeLookupOptions, formData.subType, formData.type, subTypeLookupOptions]);

  // Calculate current step index based on document status
  // Document starts in Draft and requires workflow completion to move to Active
  const documentSteps = useWorkflowSteps().document;
  const currentStepIndex = useMemo(() => {
    const index = documentSteps.findIndex((step) => step.code === documentStatusCode);
    return index >= 0 ? index : 0;
  }, [documentSteps, documentStatusCode]);

  const missingRequiredFields = useMemo(() => {
    const missing: string[] = [];
    if (!String(formData.documentName || "").trim()) missing.push("Document Name");
    if (!String(formData.type || "").trim()) missing.push("Document Type");
    if (!formData.author || formData.author.length === 0)
      missing.push("Authors");
    if (!String(formData.businessUnit || "").trim()) missing.push("Business Unit");
    if (!String(formData.department || "").trim()) missing.push("Department");
    if (!String(formData.description || "").trim()) missing.push("Description");
    if (
      !Number.isFinite(formData.periodicReviewCycle) ||
      formData.periodicReviewCycle <= 0
    ) {
      missing.push("Periodic Review Cycle (Months)");
    }
    if (
      !Number.isFinite(formData.periodicReviewNotification) ||
      formData.periodicReviewNotification <= 0
    ) {
      missing.push("Periodic Review Notification (Days)");
    }
    // a document being created: the person must tick at least one department of the Distribution List (nothing is ticked beforehand); a saved document keeps its list
    if (!documentId && canEditDistribution && !formData.isTemplate && !skipsTraining && distributionIds.length === 0) missing.push("Distribution List");
    return missing;
  }, [
    canEditDistribution,
    documentId,
    distributionIds,
    skipsTraining,
    formData.documentName,
    formData.type,
    formData.author,
    formData.businessUnit,
    formData.department,
    formData.description,
    formData.periodicReviewCycle,
    formData.periodicReviewNotification,
    formData.isTemplate,
  ]);

  const canProceedNextStep =
    documentStatusCode !== "OBSOLETED" &&
    !isSaving &&
    missingRequiredFields.length === 0;

  // Once the document exists, Save just persists edits to General/Training info (and any
  // other field already on this form) — it isn't a workflow-submission action, so it must
  // not require Reviewers/Approvers to already be assigned (those have their own dedicated
  // buttons/flow and are independent of editing the document's own metadata).
  const canSaveDocument = canProceedNextStep;

  const isDirty = useMemo(() => {
    // An assigned Author may enter this workspace solely to upload the first
    // revision source. The document metadata is read-only for that user, so a
    // hydration/display normalization must never be treated as an editable
    // draft change (or cause Back to call the metadata-update endpoint).
    if (isContributorReadOnly) return false;
    if (!isSaved) return true;
    if (!lastSavedPayload) return false;
    const currentPayload = getPayload();
    return !isPayloadEqual(currentPayload, lastSavedPayload);
  }, [
    isSaved,
    lastSavedPayload,
    formData,
    reviewers,
    approvers,
    relationshipDocs,
    correlatedDocuments,
    isContributorReadOnly,
  ]);

  const revisionsForDisplay = useMemo(() => revisions, [revisions]);
  // TBR-DOC-017: the server capability (canObsoleteDocument, from getResourceCapabilities) is now
  // the sole authoritative source for Obsolete availability -- no client-side re-derivation of the
  // ACTIVE + has-EFFECTIVE-revision + no-revision-in-progress preconditions. This matches
  // DetailDocumentView.tsx, which already deferred purely to the server capability. The
  // documentLifecycleActions.ts helper (canObsoleteDocumentWithRevisionHistory) is intentionally
  // NOT deleted -- it remains available for other call sites outside this change's scope.
  const canObsoleteCurrentDocument = canObsoleteDocument;
  const selectedDocumentTypeShortCode = useMemo(() => {
    const matched = documentTypeLookupOptions.find(
      (item) => item.value === formData.type || item.label === formData.type,
    );
    return matched?.shortCode || "";
  }, [documentTypeLookupOptions, formData.type]);

  const handleCancel = () => {
    if (!isSaved) {
      clearNewDocumentDraft();
      navigateTo(ROUTES.DOCUMENTS.ALL);
      return;
    }

    setIsCancelModalOpen(true);
  };

  const handleCancelConfirm = async () => {
    if (!documentId) {
      return;
    }

    setIsSaving(true);
    try {
      try {
        await documentApi.cancelDocument(documentId, cancelActivitySummary.trim());
      } catch (error) {
        const status = typeof error === "object" && error !== null
          ? (error as { response?: { status?: number } }).response?.status
          : undefined;
        if (status !== 404) {
          throw error;
        }
        await documentApi.cancelDocumentCompat(documentId, cancelActivitySummary.trim());
      }
      clearNewDocumentDraft();
      setIsCancelModalOpen(false);
      await hydrateDocumentFromBackend(documentId, false);
      setIsSaved(true);
      setCancelActivitySummary("");
      showToast({
        type: "success",
        title: tr("Document Cancelled"),
        message: tr("The document has been moved to Closed - Cancelled status."),
        duration: 3000,
      });
      navigateTo(ROUTES.DOCUMENTS.ALL);
    } catch (error) {
      console.error("Error cancelling document:", error);
      if (documentId && [403, 409, 410].includes(getHttpStatus(error) as number)) {
        await hydrateDocumentFromBackend(documentId, false);
      }
      const message = extractApiMessage(error, "Unable to cancel the document.");
      showToast({
        type: "error",
        title: tr("Cancel failed"),
        message,
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDraft = (action: SaveAction) => {
    setSaveAction(action);
    setShowSaveModal(true);
  };

  const markWorkflowDirty = () => {
    if (isWorkflowSaved) {
      setIsWorkflowSaved(false);
    }
  };

  const performSaveDraft = async (action: SaveAction): Promise<boolean> => {
    // Uploading an initial revision is an Author assignment action. Updating
    // Document Master metadata remains a workspace-management action. Guard
    // this client path as well as the server so navigation can never surface
    // a misleading workflow-authorization error to an assigned Author.
    if (documentId && !canAdministerDocumentWorkspace) {
      showToast({
        type: "warning",
        title: tr("Document metadata is read-only"),
        message: tr("Only a user with document workspace management permission can save Document Master metadata."),
        duration: 3500,
      });
      return false;
    }
    // Typed numbers (manual numbering): the server checks them again, but a number the screen already knows is refused is not sent.
    const typesDocumentNumber = !documentId && numberModes.document === "MANUAL";
    if (typesDocumentNumber && !manualDocumentNumber.accepted) {
      setShowSaveModal(false);
      setActiveTab("general");
      showToast({
        type: "warning",
        title: tr("Document Number"),
        message: tr("Enter a valid Document Number that is not already used before saving."),
        duration: 4000,
      });
      return false;
    }
    if (action === "save") {
      setShowSaveModal(false);
    }
    setIsSaving(true);
    try {
      const normalizedDocumentType = resolveLookupValue(formData.type, documentTypeLookupOptions);
      const normalizedBusinessUnit = resolveLookupValue(formData.businessUnit, businessUnitOptions);
      const normalizedDepartment = resolveLookupValue(formData.department, departmentOptions);
      const normalizedAuthor = resolveWorkflowUser(formData.author, workflowUsers)?.id || formData.author;
      const normalizedCoAuthorIds = Array.from(
        new Set(
          formData.coAuthors
            .map((value) => resolveWorkflowUser(String(value), workflowUsers)?.id || String(value))
            .filter(Boolean),
        ),
      );
      const selectedDepartmentLabel = resolveLookupLabel(normalizedDepartment, departmentOptions);
      const selectedKnowledgeBase =
        resolveLookupLabel(String(formData.knowledgeBase || ""), departmentOptions) ||
        selectedDepartmentLabel ||
        String(formData.knowledgeBase || "").trim();
      const includeWorkflowAssignments = action !== "next-step";
      const payload = {
        documentName: formData.documentName.trim(),
        titleLocalLanguage: formData.titleLocalLanguage.trim() || undefined,
        documentType: normalizedDocumentType || formData.type,
        author: normalizedAuthor,
        businessUnit: normalizedBusinessUnit || formData.businessUnit,
        department: normalizedDepartment || formData.department,
        knowledgeBase: selectedKnowledgeBase || undefined,
        // Deliberately never `|| undefined` here: the backend treats an OMITTED subType as "leave
      // unchanged" but an explicit "" as "clear it to None" (DocumentService#applyDraftFields).
      // Since this form always has an opinion about Sub-Type (it's a real field on this screen,
      // not an optional partial-update field), always send it -- including "" -- or picking "--
      // None --" and saving silently left the previous Sub-Type in place server-side.
      subType: formData.subType.trim(),
        periodicReviewCycle: formData.periodicReviewCycle || undefined,
        periodicReviewNotification: formData.periodicReviewNotification || undefined,
        language: formData.language || undefined,
        description: formData.description.trim() || undefined,
        isTemplate: formData.isTemplate,
        distributionDepartmentIds: formData.isTemplate || skipsTraining ? [] : canEditDistribution ? distributionWithoutOwner() : undefined,
        coAuthorIds: normalizedCoAuthorIds,
        ...(includeWorkflowAssignments
          ? {
              reviewerUserIds: reviewRequirement === "NONE" ? [] : reviewers.map((reviewer) => String(reviewer.id)).filter(Boolean),
              approverUserIds: skipsApproval ? [] : approvers.map((approver) => String(approver.id)).filter(Boolean),
            }
          : {}),
        relatedDocumentIds: relationshipDocs.map((doc) => String(doc.id)).filter(Boolean),
        correlatedDocumentIds: correlatedDocuments.map((doc) => String(doc.id)).filter(Boolean),
        manualDocumentNumber: typesDocumentNumber ? manualDocumentNumber.value : undefined,
      };

      if (documentId && lastSavedPayload && isPayloadEqual(payload, lastSavedPayload)) {
        setIsSaving(false);
        showToast({
          type: "success",
          title: tr("Document Saved"),
          message: tr("No changes detected. Document is already up-to-date."),
          duration: 3000,
        });
        if (action === "next-step") {
          setIsWorkflowSaved(false);
        } else {
          setIsWorkflowSaved((reviewRequirement !== "REQUIRED" || reviewers.length > 0) && (skipsApproval || approvers.length > 0));
        }
        return true;
      }

      const requestPayload = Object.fromEntries(
        Object.entries(payload).filter(([, value]) => value !== undefined),
      ) as typeof payload;

      const isInitialCreate = !documentId;
      let response;
      if (documentId) {
        const deltaPayload: Record<string, any> = {};
        if (lastSavedPayload) {
          const arrayEqual = (a1: any[], a2: any[]) => {
            if (a1.length !== a2.length) return false;
            const sorted1 = [...a1].sort();
            const sorted2 = [...a2].sort();
            return sorted1.every((val, index) => val === sorted2[index]);
          };

          Object.keys(requestPayload).forEach((key) => {
            const k = key as keyof typeof payload;
            const currentVal = requestPayload[k];
            const lastVal = lastSavedPayload[k];
            if (Array.isArray(currentVal) && Array.isArray(lastVal)) {
              if (!arrayEqual(currentVal, lastVal)) {
                deltaPayload[k] = currentVal;
              }
            } else if (currentVal !== lastVal) {
              deltaPayload[k] = currentVal;
            }
          });
        } else {
          Object.assign(deltaPayload, requestPayload);
        }
        response = await documentApi.updateDocument(documentId, deltaPayload as any);
      } else {
        response = await documentApi.createDocument(requestPayload);
      }

      if (isInitialCreate) {
        // The URL stayed on .../all/new the whole time (this view never navigates on create),
        // so a hard refresh (or bookmark/back button) after this point would land back on a
        // blank "new document" form with no way to know which document to reload -- Reviewer/
        // Approver assignments saved moments ago would appear to have vanished even though
        // they're safely persisted (confirmed via Audit Trail). Sync the URL to the real
        // document's edit route now, silently (replace, no loading transition), so the page's
        // identity in the URL always matches what's actually been persisted.
        navigate(ROUTES.DOCUMENTS.EDIT(response.id), { replace: true });
      }
      setDocumentId(response.id);
      setServerReviewRequirement(response.reviewRequirement ?? (isInitialCreate ? "OPTIONAL" : serverReviewRequirement));
      setDocumentNumber(response.documentNumber || documentNumber);
      setCreatedDateTime(response.created || response.createdDate || createdDateTime);
      setDocumentOwner(response.owner || documentOwner);
      setDocumentStatus(mapDocumentStatusToLocal(response.status, response.statusInfo));
      setIsSaved(true);

      // hydrateDocumentFromBackend (via applyDocumentDetail) already sets isWorkflowSaved from
      // the backend's actual Reviewer/Approver assignments — trust that instead of forcing it
      // true here, otherwise a plain field-only Save would wrongly mark the workflow as "saved"
      // (hiding Reviewers/Approvers/Related/Correlated buttons and showing Upload Revision)
      // even when no reviewers/approvers were ever assigned.
      try {
        await hydrateDocumentFromBackend(response.id, false);
      } catch (hydrateError) {
        console.error("Document saved, but its detail could not be refreshed", hydrateError);
        setIsWorkflowSaved(action !== "next-step" && (reviewRequirement !== "REQUIRED" || reviewers.length > 0) && (skipsApproval || approvers.length > 0));
      }
      setLastSavedPayload(requestPayload);
      setFormData((prev) => ({
        ...prev,
        knowledgeBase:
          resolveLookupLabel(String(prev.department || ""), departmentOptions) ||
          String(prev.knowledgeBase || "").trim(),
      }));
      setIsSaving(false);
      showToast({
        type: "success",
        title: isSaved ? tr("Document Updated") : tr("Document Saved"),
        message: isSaved
          ? tr("Draft information has been updated.")
          : tr("Document draft has been created successfully."),
        duration: 3000,
      });
      return true;
    } catch (error) {
      console.error("Error saving document:", error);
      // Reviewer / review-requirement guardrail: the Sub-Type policy on the server no longer
      // matches what this screen assumed. Refetch detail so the Reviewers tab and the
      // authoritative reviewRequirement stop showing stale state before the user retries.
      if (documentId && isReviewRequirementError(error)) {
        try {
          await hydrateDocumentFromBackend(documentId, false);
        } catch (hydrateError) {
          console.error("Could not reconcile document after a review-requirement error", hydrateError);
        }
      }
      showToast({
        type: "error",
        title: tr("Save failed"),
        message: extractApiMessage(error, "Unable to save the document draft."),
        duration: 3000,
      });
      setIsSaving(false);
      return false;
    }
  };

  const handleConfirmSave = async () => {
    const saved = await performSaveDraft(saveAction);
    if (saved) {
      setShowSaveModal(false);
    }
  };

  const handleObsolete = async (signature: {
    username: string;
    password: string;
    signatureToken?: string;
    reason: string;
  }) => {
    if (!canObsoleteCurrentDocument) {
      showToast({
        type: "warning",
        title: tr("Obsolete unavailable"),
        message: tr("Obsolete is only available when the document is Active, has a current Effective Revision, and has no revision in progress."),
        duration: 3000,
      });
      return;
    }

    if (!documentId) {
      showToast({
        type: "warning",
        title: tr("Document not saved"),
        message: tr("Save the document before marking it obsolete."),
        duration: 3000,
      });
      return;
    }

    setIsSaving(true);
    try {
      const response = await documentApi.obsoleteDocument(documentId, {
        reason: signature.reason,
        obsoleteDate: new Date().toISOString(),
        signatureToken: signature.signatureToken as string,
      });
      await hydrateDocumentFromBackend(response.id || documentId, false);
      setIsObsoleteModalOpen(false);
      showToast({
        type: "success",
        title: tr("Document obsoleted"),
        message: tr("The document has been marked as obsolete."),
        duration: 3000,
      });
    } catch (error) {
      if (documentId && [403, 409, 410].includes(getHttpStatus(error) as number)) {
        await hydrateDocumentFromBackend(documentId, false);
      }
      showToast({
        type: "error",
        title: tr("Unable to obsolete document"),
        message: extractApiMessage(error, "The document could not be marked as obsolete."),
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBackToList = () => {
    // Authors who only have the initial-authoring assignment must be able to
    // leave the workspace without attempting a Document Master UPDATE.
    if (isContributorReadOnly) {
      clearNewDocumentDraft();
      navigateBack(navigateTo, location.state, ROUTES.DOCUMENTS.ALL);
      return;
    }
    if (isDirty) {
      setShowBackSaveModal(true);
      return;
    }
    clearNewDocumentDraft();
    if (revisionWorkspaceState) {
      navigateTo(revisionWorkspaceReturnPath || ROUTES.DOCUMENTS.REVISIONS.CREATE, {
        state: revisionWorkspaceState,
      });
      return;
    }
    navigateBack(navigateTo, location.state, ROUTES.DOCUMENTS.ALL);
  };

  const handleBackSaveConfirm = async () => {
    setShowBackSaveModal(false);
    const saved = await performSaveDraft("save");
    if (saved) {
      clearNewDocumentDraft();
      if (revisionWorkspaceState) {
        navigateTo(revisionWorkspaceReturnPath || ROUTES.DOCUMENTS.REVISIONS.CREATE, {
          state: revisionWorkspaceState,
        });
        return;
      }
      navigateTo(ROUTES.DOCUMENTS.ALL);
    }
  };

  const handleBackSaveDecline = () => {
    setShowBackSaveModal(false);
    clearNewDocumentDraft();
    if (revisionWorkspaceState) {
      navigateTo(revisionWorkspaceReturnPath || ROUTES.DOCUMENTS.REVISIONS.CREATE, {
        state: revisionWorkspaceState,
      });
      return;
    }
    navigateTo(ROUTES.DOCUMENTS.ALL);
  };

  const handleUploadRevision = async (
    file: File | null,
    note: string,
    useTemplate: boolean,
    templateRevisionId?: string,
  ) => {
    if (!documentId) {
      showToast({
        type: "error",
        title: tr("Upload failed"),
        message: tr("Please save the document draft before uploading a revision."),
        duration: 3000,
      });
      return;
    }

    if (file && file.size > maxRevisionFileSizeMB * 1024 * 1024) {
      showToast({
        type: "error",
        title: tr("Upload failed"),
        message: `Selected file exceeds the maximum allowed size of ${maxRevisionFileSizeMB} MB.`,
        duration: 3000,
      });
      return;
    }

    if (!canCurrentUserUploadRevision) {
      showToast({
        type: "error",
        title: tr("Unauthorized"),
        message: tr("Only the assigned document author can upload the revision file."),
        duration: 3000,
      });
      return;
    }

    setIsSaving(true);
    try {
      const revisionResponse = await documentApi.createRevisionWithUpload(documentId, file, {
        changeDescription: note?.trim() || undefined,
        templateRevisionId: useTemplate ? templateRevisionId : undefined,
      });
      try {
        const cacheBuster = buildPreviewVersionCacheBuster(resolveRevisionPreviewVersionToken(revisionResponse));
        const previewFile = await loadPdfPreviewFile(
          () => documentApi.previewRevisionFile(revisionResponse.id, cacheBuster),
          `${revisionResponse.documentNumber || documentNumber || "revision"}_${revisionResponse.revisionNumber || "0.0.1"}.pdf`,
        );
        setUploadedRevisionFile(previewFile);
      } catch {
        setUploadedRevisionFile(null);
      }

      setIsWorkflowSaved(true);
      setIsRevisionUploaded(true);
      markRevisionListForRefresh();
      await hydrateDocumentFromBackend(documentId, false);
      persistNewDocumentDraft({
        activeTab,
        activeSubtab,
        screenMode,
        id: documentId,
        documentNumber,
        createdDateTime,
        owner: documentOwner,
        openedBy,
        isSaved: true,
        isWorkflowSaved: true,
        isRevisionUploaded: true,
        status: "Active",
        formData,
        reviewers,
        approvers,
        relationshipDocs,
        correlatedDocuments,
        revisions,
      });
      setIsUploadRevisionModalOpen(false);

      showToast({
        type: "success",
        title: tr("Revision created"),
        message: "The first revision has been created for this document.",
        duration: 3000,
      });
    } catch (error) {
      console.error("Error creating revision:", error);
      const message = extractApiMessage(error, "Unable to create the revision.");
      showToast({
        type: "error",
        title: tr("Upload failed"),
        message,
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const authorDisplayName = resolveWorkflowUser(formData.author, workflowUsers)?.fullName || formData.author;
  const coAuthorDisplayNames = formData.coAuthors
    .map((value) => resolveWorkflowUser(String(value), workflowUsers)?.fullName || String(value))
    .filter(Boolean);
  const businessUnitDisplayName = resolveLookupLabel(formData.businessUnit, businessUnitOptions);
  const departmentDisplayName = resolveLookupLabel(formData.department, departmentOptions);
  const documentTypeDisplayName = resolveLookupLabel(formData.type, documentTypeOptions);
  const revisionDisplayFormData = {
    ...formData,
    author: authorDisplayName,
    coAuthors: coAuthorDisplayNames,
    businessUnit: businessUnitDisplayName,
    department: departmentDisplayName,
    type: documentTypeDisplayName,
    knowledgeBase: resolveLookupLabel(formData.knowledgeBase, departmentOptions) || formData.knowledgeBase,
  };

  // A tab that holds a change not saved yet carries the amber dot; only a document that was saved before has something to compare with.
  const savedForDots = isSaved && !isContributorReadOnly && lastSavedPayload ? lastSavedPayload : null;
  const currentForDots = savedForDots ? getPayload() : null;
  const keysChanged = (keys: string[]) => {
    if (!savedForDots || !currentForDots) return false;
    const norm = (v: unknown) => JSON.stringify(Array.isArray(v) ? [...v].map(String).sort() : (v ?? "") === "" ? "" : v);
    return keys.some((key) => norm((savedForDots as Record<string, unknown>)[key]) !== norm((currentForDots as Record<string, unknown>)[key]));
  };
  const unsavedDot = (keys: string[]) => (keysChanged(keys) ? { dot: true, dotLabel: tr("Not saved yet") } : {});
  const tabs = [
    { id: "general" as TabType, label: tr("General Information"), ...unsavedDot(["documentName", "titleLocalLanguage", "documentType", "author", "businessUnit", "department", "knowledgeBase", "subType", "periodicReviewCycle", "periodicReviewNotification", "language", "reviewDate", "description", "isTemplate", "coAuthorIds"]) },
    ...(formData.isTemplate || skipsTraining ? [] : [{ id: "distribution" as TabType, label: tr("Distribution List"), ...unsavedDot(["distributionDepartmentIds"]) }]),
    { id: "document" as TabType, label: "Document" },
    { id: "signatures" as TabType, label: tr("Signatures") },
    { id: "audit" as TabType, label: tr("Audit Trail") },
  ];

  return (
    <div className="space-y-4 md:space-y-6 w-full">
      {(isSaving || isNavigating || isSettingsLoading || isLookupLoading) && (
        <FullPageLoading text={isSaving ? tr("Processing...") : tr("Loading...")} />
      )}
      {/* Header: Title + Breadcrumb + Actions */}
      <div className="flex flex-col gap-4">
        <PageHeader
          title={tr("New Document")}
          breadcrumbItems={newDocument(navigateTo)}
          actions={
            documentStatusCode === "CLOSED_CANCELLED" ? (
              <Button
                onClick={handleBackToList}
                variant="outline-emerald"
                size="sm"
                className="whitespace-nowrap"
              >
                {tr("Back to List")}
              </Button>
            ) : (
              <>
                {isSaved && (
                  <Button
                    onClick={handleBackToList}
                    variant="outline-emerald"
                    size="sm"
                    className="whitespace-nowrap"
                  >
                    {tr("Back")}
                  </Button>
                )}
                {(!isSaved || canCancelDocument) && (
                  <Button
                    onClick={handleCancel}
                    variant="outline-emerald"
                    size="sm"
                    className="whitespace-nowrap"
                  >
                    {isSaved ? "Cancel" : "Back"}
                  </Button>
                )}
                {canAdministerDocumentWorkspace && !isSaved ? (
                  <Button
                    onClick={() => handleSaveDraft("next-step")}
                    disabled={!canProceedNextStep}
                    variant="outline-emerald"
                    size="sm"
                    className="whitespace-nowrap"
                  >
                    {isSaving ? tr("Saving...") : tr("Next Step")}
                  </Button>
                ) : canAdministerDocumentWorkspace ? (
                  <Button
                    onClick={() => handleSaveDraft("save")}
                    disabled={!canSaveDocument}
                    variant="outline-emerald"
                    size="sm"
                    className="whitespace-nowrap"
                  >
                    {isSaving ? "Saving..." : "Save"}
                  </Button>
                ) : null}
                {canObsoleteCurrentDocument && (
                  <Button
                    onClick={() => setIsObsoleteModalOpen(true)}
                    variant="default"
                    size="sm"
                    className="whitespace-nowrap"
                  >
                    {tr("Obsolete")}
                  </Button>
                )}
              </>
            )
          }
        />
      </div>

      {/* Status Stepper */}
      <WorkflowStepper steps={stepLabels(documentSteps)} currentStepIndex={currentStepIndex} />

      {/* Tab Navigation */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav tabs={tabs} activeTab={activeTab} onChange={(id) => setActiveTab(id as TabType)} />

        {/* Tab Content */}
        <div className="p-4 md:p-5">
          {activeTab === "general" && (
            <GeneralTab
              formData={formData}
              onFormChange={setFormData}
              hideTemplateCheckbox={false}
              canManageTemplates={canManageTemplates}
              suggestedDocumentCode={suggestedDocumentCode}
              documentNumber={documentNumber}
              numberEntryMode={numberModes.document}
              documentTypeId={resolveLookupValue(formData.type, documentTypeLookupOptions) || undefined}
              documentId={documentId}
              onManualNumberChange={(value, accepted) => setManualDocumentNumber({ value, accepted })}
              onDocumentNumberChanged={(newNumber) => setDocumentNumber(newNumber)}
              createdDateTime={createdDateTime}
              openedBy={openedBy}
              authorOptions={workflowUsers.map(toSelectOption)}
              coAuthorOptions={workflowUsers
                .filter((user) => user.id !== formData.author)
                .map(toSelectOption)}
              onSearchWorkflowUsers={searchWorkflowUsers}
              coAuthorDisplayItems={coAuthorDisplayItems}
              coAuthorReadOnly={isContributorReadOnly || hasUploadedRevision}
              onAuthorChange={(author) => {
                if (!author) return;
                setFormData((prev) => ({
                  ...prev,
                  author,
                }));
              }}
              businessUnitOptions={businessUnitOptions}
              departmentOptions={departmentOptions}
              documentTypeOptions={documentTypeOptions}
              subTypeOptions={subTypeOptionsForSelectedDocumentType}
              isObsoleted={
                documentStatusCode === "OBSOLETED" ||
                documentStatusCode === "CLOSED_CANCELLED"
              }
              readOnlyReviewDate={true}
              lockAllEditableFields={hasUploadedRevision || isContributorReadOnly}
            />
          )}

          {activeTab === "distribution" && (
            <DistributionListTab
              documentId={documentId}
              isTemplate={formData.isTemplate}
              selectedIds={distributionIds}
              onSelectedChange={(ids) => setDistributionIds(ids)}
              ownerDepartmentId={resolveLookupValue(formData.department, departmentOptions) || undefined}
              ownerFixed={!!documentId || !canEditDistribution}
              readOnly={
                documentStatusCode === "OBSOLETED" ||
                documentStatusCode === "CLOSED_CANCELLED" ||
                hasUploadedRevision ||
                isContributorReadOnly ||
                !canEditDistribution
              }
            />
          )}

          {activeTab === "document" && (
            <DocumentTab
              uploadedFiles={uploadedFiles}
              onFilesChange={setUploadedFiles}
              selectedFile={selectedFile}
              onSelectFile={setSelectedFile}
              maxFiles={1}
              isObsoleted={
                documentStatusCode === "OBSOLETED" ||
                documentStatusCode === "CLOSED_CANCELLED"
              }
              correlatedDocuments={correlatedDocuments}
              onCorrelatedDocumentsChange={(next) => {
                setCorrelatedDocuments(next);
                markWorkflowDirty();
              }}
              relatedDocuments={relationshipDocs}
              onRelatedDocumentsChange={(next) => {
                setRelationshipDocs(next);
                markWorkflowDirty();
              }}
              documentType={formData.type}
              onSuggestedCodeChange={setSuggestedDocumentCode}
              // Upload waits for saved participants under the document policy, not its Sub-Type.
              // New documents require an Approver; their Reviewer roster is optional.
              hideUpload={!isSaved || !isWorkflowSaved || !canCurrentUserUploadRevision || hasUploadedRevision}
            />
          )}

          {activeTab === "signatures" && <SignaturesTab onlyStatusFields />}

          {activeTab === "audit" && <AuditTab documentId={documentId ?? undefined} entityType="Document" />}
        </div>
      </div>

      {/* Action Buttons - Outside tabs */}
      <div className="">
        <div className="flex flex-wrap items-center gap-3">
            {/* Back to List button - shown when obsoleted */}
            {documentStatusCode === "OBSOLETED" && (
              <Button
                onClick={handleBackToList}
                variant="outline-emerald"
                size="sm"
                className="whitespace-nowrap"
              >
                {tr("Back to List")}
              </Button>
            )}

            {/* Back / Cancel button depending on save state */}
            {documentStatusCode !== "OBSOLETED" &&
      documentStatusCode !== "CLOSED_CANCELLED" && (
                <>
                  {isSaved && (
                    <Button
                      onClick={handleBackToList}
                      variant="outline-emerald"
                      size="sm"
                      className="whitespace-nowrap"
                    >
                      {tr("Back")}
                    </Button>
                  )}
                  {(!isSaved ||
                    (canCancelDocument && documentStatusCode === "DRAFT" && revisions.length === 0)) && (
                    <Button
                      onClick={handleCancel}
                      variant="outline-emerald"
                      size="sm"
                      className="whitespace-nowrap"
                    >
                      {isSaved ? "Cancel" : "Back"}
                    </Button>
                  )}
                </>
              )}

            {/* Back to List button - shown when cancelled */}
            {documentStatusCode === "CLOSED_CANCELLED" && (
              <Button
                onClick={handleBackToList}
                variant="outline-emerald"
                size="sm"
                className="whitespace-nowrap"
              >
                {tr("Back to List")}
              </Button>
            )}

            {canAdministerDocumentWorkspace && documentStatusCode !== "CLOSED_CANCELLED" && !isSaved && (
              <Button
                onClick={() => handleSaveDraft("next-step")}
                disabled={!canProceedNextStep}
                variant="outline-emerald"
                size="sm"
                className="whitespace-nowrap"
              >
                {isSaving ? tr("Saving...") : tr("Next Step")}
              </Button>
            )}

            {canAdministerDocumentWorkspace && documentStatusCode !== "CLOSED_CANCELLED" && isSaved && (
              <Button
                onClick={() => handleSaveDraft("save")}
                disabled={!canSaveDocument}
                variant="outline-emerald"
                size="sm"
                className="whitespace-nowrap"
              >
                {isSaving ? "Saving..." : "Save"}
              </Button>
            )}

            {/* Obsolete button - only show when document is Active with an effective revision and no revision in progress */}
            {canObsoleteCurrentDocument && (
              <Button
                onClick={() => setIsObsoleteModalOpen(true)}
                variant="default"
                size="sm"
                className="whitespace-nowrap"
              >
                {tr("Obsolete")}
              </Button>
            )}

            {/* Divider - only show when saved and not obsoleted or cancelled */}
            {isSaved &&
              documentStatusCode !== "OBSOLETED" &&
              documentStatusCode !== "CLOSED_CANCELLED" && (
                <div className="w-px h-8 bg-slate-500 mx-1" />
              )}

            {/* Assignment-based upload and permission-based workspace management actions */}
            {isSaved &&
              documentStatusCode !== "OBSOLETED" &&
              documentStatusCode !== "CLOSED_CANCELLED" && (
                <>
                  {/* Upload uses the persisted author assignment and saved document workflow.
                      Sub-Type has no effect on Review. */}
                  {isWorkflowSaved && !hasUploadedRevision && canCurrentUserUploadRevision && (
                    <Button
                      onClick={() => setIsUploadRevisionModalOpen(true)}
                      variant="outline-emerald"
                      size="sm"
                      className="whitespace-nowrap"
                    >
                      {tr("Upload Revision")}
                    </Button>
                  )}
                  {canManageDocumentSetup && (
                    <>
                      <Button
                        onClick={() => {
                          setActiveSubtab("related");
                          setIsRelatedModalOpen(true);
                        }}
                        variant="outline-emerald"
                        size="sm"
                        className="whitespace-nowrap"
                      >
                        {tr("Select Related Documents")}
                      </Button>
                      <Button
                        onClick={() => {
                          setActiveSubtab("correlated");
                          setIsCorrelatedModalOpen(true);
                        }}
                        variant="outline-emerald"
                        size="sm"
                        className="whitespace-nowrap"
                      >
                        {tr("Select Correlated Documents")}
                      </Button>
                      {reviewRequirement !== "NONE" && <Button
                        onClick={() => {
                          setActiveSubtab("reviewers");
                          setIsReviewerModalOpen(true);
                        }}
                        variant="outline-emerald"
                        size="sm"
                        className="whitespace-nowrap"
                      >
                        {tr("Reviewers")}
                      </Button>}
                      {!skipsApproval && <Button
                        onClick={() => {
                          setActiveSubtab("approvers");
                          setIsApproverModalOpen(true);
                        }}
                        variant="outline-emerald"
                        size="sm"
                        className="whitespace-nowrap"
                      >
                        {tr("Approvers")}
                      </Button>}
                    </>
                  )}
                </>
              )}
          </div>
      </div>

      {/* Subtabs Card - Only show after saved */}
      {isSaved && (
        <div className="border rounded-xl bg-white shadow-sm overflow-hidden">
          {/* Subtab Navigation */}
          <TabNav
            tabs={[
              { id: "revisions", label: tr("Document Revisions") },
              ...(reviewRequirement === "NONE" && typeFlags.skipReview ? [] : [{ id: "reviewers", label: "Reviewers", count: reviewRequirement === "NONE" ? undefined : reviewers.length, ...unsavedDot(["reviewerUserIds"]) }]),
              ...(skipsApproval ? [] : [{ id: "approvers", label: "Approvers", count: approvers.length, ...unsavedDot(["approverUserIds"]) }]),
              { id: "copies", label: tr("Controlled Copies"), count: controlledCopiesPagination.total },
              { id: "related", label: tr("Related Documents"), count: relationshipDocs.length, ...unsavedDot(["relatedDocumentIds"]) },
              { id: "correlated", label: tr("Correlated Documents"), count: correlatedDocuments.length, ...unsavedDot(["correlatedDocumentIds"]) },
            ]}
            activeTab={activeSubtab}
            onChange={(id) => setActiveSubtab(id as SubTabId)}
            variant="simple-underline"
          />

          {/* Subtab Content */}
          <div className="p-4 md:p-5">
            {activeSubtab === "revisions" && (
              <DocumentRevisionsTab
                revisions={revisionsForDisplay}
                navigationMode={screenMode === "edit" ? "edit" : "create"}
                documentAuthor={resolveWorkflowUser(formData.author, workflowUsers)?.fullName || formData.author}
                documentStatus={documentStatus}
                documentCreated={createdDateTime}
              revisionFile={uploadedRevisionFile}
              formData={revisionDisplayFormData}
              reviewers={reviewers}
              approvers={approvers}
              documentNumber={documentNumber}
                relationshipDocs={relationshipDocs}
                correlatedDocuments={correlatedDocuments}
              />
            )}
            {activeSubtab === "reviewers" && (
              reviewRequirement === "NONE" ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                  <p>{tr("Review is not required under this document's saved workflow policy.")}</p>
                  {documentId && (
                    <button
                      type="button"
                      onClick={() => {
                        void hydrateDocumentFromBackend(documentId, false).catch((error) =>
                          console.error("Re-check review requirement failed", error),
                        );
                      }}
                      className="mt-3 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {tr("Re-check requirement")}
                    </button>
                  )}
                </div>
              ) : (
                <ReviewersTab
                  reviewers={reviewers}
                  onReviewersChange={(next) => {
                    setReviewers(next);
                    markWorkflowDirty();
                  }}
                  isModalOpen={isReviewerModalOpen}
                  onModalClose={() => setIsReviewerModalOpen(false)}
                  isReadOnly={!canManageDocumentSetup}
                  excludedUserIds={excludedWorkflowUserIds}
                  isLocked={Boolean(lastSavedPayload?.reviewerUserIds?.length)}
                  reviewRequirement={reviewRequirement}
                />
              )
            )}
            {activeSubtab === "approvers" && (
              <ApproversTab
                approvers={approvers}
                onApproversChange={(next) => {
                  setApprovers(next);
                  markWorkflowDirty();
                }}
                isModalOpen={isApproverModalOpen}
                onModalClose={() => setIsApproverModalOpen(false)}
                isReadOnly={!canManageDocumentSetup}
                excludedUserIds={excludedWorkflowUserIds}
                isLocked={Boolean(lastSavedPayload?.approverUserIds?.length)}
              />
            )}
            {activeSubtab === "copies" && <ControlledCopiesTab documentId={documentId ?? undefined} />}
            {activeSubtab === "related" && (
              <RelatedDocumentsTab
                relatedDocuments={relationshipDocs}
                onRelatedDocumentsChange={(next) => {
                  setRelationshipDocs(next);
                  markWorkflowDirty();
                }}
              />
            )}
            {activeSubtab === "correlated" && (
              <CorrelatedDocumentsTab
                correlatedDocuments={correlatedDocuments}
                onCorrelatedDocumentsChange={(next) => {
                  setCorrelatedDocuments(next);
                  markWorkflowDirty();
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <DocumentRelationships
        currentDocumentId={documentId}
        correlatedDocuments={correlatedDocuments}
        onCorrelatedDocumentsChange={(next) => {
          setCorrelatedDocuments(next);
          markWorkflowDirty();
        }}
        relatedDocuments={relationshipDocs}
        onRelatedDocumentsChange={(next) => {
          setRelationshipDocs(next);
          markWorkflowDirty();
        }}
        documentType={formData.type}
        isRelatedModalOpen={isRelatedModalOpen}
        onRelatedModalClose={() => setIsRelatedModalOpen(false)}
        isCorrelatedModalOpen={isCorrelatedModalOpen}
        onCorrelatedModalClose={() => setIsCorrelatedModalOpen(false)}
      />

      <UploadRevisionModal
        isOpen={isUploadRevisionModalOpen}
        onClose={() => setIsUploadRevisionModalOpen(false)}
        onConfirm={handleUploadRevision}
        documentName={formData.documentName || "Untitled Document"}
        revisionNumber={`${revisions.length}.0.${revisions.length + 1}`}
        documentType={resolveLookupLabel(formData.type, documentTypeOptions)}
              documentTypeShortCode={selectedDocumentTypeShortCode}
              documentSubType={formData.subType}
              canUseTemplate={canUseTemplate}
              maxFileSizeMB={maxRevisionFileSizeMB}
              isSubmitting={isSaving}
      />

      <ESignatureModal
        isOpen={isObsoleteModalOpen}
        onClose={() => setIsObsoleteModalOpen(false)}
        onConfirm={handleObsolete}
        actionTitle="Obsolete Document"
        meaningDisplayName="Obsoleted"
        meaningCode="OBSOLETED"
      />
      <FormModal
        isOpen={isCancelModalOpen}
        onClose={() => {
          setIsCancelModalOpen(false);
          setCancelActivitySummary("");
        }}
        onConfirm={handleCancelConfirm}
        title={tr("Cancel Document Creation")}
        confirmText={tr("Yes, Cancel")}
        cancelText={tr("No, Continue")}
        confirmDisabled={!cancelActivitySummary.trim()}
        showCancel={true}
        size="lg"
      >
        <div className="space-y-4">
          <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-3">
            <p className="text-amber-800">
              <span className="font-semibold">{tr("Note:")}</span> {tr("The document will be moved to")} <strong>{tr("Closed - Cancelled")}</strong> {tr("status.")}
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="activity-summary"
              className="text-xs sm:text-sm font-medium text-slate-700 block capitalize"
            >
              {tr("Activity Summary")} <span className="text-red-500">*</span>
            </label>
            <textarea
              id="activity-summary"
              value={cancelActivitySummary}
              onChange={(e) => setCancelActivitySummary(e.target.value)}
              placeholder={tr("Please provide a reason for cancelling this document...")}
              rows={4}
              className="w-full px-3 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 placeholder:text-slate-400 text-sm resize-none"
            />
            {!cancelActivitySummary.trim() && (
              <p className="!mt-1.5 text-xs text-slate-500">
                {tr("Activity Summary is required to cancel the document.")}
              </p>
            )}
          </div>
        </div>
      </FormModal>

      <FormModal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        onConfirm={handleConfirmSave}
        title={saveAction === "next-step" ? tr("Save & Proceed to Next Step?") : tr("Save Document?")}
        description={
          saveAction === "next-step"
            ? (numberModes.document === "MANUAL"
              ? tr("This will create the document with the Document Number you typed. You can then add Reviewers and Approvers.")
              : tr("This will create the document and generate Document Number. You can then add Reviewers and Approvers."))
            : tr("Are you sure you want to save this document?")
        }
        confirmText={saveAction === "next-step" ? tr("Save & Next") : "Save"}
        cancelText="Cancel"
        showCancel
        isLoading={isSaving}
        size={saveAction === "save" ? "xl" : "md"}
      >
        {saveAction === "save" && (() => {
          const changes = buildSaveChangeSummary();
          if (changes.length === 0) return null;
          return (
            <div className="mt-4 rounded-lg border border-slate-200 overflow-hidden">
              <div className="max-h-72 overflow-y-auto overflow-x-auto">
                <TableMarkup.Root className="w-full min-w-[480px]">
                  <TableMarkup.Head className="sticky top-0 border-b border-slate-200 bg-slate-50">
                    <TableMarkup.Row>
                      <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell45}>
                        {tr("Field")}
                      </TableMarkup.HeaderCell>
                      <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell44}>
                        {tr("Before")}
                      </TableMarkup.HeaderCell>
                      <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell7}>
                        <span className="flex items-center gap-1.5">
                          <ArrowRight className="h-3 w-3 text-emerald-500" />
                          {tr("After")}
                        </span>
                      </TableMarkup.HeaderCell>
                    </TableMarkup.Row>
                  </TableMarkup.Head>
                  <TableMarkup.Body className="divide-y divide-slate-100 bg-white">
                    {changes.map((change) => (
                      <TableMarkup.Row key={change.label} className="transition-colors hover:bg-slate-50/80">
                        <TableMarkup.Cell className="px-4 py-3 text-xs font-semibold text-slate-900 md:text-sm">
                          {change.label}
                        </TableMarkup.Cell>
                        <TableMarkup.Cell className="px-4 py-3 text-xs md:text-sm">
                          <span className="text-slate-400 line-through">{change.before}</span>
                        </TableMarkup.Cell>
                        <TableMarkup.Cell className="px-4 py-3 text-xs md:text-sm">
                          <span className="font-medium text-emerald-700">{change.after}</span>
                        </TableMarkup.Cell>
                      </TableMarkup.Row>
                    ))}
                  </TableMarkup.Body>
                </TableMarkup.Root>
              </div>
            </div>
          );
        })()}
      </FormModal>

      <NavigationGuardModal
        isOpen={showBackSaveModal}
        onClose={handleBackSaveDecline}
        onConfirm={handleBackSaveConfirm}
        mode="navigate"
        currentPageTitle="New Document"
        destinationLabel="Document list"
        title={tr("Save Before Leaving?")}
        primaryActionLabel={tr("Save & Leave")}
        secondaryActionLabel={tr("Leave without saving")}
        description={
          <div className="space-y-2 text-sm leading-relaxed text-slate-700">
            <p>{tr("Do you want to save the current draft before going back to the document list?")}</p>
            <p className="text-xs text-slate-500">
              {tr("If you continue without saving, the latest changes will be lost.")}
            </p>
          </div>
        }
      />
    </div>
  );
};
