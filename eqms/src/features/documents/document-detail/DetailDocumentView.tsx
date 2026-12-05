import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentPermissions } from "@/features/documents/shared/useDocumentPermissions";
import { useDocumentControlledCopies } from "@/features/documents/shared/useDocumentControlledCopies";
import { cn } from "@/components/ui/utils";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { DistributionListTab } from "@/features/documents/shared/components/DistributionListTab";
import {
  GeneralInformationTab,
  DocumentTab,
  SignaturesTab,
  ExecutedRecordsTab,
  AuditTrailTab,
} from "./tabs";
import type { AuditEntry } from "./tabs/AuditTab";
import type { SignatureRecord } from "@/components/signatures/SignaturesTab";
import { Button } from "@/components/ui/button/Button";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { documentDetail } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { ROUTES } from "@/config/routes";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { PeriodicReviewAction } from "./components/PeriodicReviewAction";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { OverdueReviewNotice } from "./OverdueReviewNotice";
import { FormModal } from "@/components/ui/modal/FormModal";
import { ArrowRight, RotateCcw } from "lucide-react";
import { settingsApi } from "@/api/settings";
import { useToast } from "@/components/ui/toast";
import { ReviewersTab as EditableReviewersTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/ReviewersTab";
import { ApproversTab as EditableApproversTab } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/ApproversTab";
import { DocumentRelationships } from "@/features/documents/document-list/document-creation/new-tabs/subtabs/components/DocumentRelationships";
import { UploadRevisionModal } from "@/features/documents/document-list/document-creation/UploadRevisionModal";
import { documentApi } from "@/api/documents";
import { securityApi, type ResourceCapabilities } from "@/api/security";
import { uncontrolledCopyApi } from "@/features/documents/api/uncontrolledCopy";
import { usePermissions } from "@/hooks/usePermissions";
import { RequestUncontrolledCopyModal } from "@/features/documents/uncontrolled-copies/RequestUncontrolledCopyModal";
import { subscribeNotificationRealtime } from "@/lib/realtime/notificationRealtime";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { OnlyOfficeDocumentViewer } from "@/components/document-viewer/OnlyOfficeDocumentViewer";
import {
  buildControlledCopySnapshotState,
  buildRevisionDetailSnapshotState,
  isDocumentDetailSnapshotPreload,
  refreshDetailAfterSnapshot,
} from "@/features/documents/shared/detailSnapshotHelpers";

import {
  DocumentRevisionsTab,
  ControlledCopiesTab,
  UncontrolledCopiesTab,
  RelatedDocumentsTab,
  CorrelatedDocumentsTab,
} from "./tabs/subtabs";
import { ReadOnlyReviewersTable } from "./components/ReadOnlyReviewersTable";
import { ReadOnlyApproversTable } from "./components/ReadOnlyApproversTable";
import type {
  Revision,
  Reviewer,
  Approver,
  RelatedDocument,
  ParentDocument,
} from "./tabs/subtabs";
import type { DocumentStatus } from "@/types/document";
import type {
  DocumentDetailResponse,
  DocumentParticipantItem,
} from "@/features/documents/document-list/documentList.types";
import {
  mapRevisionSummaryFromApi,
  resolveStatusLabel,
} from "@/features/documents/shared/statusMapping";
import { WorkflowProgressStepper } from "@/components/ui/workflow-stepper/WorkflowProgressStepper";
import {
  buildControlledCopyRequestStateFromDocumentDetail,
  buildControlledCopyRequestRouteStateFromRevision,
  findLatestEffectiveRevision,
} from "@/features/documents/shared/controlledCopyRequest";
import {
  buildDocumentPreviewFileName,
  buildPreviewVersionCacheBuster,
  loadPdfPreviewFile,
} from "@/features/documents/shared/previewHelpers";
import type {
  RevisionWorkspaceState,
  WorkspaceNavigationMode,
} from "@/features/documents/shared/navigationContext";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { getCatalogLanguage, tr, trFormat } from "@/i18n";

/** Server messages that carry a revision label must keep that label: translate the pattern, not the whole string. */
/** A date shown as dd/MM/yyyy or yyyy-MM-dd that is before today. */
const isPastDate = (value?: string | null): boolean => {
  if (!value) return false;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value) ?? /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return false;
  const date = value.includes("/") ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date.getTime() < today.getTime();
};

const translatePreviewError = (message: string): string => {
  const match = message.match(
    /^Cannot (.+?): (.+?) has no Word \(\.docx\) file yet\. Upload the file to this revision first \(Edit Revision > Upload \/ Replace file\), then try again\.$/,
  );
  if (!match) return tr(message);
  if (getCatalogLanguage() !== "vi") return message;
  const actions: Record<string, string> = {
    show: "hiển thị",
    view: "xem",
    preview: "xem trước",
    download: "tải xuống",
  };
  const action = actions[match[1].toLowerCase()] ?? match[1];
  return `Không thể ${action}: ${match[2]} chưa có tệp Word (.docx). Hãy tải tệp lên phiên bản này trước (Chỉnh sửa phiên bản > Tải lên / Thay thế tệp), rồi thử lại.`;
};

// --- Types ---
type TabType = "general" | "distribution" | "document" | "signatures" | "records" | "audit";
type SubTabType =
  | "revisions"
  | "reviewers"
  | "approvers"
  | "controlledCopies"
  | "uncontrolledCopies"
  | "relatedDocuments"
  | "correlatedDocuments";

interface DetailDocumentViewProps {
  documentId: string;
  onBack: () => void;
  initialTab?: TabType;
  initialStatus?: DocumentStatus;
  fromOwned?: boolean;
}

type DetailDocumentModel = DocumentDetailResponse & {
  coAuthorNames: string[];
  coAuthors: DocumentParticipantItem[];
};

const createEmptyDocumentDetail = (): DocumentDetailResponse => ({
  id: "",
  documentNumber: "",
  documentName: "",
  type: "",
  revisionNumber: "",
  status: "Draft",
  effectiveDate: "",
  validUntil: "",
  reviewDate: "",
  author: "",
  department: "",
  created: "",
  createdDate: "",
  openedBy: "",
  description: "",
  owner: "",
  reviewers: [],
  approvers: [],
  lastModifiedBy: "",
  lastModifiedDate: "",
  isTemplate: false,
  titleLocalLanguage: "",
  businessUnit: "",
  knowledgeBase: "",
  subType: "",
  periodicReviewCycle: 0,
  periodicReviewNotification: 0,
  language: "English",
  trainingPeriodDays: null,
  coAuthors: [],
  signatures: [],
  relatedDocuments: [],
  correlatedDocuments: [],
  revisions: [],
  hasRelatedDocuments: false,
  hasCorrelatedDocuments: false,
});

const asArray = <T,>(value: T[] | null | undefined): T[] =>
  Array.isArray(value) ? value : [];
const sameOrderedIds = (
  left: Array<{ id?: string | null }>,
  right: Array<{ id?: string | null }>,
) =>
  left.length === right.length &&
  left.every(
    (item, index) => String(item.id || "") === String(right[index]?.id || ""),
  );

export const DetailDocumentView: React.FC<DetailDocumentViewProps> = ({
  documentId,
  onBack,
  initialTab = "general",
  initialStatus,
  fromOwned = false,
}) => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user: currentUser } = useAuth();
  const { canUseDocumentTemplate } = useDocumentPermissions();
  const { navigateTo, isNavigating: isRouteNavigating } =
    useNavigateWithLoading();
  // id -> display name, filled from the same search the pickers use, so a user chosen in the
  // Author/Co-Author pickers is always shown by name (the operator may not hold settings.user.view).
  const knownUserNamesRef = useRef<Map<string, string>>(new Map());
  const searchWorkflowUsers = useCallback(async (query: string) => {
    const results = await securityApi.getEligibleUsers("documents.document.view", query);
    (results || []).forEach((user) => {
      if (user.id && user.fullName) knownUserNamesRef.current.set(user.id, user.fullName);
    });
    return (results || []).map((user) => ({
      label: user.employeeCode ? `${user.employeeCode} - ${user.fullName}` : user.fullName || "",
      value: user.id,
    }));
  }, []);
  const state = location.state as {
    initialStatus?: DocumentStatus;
    fromOwned?: boolean;
    preloadedDocumentDetail?: DocumentDetailResponse;
    preloadedDocumentDetailSnapshot?: boolean;
    preloadedDocumentAuditTrail?: AuditEntry[];
    workspaceState?: RevisionWorkspaceState | null;
  } | null;

  const [localStatus, setLocalStatus] = useState<DocumentStatus | undefined>(
    initialStatus,
  );
  const [isDetailLoading, setIsDetailLoading] = useState(true);
  const [documentMasterCapabilities, setDocumentMasterCapabilities] =
    useState<ResourceCapabilities | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [showESignModal, setShowESignModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [warningMessage, setWarningMessage] = useState("");
  const [nonEffectiveDocs, setNonEffectiveDocs] = useState<
    Array<{ field: string; message: string }>
  >([]);
  const [showObsoleteModal, setShowObsoleteModal] = useState(false);
  const [isObsoleteSubmitting, setIsObsoleteSubmitting] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [isReopenSubmitting, setIsReopenSubmitting] = useState(false);
  const [isBackLoading, setIsBackLoading] = useState(false);
  const { showToast } = useToast();
  const [document, setDocument] = useState<DetailDocumentModel>(() => ({
    ...createEmptyDocumentDetail(),
    coAuthorNames: [],
    coAuthors: [],
  }));
  // Only the total is needed for the tab badge (limit 1); the tab itself loads and pages its own list.
  const { pagination: controlledCopiesPagination } = useDocumentControlledCopies(
    document.id || undefined,
    { limit: 1 },
  );
  const initialReviewDateRef = useRef("");
  const [reviewDateDraft, setReviewDateDraft] = useState("");
  // The Distribution List of the next revision, while the Officer prepares it: null until the tab has been opened; what the server holds, and what is ticked now.
  const initialDistributionRef = useRef<{ ids: string[]; names: string[] } | null>(null);
  const [distributionDraft, setDistributionDraft] = useState<{ ids: string[]; names: string[] } | null>(null);
  const distributionChanged = !!distributionDraft && !!initialDistributionRef.current
    && [...distributionDraft.ids].sort().join(",") !== [...initialDistributionRef.current.ids].sort().join(",");
  const initialAuthorIdRef = useRef("");
  const initialAuthorNameRef = useRef("");
  const [authorNameDraft, setAuthorNameDraft] = useState("");
  const initialCoAuthorIdsRef = useRef<string[]>([]);
  const initialCoAuthorNamesRef = useRef<string[]>([]);
  const initialPeriodicReviewCycleRef = useRef<number | null>(null);
  const initialPeriodicReviewNotificationRef = useRef<number | null>(null);
  const initialDescriptionRef = useRef("");
  const [showAuthorHandoffWarning, setShowAuthorHandoffWarning] = useState(false);
  const [showSaveConfirmModal, setShowSaveConfirmModal] = useState(false);
  const [showConfigSignModal, setShowConfigSignModal] = useState(false);
  // Off by default even when the user holds every underlying permission -- having permission only
  // decides whether "Edit Revision for Upgrade" is offered, not whether the fields are live. This is
  // local, unpersisted state: leaving the page without saving and coming back always resets it, so
  // an abandoned edit never lingers.
  const [isEditModeActive, setIsEditModeActive] = useState(false);
  const [showEditModeConfirmModal, setShowEditModeConfirmModal] = useState(false);
  const [showUploadRevisionUnsavedWarning, setShowUploadRevisionUnsavedWarning] = useState(false);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [coAuthors, setCoAuthors] = useState<string[]>([]);
  const [coAuthorItems, setCoAuthorItems] = useState<DocumentParticipantItem[]>(
    [],
  );
  const [coAuthorNames, setCoAuthorNames] = useState<string[]>([]);
  const [relatedDocuments, setRelatedDocuments] = useState<RelatedDocument[]>(
    [],
  );
  const [correlatedDocuments, setCorrelatedDocuments] = useState<
    ParentDocument[]
  >([]);
  const [isReviewerModalOpen, setIsReviewerModalOpen] = useState(false);
  const [isApproverModalOpen, setIsApproverModalOpen] = useState(false);
  const [isRelatedDocumentsModalOpen, setIsRelatedDocumentsModalOpen] =
    useState(false);
  const [isCorrelatedDocumentsModalOpen, setIsCorrelatedDocumentsModalOpen] =
    useState(false);
  const [isSavingWorkflowConfiguration, setIsSavingWorkflowConfiguration] =
    useState(false);
  const [auditTrail, setAuditTrail] = useState<AuditEntry[]>([]);
  const tabFromQuery = searchParams.get("tab");
  const initialActiveTab =
    ["general", "distribution", "document", "signatures", "records", "audit"].includes(tabFromQuery ?? "") ? tabFromQuery as TabType : initialTab;
  const revisionWorkspaceMode: WorkspaceNavigationMode =
    state?.workspaceState?.revisionWorkspaceMode === "edit"
      ? "edit"
      : state?.workspaceState
        ? "create"
        : "detail";
  const revisionWorkspaceReturnPath =
    state?.workspaceState?.workspaceReturnPath ||
    state?.workspaceState?.returnTo ||
    state?.workspaceState?.from;

  const applyDocumentDetail = React.useCallback(
    (detail: DocumentDetailResponse, auditTrailResponse?: AuditEntry[]) => {
      const resolvedStatus = resolveStatusLabel(detail.status, detail.statusInfo);
      const coAuthorList = asArray(detail.coAuthors);
      const reviewerList = asArray(detail.reviewers);
      const approverList = asArray(detail.approvers);
      const relatedDocumentList = asArray(detail.relatedDocuments);
      const correlatedDocumentList = asArray(detail.correlatedDocuments);
      const revisionList = asArray(detail.revisions);

      const normalizedDocument: DetailDocumentModel = {
        id: detail.id,
        documentNumber: detail.documentNumber,
        documentName: detail.documentName || "",
        type: (detail.type || ""),
        revisionNumber: detail.revisionNumber || "",
        status: resolvedStatus as DocumentStatus,
        statusCode: detail.statusCode || detail.statusInfo?.id,
        statusInfo: detail.statusInfo,
        workflow: detail.workflow,
        effectiveDate: detail.effectiveDate || "",
        validUntil: detail.validUntil || "",
        reviewDate: detail.reviewDate || "",
        author: detail.author || "",
        department: detail.department || "",
        created: detail.created || "",
        createdDate: detail.createdDate || "",
        openedBy: detail.openedBy || "",
        description: detail.description || "",
        owner: detail.owner || "",
        reviewers: reviewerList,
        approvers: approverList,
        lastModifiedDate: detail.lastModifiedDate || "",
        lastModifiedBy: detail.lastModifiedBy || "",
        isTemplate: detail.isTemplate,
        titleLocalLanguage: detail.titleLocalLanguage || "",
        businessUnit: detail.businessUnit || "",
        knowledgeBase: detail.knowledgeBase || "",
        subType: detail.subType || "",
        periodicReviewCycle: detail.periodicReviewCycle ?? 0,
        periodicReviewNotification: detail.periodicReviewNotification ?? 0,
        language: detail.language || "English",
        requiresTraining: detail.requiresTraining ?? false,
        trainingPeriodDays: detail.trainingPeriodDays ?? null,
        coAuthorNames: coAuthorList
          .map((coAuthor) => coAuthor.fullName || coAuthor.username || "")
          .filter(Boolean),
        coAuthors: coAuthorList,
        signatures: detail.signatures || [],
        hasRelatedDocuments: detail.hasRelatedDocuments || false,
        hasCorrelatedDocuments: detail.hasCorrelatedDocuments || false,
        revisions: revisionList,
        relatedDocuments: relatedDocumentList,
        correlatedDocuments: correlatedDocumentList,
        canRequestControlledCopy: Boolean(detail.canRequestControlledCopy),
        canUploadRevision: Boolean(detail.canUploadRevision),
        nextDraftRevisionNumber: detail.nextDraftRevisionNumber || "",
        authorId: detail.authorId || "",
      };

      setDocument(normalizedDocument);
      initialReviewDateRef.current = normalizedDocument.reviewDate || "";
      // Must seed from the real saved value, not force-blank -- otherwise the field shows empty
      // even when the Document already has a Review Date, and only "magically" shows the real
      // value the moment any OTHER field is edited (onDocumentChange resyncs it as a side effect).
      setReviewDateDraft(normalizedDocument.reviewDate || "");
      initialDistributionRef.current = null;
      setDistributionDraft(null);
      initialAuthorIdRef.current = normalizedDocument.authorId || "";
      initialAuthorNameRef.current = normalizedDocument.author || "";
      setAuthorNameDraft(normalizedDocument.author || "");
      initialCoAuthorIdsRef.current = coAuthorList.map((coAuthor) => coAuthor.id);
      initialCoAuthorNamesRef.current = coAuthorList.map(
        (coAuthor) => coAuthor.fullName || coAuthor.username || "",
      );
      initialPeriodicReviewCycleRef.current = normalizedDocument.periodicReviewCycle ?? null;
      initialPeriodicReviewNotificationRef.current = normalizedDocument.periodicReviewNotification ?? null;
      initialDescriptionRef.current = normalizedDocument.description || "";
      setReviewers(
        reviewerList.map((reviewer, index) => ({
          id: reviewer.id,
          fullName: reviewer.fullName || "",
          username: reviewer.username || "",
          position: reviewer.position || "",
          email: reviewer.email || "",
          department: reviewer.department || "",
          order: reviewer.sequenceOrder ?? index + 1,
          actionStatus: reviewer.actionStatus ?? null,
          actedAt: reviewer.actedAt ?? null,
          actionComment: reviewer.actionComment ?? null,
        })),
      );
      setApprovers(
        approverList.map((approver) => ({
          id: approver.id,
          fullName: approver.fullName || "",
          username: approver.username || "",
          position: approver.position || "",
          email: approver.email || "",
          department: approver.department || "",
          actionStatus: approver.actionStatus ?? null,
          actedAt: approver.actedAt ?? null,
          actionComment: approver.actionComment ?? null,
        })),
      );
      setCoAuthors(coAuthorList.map((coAuthor) => coAuthor.id));
      setCoAuthorItems(coAuthorList);
      setCoAuthorNames(
        coAuthorList
          .map((coAuthor) => coAuthor.fullName || coAuthor.username || "")
          .filter(Boolean),
      );
      setRelatedDocuments(
        relatedDocumentList.map((doc) => ({
          id: doc.id,
          documentNumber: doc.documentNumber,
          created: doc.created,
          openedBy: doc.openedBy,
          documentName: doc.documentName,
          status: doc.status as any,
          type: doc.type as any,
          revisionNumber: doc.revisionNumber,
          department: doc.department,
          authorCoAuthor: doc.author || "",
          effectiveDate: doc.effectiveDate,
          validUntil: doc.validUntil,
          reviewDate: doc.reviewDate,
        })),
      );
      setCorrelatedDocuments(
        correlatedDocumentList.map((doc) => ({
          id: doc.id,
          documentNumber: doc.documentNumber,
          created: doc.created,
          openedBy: doc.openedBy,
          documentName: doc.documentName,
          status: doc.status as any,
          type: doc.type as any,
          revisionNumber: doc.revisionNumber,
          department: doc.department,
          authorCoAuthor: doc.author || "",
          effectiveDate: doc.effectiveDate,
          validUntil: doc.validUntil,
          reviewDate: doc.reviewDate,
        })),
      );
      setRevisions(
        revisionList.map((revision) => {
          const mapped = mapRevisionSummaryFromApi(revision);
          return {
            id: mapped.id,
            revisionNumber: mapped.revisionNumber,
            created: mapped.created,
            openedBy: mapped.openedBy,
            revisionName: mapped.revisionName,
            statusBadge: mapped.statusBadge as any,
            statusCode: mapped.statusCode,
            statusLabel: mapped.statusLabel,
            canOpenAuthoringWorkspace: Boolean(
              revision.canOpenAuthoringWorkspace,
            ),
          };
        }),
      );
      setAuditTrail((auditTrailResponse ?? []) as unknown as AuditEntry[]);
    },
    [state?.preloadedDocumentDetail],
  );

  useEffect(() => {
    setLocalStatus(undefined);
    setDocumentMasterCapabilities(null);
  }, [documentId]);

  useEffect(() => {
    let isMounted = true;
    setIsDetailLoading(true);
    const preloadedDetail =
      state?.preloadedDocumentDetail?.id === documentId
        ? state.preloadedDocumentDetail
        : undefined;
    const isSnapshotPreload = isDocumentDetailSnapshotPreload(
      state,
      documentId,
    );

    const ensureDocumentSignatures = (detail: DocumentDetailResponse) => {
      const hasDocumentSignatures =
        Array.isArray(detail.signatures) && detail.signatures.length > 0;
      if (!hasDocumentSignatures) {
        void documentApi
          .getDocumentSignatures(documentId)
          .then((signatures) => {
            if (!isMounted) {
              return;
            }
            setDocument((prev) => ({
              ...prev,
              signatures: Array.isArray(signatures) ? signatures : [],
            }));
          })
          .catch(() => {
            if (!isMounted) {
              return;
            }
            setDocument((prev) => ({
              ...prev,
              signatures: [],
            }));
          });
      }
    };

    const loadAuditTrail = () => {
      if (state?.preloadedDocumentAuditTrail) {
        setAuditTrail(
          (state.preloadedDocumentAuditTrail ?? []) as unknown as AuditEntry[],
        );
        return;
      }
      void documentApi
        .getDocumentAuditTrail(documentId)
        .then((auditTrailResponse) => {
          if (!isMounted) {
            return;
          }
          setAuditTrail((auditTrailResponse ?? []) as unknown as AuditEntry[]);
        })
        .catch(() => {
          if (!isMounted) {
            return;
          }
          setAuditTrail([]);
        });
    };

    const load = async () => {
      try {
        const initialDetail =
          preloadedDetail ?? (await documentApi.getDocumentDetail(documentId));
        if (!isMounted) {
          return;
        }

        applyDocumentDetail(initialDetail, state?.preloadedDocumentAuditTrail);
        void securityApi
          .getResourceCapabilities("DOCUMENT_MASTER", documentId)
          .then((capabilities) => {
            if (isMounted) {
              setDocumentMasterCapabilities(capabilities);
            }
          })
          .catch(() => {
            // The server remains authoritative. Do not restore client-side permission
            // inference when the capability request is unavailable.
            if (isMounted) {
              setDocumentMasterCapabilities(null);
            }
          });
        ensureDocumentSignatures(initialDetail);
        loadAuditTrail();
        setIsDetailLoading(false);

        void refreshDetailAfterSnapshot({
          enabled: isSnapshotPreload,
          // The list's row-click prefetch (buildDocumentDetailSnapshotState) always uses the
          // non-marking snapshot endpoint for an instant paint. This follow-up call must hit the
          // real "Opened By" marking endpoint -- using the snapshot here again meant ordinary
          // navigation from the list never marked the document opened.
          fetchLive: () => documentApi.getDocumentDetail(documentId),
          onSuccess: (freshDetail) => {
            if (!isMounted) {
              return;
            }
            applyDocumentDetail(
              freshDetail,
              state?.preloadedDocumentAuditTrail,
            );
            ensureDocumentSignatures(freshDetail);
          },
        });
      } catch {
        if (!isMounted) {
          return;
        }
        setDocument({
          ...createEmptyDocumentDetail(),
          coAuthorNames: [],
          coAuthors: [],
        });
        setRevisions([]);
        setReviewers([]);
        setApprovers([]);
        setCoAuthors([]);
        setCoAuthorItems([]);
        setCoAuthorNames([]);
        setRelatedDocuments([]);
        setCorrelatedDocuments([]);
        setAuditTrail([]);
        setIsDetailLoading(false);
      }
    };

    void load();

    return () => {
      isMounted = false;
    };
  }, [
    applyDocumentDetail,
    documentId,
    state?.preloadedDocumentAuditTrail,
    state?.preloadedDocumentDetail,
    state?.preloadedDocumentDetailSnapshot,
  ]);

  // "Edit Revision for Upgrade" (and the fields/actions gated with it) must disappear the moment
  // the Author's in-progress Draft revision gets uploaded to Office Online -- even if a DCO already
  // has this page open and never reloads it. Poll as the reliable fallback, realtime for the snappy
  // case; same dual pattern RevisionCreateView already uses for workflow-state updates.
  useEffect(() => {
    if (!documentId) return;
    let isMounted = true;
    const refreshCapabilities = () => {
      void securityApi
        .getResourceCapabilities("DOCUMENT_MASTER", documentId)
        .then((capabilities) => {
          if (isMounted) setDocumentMasterCapabilities(capabilities);
        })
        .catch(() => {
          // Best-effort background refresh; keep whatever capabilities are already loaded.
        });
    };
    const interval = window.setInterval(refreshCapabilities, 10_000);
    const revisionIds = new Set(revisions.map((revision) => revision.id));
    const unsubscribeRealtime = subscribeNotificationRealtime((event) => {
      if (event.type !== "revision-workflow-updated") return;
      try {
        const payload = JSON.parse(event.data) as { revisionId?: string };
        if (payload.revisionId && revisionIds.has(payload.revisionId)) {
          refreshCapabilities();
        }
      } catch {
        // Ignore malformed events; the polling fallback remains active.
      }
    });
    return () => {
      isMounted = false;
      window.clearInterval(interval);
      unsubscribeRealtime();
    };
  }, [documentId, revisions]);

  // TBR-DOC-018: on a 403/409/410 from a Document lifecycle mutation, immediately refetch Document
  // detail (which also carries the Revision summary embedded in the response, refreshing both in
  // one call) plus lifecycle capabilities, then let the normal render re-derive available actions
  // from the fresh state -- no manual reload required. Mirrors the pattern already used by
  // ControlledCopiesView.tsx for Controlled Copy actions.
  const getHttpStatus = (error: unknown): number | null => {
    const candidate = error as any;
    return candidate?.response?.status || candidate?.status || candidate?.response?.data?.status || null;
  };

  const refreshLifecycleState = React.useCallback(async () => {
    if (!documentId) return;
    try {
      // force:true bypasses the 5s resolved-response cache: without it, this SSE-triggered
      // refresh (which fires ~800ms after this exact tab's own "Opened By" write, since that
      // write's own change-broadcast comes right back here) could still be inside the cache
      // window populated by the list's row-click prefetch *before* this visit, silently
      // reverting "Opened By" back to whoever it was before the page was even opened.
      const [detail, auditTrailResponse] = await Promise.all([
        documentApi.getDocumentDetailSnapshot(documentId, { force: true }),
        documentApi.getDocumentAuditTrail(documentId).catch(() => []),
      ]);
      applyDocumentDetail(detail, auditTrailResponse as unknown as AuditEntry[]);
    } catch {
      // Best-effort refresh; if the Document itself is unreachable the capability call below
      // (which also swallows its own errors) is still attempted.
    }
    try {
      const capabilities = await securityApi.getResourceCapabilities("DOCUMENT_MASTER", documentId);
      setDocumentMasterCapabilities(capabilities);
    } catch {
      // Best-effort refresh; keep whatever capabilities are already loaded.
    }
  }, [documentId, applyDocumentDetail]);

  // The document (or one of its revisions) was changed by anyone -- e.g. a Reviewer completes review, an Author
  // uploads, a DCO publishes: refetch detail + capabilities in place instead of staying stale until a reload.
  useEntityChanged(["DOCUMENT", "REVISION"], () => {
    void refreshLifecycleState();
  }, { documentId, enabled: Boolean(documentId), debounceMs: 800 });

  const [activeTab, setActiveTab] = useViewState<TabType>("DetailDocumentView.activeTab", initialActiveTab, Boolean(tabFromQuery));
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [isDocumentFileLoading, setIsDocumentFileLoading] = useState(false);
  const [documentPreviewError, setDocumentPreviewError] = useState<
    string | null
  >(null);

  useEffect(() => {
    // A controlled-document template is never converted to PDF: its Document tab views the Word file in
    // OnlyOffice (rendered below), so there is no published PDF to fetch here.
    if (activeTab !== "document" || !documentId || document.isTemplate) {
      return;
    }

    let isMounted = true;
    setIsDocumentFileLoading(true);
    setDocumentFile(null);
    setDocumentPreviewError(null);

    const cacheBuster = buildPreviewVersionCacheBuster(
      document.previewVersionToken
        ? `${document.previewVersionToken}::${Date.now()}`
        : String(Date.now()),
    );

    loadPdfPreviewFile(
      () => documentApi.previewDocument(documentId, cacheBuster),
      buildDocumentPreviewFileName(document.documentName),
    )
      .then((file) => {
        if (!isMounted) return;
        setDocumentFile(file);
      })
      .catch((error) => {
        console.error("Failed to load document preview", error);
        if (isMounted) {
          setDocumentFile(null);
          setDocumentPreviewError(
            translatePreviewError((error as any)?.response?.data?.message ||
              "The published PDF could not be loaded from the server."),
          );
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsDocumentFileLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [activeTab, documentId, document.previewVersionToken, document.isTemplate]);

  // Light polling: while the Document tab is open, periodically check (cheap JSON call, not the
  // PDF bytes) whether the published PDF changed underneath the viewer -- e.g. someone else
  // regenerated it from the Revision page, or a new Revision became EFFECTIVE, while this tab
  // stayed open. A change updates document.previewVersionToken, which the effect above already
  // reacts to by re-fetching the actual PDF. Bounded to only run while the tab is active, and
  // stops immediately on unmount/tab switch -- no polling happens otherwise.
  useEffect(() => {
    if (activeTab !== "document" || !documentId) {
      return;
    }
    let isMounted = true;
    const intervalId = window.setInterval(() => {
      documentApi
        .getDocumentDetailSnapshot(documentId)
        .then((fresh) => {
          if (!isMounted) return;
          setDocument((current) =>
            fresh.previewVersionToken !== current.previewVersionToken
              ? { ...current, previewVersionToken: fresh.previewVersionToken }
              : current,
          );
        })
        .catch(() => {
          // Best-effort background check -- the currently-shown preview is still valid; just
          // skip this tick and try again on the next interval.
        });
    }, 20000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [activeTab, documentId]);

  useViewFilterChange(() => {
    const tab = searchParams.get("tab");
    setActiveTab(["general", "distribution", "document", "signatures", "records", "audit"].includes(tab ?? "") ? tab as TabType : initialTab);
  }, [searchParams, initialTab]);

  const handleBack = () => {
    setIsBackLoading(true);
    onBack();
    setIsBackLoading(false);
  };

  const handleControlledCopyRowClick = (copy: any) => {
    if (!copy?.id) {
      return;
    }

    navigateTo(
      ROUTES.DOCUMENTS.CONTROLLED_COPIES.DETAIL(copy.id),
      {
        state: {
          from: location.pathname + location.search,
          ...buildControlledCopySnapshotState(copy),
        },
      },
      0,
    );
  };

  const handleRequestControlledCopy = () => {
    if (controlledCopyExpired) {
      setExpiredCopyModalKind("controlled");
      return;
    }
    if (!canRequestControlledCopy) {
      showToast({
        type: "error",
        title: tr("Controlled copy request unavailable"),
        message:
          tr("Request Controlled Copy is available only when the document is Active and the latest revision is Effective."),
        duration: 3000,
      });
      return;
    }

    navigateTo(ROUTES.DOCUMENTS.CONTROLLED_COPIES.REQUEST, {
      state: buildControlledCopyRequestRouteStateFromRevision(
        {
          ...buildControlledCopyRequestStateFromDocumentDetail(
            document,
            latestEffectiveRevision,
          ),
        },
        {
          from: location.pathname + location.search,
          returnTo: location.pathname + location.search,
          workspaceReturnPath: location.pathname + location.search,
          preloadedRevisionDetail: latestEffectiveRevision,
        },
      ),
    });
  };

  const latestEffectiveRevision = useMemo(
    () => findLatestEffectiveRevision(revisions),
    [revisions],
  );

  // Request Uncontrolled Copy: the permission check only avoids a pointless call; the server's request-context is
  // authoritative (permission + eligibility matrix default + current Effective revision + Active document +
  // not a template + validity window), the same "server decides, view renders" rule as the Controlled Copy capability.
  const { hasPermission } = usePermissions();
  const hasUncontrolledCopyRequestPermission = hasPermission("documents.uncontrolled_copy.request");
  const latestEffectiveRevisionId = latestEffectiveRevision?.id ? String(latestEffectiveRevision.id) : "";
  const [canRequestUncontrolledCopy, setCanRequestUncontrolledCopy] = useState(false);
  const [uncontrolledCopyContextMessage, setUncontrolledCopyContextMessage] = useState<string | null>(null);
  const [uncontrolledCopyExpired, setUncontrolledCopyExpired] = useState(false);
  // Which Request Copy button was pressed on an expired document (owner decision DOCUMENT-EXPIRY-2026-10-16).
  const [expiredCopyModalKind, setExpiredCopyModalKind] = useState<"controlled" | "uncontrolled" | null>(null);
  const [isUncontrolledCopyModalOpen, setIsUncontrolledCopyModalOpen] = useState(false);
  useEffect(() => {
    setCanRequestUncontrolledCopy(false);
    setUncontrolledCopyContextMessage(null);
    setUncontrolledCopyExpired(false);
    if (!documentId || !hasUncontrolledCopyRequestPermission || !latestEffectiveRevisionId || document.isTemplate) {
      return;
    }
    let alive = true;
    uncontrolledCopyApi
      .getUncontrolledCopyRequestContext({ documentId })
      .then((context) => {
        if (!alive) return;
        setCanRequestUncontrolledCopy(Boolean(context.canRequest));
        setUncontrolledCopyContextMessage(context.message ?? null);
        setUncontrolledCopyExpired(Boolean(context.documentExpired));
      })
      .catch(() => {
        if (alive) setCanRequestUncontrolledCopy(false);
      });
    return () => {
      alive = false;
    };
  }, [documentId, hasUncontrolledCopyRequestPermission, latestEffectiveRevisionId, document.isTemplate, document.status]);

  // An upgrade revision that has already been started (Draft) but is not yet locked -- the backend
  // capability check still reports the next revision as configurable in this window. When it exists,
  // "Edit Revision for Upgrade" is no longer "start an upgrade" but "adjust the config of the
  // upgrade already in progress", so the button/modal wording is switched accordingly.
  const hasInProgressUpgradeDraft = useMemo(
    () =>
      revisions.some(
        (rev) =>
          rev.statusCode === "DRAFT",
      ),
    [revisions],
  );
  const upgradeConfigActionLabel = hasInProgressUpgradeDraft
    ? tr("Adjust Upgrade Configuration")
    : tr("Edit Revision for Upgrade");

  // The capability endpoint is authoritative: it evaluates permissions, document state,
  // revision state, assignment and lifecycle policy on the server. This view only renders it.
  const canUploadRevision = Boolean(documentMasterCapabilities?.actions.uploadRevision?.allowed);
  const canRequestControlledCopy = Boolean(
    documentMasterCapabilities?.actions.requestControlledCopy?.allowed,
  );
  // The server keeps the button for a user who may request, and marks it DOCUMENT_EXPIRED once Valid Until has passed.
  const controlledCopyExpired =
    documentMasterCapabilities?.actions.requestControlledCopy?.reasonCode === "DOCUMENT_EXPIRED";
  const canConfigureNextRevisionReviewers = Boolean(
    documentMasterCapabilities?.actions.configureNextReviewers?.allowed,
  );
  const canConfigureNextRevisionApprovers = Boolean(
    documentMasterCapabilities?.actions.configureNextApprovers?.allowed,
  );
  const canConfigureNextRevisionRelatedDocuments = Boolean(
    documentMasterCapabilities?.actions.configureNextRelatedDocuments?.allowed,
  );
  const canConfigureNextRevisionCorrelatedDocuments = Boolean(
    documentMasterCapabilities?.actions.configureNextCorrelatedDocuments?.allowed,
  );
  // Despite the name, this one permission (documents.document.configure_next_metadata) covers far
  // more than "review cycle": Author, Co-Author, Training and Description too -- see
  // DocumentMasterActionCapabilityService#getCapabilities. Named after its full scope, not just its
  // first field, to avoid misleading anyone reading this as "only touches the review date/cycle".
  const canConfigureNextRevisionMetadata = Boolean(
    documentMasterCapabilities?.actions.configureNextMetadata?.allowed,
  );
  const canConfigureNextRevision =
    canConfigureNextRevisionReviewers ||
    canConfigureNextRevisionApprovers ||
    canConfigureNextRevisionRelatedDocuments ||
    canConfigureNextRevisionCorrelatedDocuments ||
    canConfigureNextRevisionMetadata;
  const canObsoleteCurrentDocument = Boolean(documentMasterCapabilities?.actions.obsolete?.allowed);
  // Reopen (Administrators): a Closed - Cancelled or Obsoleted document returns to the state it had before it was closed.
  const canReopenCurrentDocument = Boolean(documentMasterCapabilities?.actions.reopen?.allowed);

  // "Now" = permission granted AND the DCO explicitly unlocked edit mode via "Edit Revision for
  // Upgrade". Having the underlying permission alone must never make a field live -- that was the
  // accidental-click risk this gate exists to close.
  const canConfigureNextRevisionReviewersNow = isEditModeActive && canConfigureNextRevisionReviewers;
  const canConfigureNextRevisionApproversNow = isEditModeActive && canConfigureNextRevisionApprovers;
  const canConfigureNextRevisionRelatedDocumentsNow = isEditModeActive && canConfigureNextRevisionRelatedDocuments;
  const canConfigureNextRevisionCorrelatedDocumentsNow = isEditModeActive && canConfigureNextRevisionCorrelatedDocuments;
  const canConfigureNextRevisionMetadataNow = isEditModeActive && canConfigureNextRevisionMetadata;

  const canConfigureNextRevisionNow = isEditModeActive && canConfigureNextRevision;

  const periodicReviewAction = (localStatus ?? document.status) === "Active" && !document.isTemplate && hasPermission("documents.revision.upgrade") ? (
      <PeriodicReviewAction
        documentId={document.id}
        documentNumber={document.documentNumber}
        documentName={document.documentName}
        reviewDate={document.reviewDate}
        cycleMonths={document.periodicReviewCycle}
        onDone={() => refreshLifecycleState()}
      />
  ) : null;

  const [isRevisionUploadLoading, setIsRevisionUploadLoading] = useState(false);
  const [isUploadRevisionModalOpen, setIsUploadRevisionModalOpen] = useState(false);

  const handleUploadRevision = () => {
    if (!canUploadRevision || isRevisionUploadLoading) return;
    // Upload Revision snapshots straight from the last-SAVED Document state (server-side), never
    // from this page's local draft state -- so any edit-mode change the DCO hasn't clicked Save on
    // yet would otherwise be silently discarded the moment this navigates away to the new revision.
    if (isEditModeActive && !isGeneralConfigurationUnchanged()) {
      setShowUploadRevisionUnsavedWarning(true);
      return;
    }
    setIsUploadRevisionModalOpen(true);
  };

  const isGeneralConfigurationUnchanged = () => {
    const currentCoAuthorIds = (document.coAuthors || []).map((coAuthor) => coAuthor.id);
    const authorUnchanged = (document.authorId || "") === (initialAuthorIdRef.current || "");
    const coAuthorsUnchanged =
      currentCoAuthorIds.length === initialCoAuthorIdsRef.current.length &&
      currentCoAuthorIds.every((id, index) => id === initialCoAuthorIdsRef.current[index]);
    const periodicReviewCycleUnchanged =
      (document.periodicReviewCycle ?? null) === (initialPeriodicReviewCycleRef.current ?? null);
    const periodicReviewNotificationUnchanged =
      (document.periodicReviewNotification ?? null) === (initialPeriodicReviewNotificationRef.current ?? null);
    const descriptionUnchanged = (document.description || "") === (initialDescriptionRef.current || "");
    return (
      sameOrderedIds(reviewers, document.reviewers || []) &&
      sameOrderedIds(approvers, document.approvers || []) &&
      sameOrderedIds(relatedDocuments, document.relatedDocuments || []) &&
      sameOrderedIds(correlatedDocuments, document.correlatedDocuments || []) &&
      (!reviewDateDraft || initialReviewDateRef.current === reviewDateDraft) &&
      !distributionChanged &&
      authorUnchanged &&
      coAuthorsUnchanged &&
      periodicReviewCycleUnchanged &&
      periodicReviewNotificationUnchanged &&
      descriptionUnchanged
    );
  };

  const isRemovingSelfAsAuthor = () => {
    if (!currentUser?.id) return false;
    const wasSelfAuthor = initialAuthorIdRef.current === currentUser.id;
    const stillSelfAuthor = (document.authorId || "") === currentUser.id;
    return wasSelfAuthor && !stillSelfAuthor;
  };

  const handleAuthorChange = (authorId: string) => {
    setDocument((current) => ({ ...current, authorId }));
    if (!authorId) {
      setAuthorNameDraft("");
      return;
    }
    const known = knownUserNamesRef.current.get(authorId);
    if (known) {
      setAuthorNameDraft(known);
      return;
    }
    setAuthorNameDraft("");
    void settingsApi
      .getUserById(authorId)
      .then((user: any) => setAuthorNameDraft(user?.fullName || user?.username || ""))
      .catch(() => setAuthorNameDraft(""));
  };

  const handleCoAuthorsChange = (coAuthorIds: string[]) => {
    setDocument((current) => ({
      ...current,
      coAuthors: coAuthorIds.map((id) => {
        const existing = current.coAuthors.find((item) => item.id === id);
        return (
          existing || {
            id,
            fullName: knownUserNamesRef.current.get(id) || "",
            username: "",
            position: "",
            email: "",
            department: "",
          }
        );
      }),
      coAuthorNames: coAuthorIds.map((id) => {
        const existing = current.coAuthors.find((item) => item.id === id);
        return existing?.fullName || existing?.username || knownUserNamesRef.current.get(id) || "";
      }),
    }));
    // Resolve display names for any newly-selected co-author not already known locally,
    // so the change-confirmation modal shows a real name instead of a raw user id.
    const unresolvedIds = coAuthorIds.filter(
      (id) => !(document.coAuthors || []).some((item) => item.id === id) && !knownUserNamesRef.current.has(id),
    );
    unresolvedIds.forEach((id) => {
      void settingsApi
        .getUserById(id)
        .then((user: any) => {
          const fullName = user?.fullName || user?.username || "";
          setDocument((current) => ({
            ...current,
            coAuthors: current.coAuthors.map((item) =>
              item.id === id ? { ...item, fullName } : item,
            ),
            coAuthorNames: current.coAuthors.map((item) =>
              item.id === id ? fullName : item.fullName || item.username || "",
            ),
          }));
        })
        .catch(() => null);
    });
  };

  const buildWorkflowConfigChangeSummary = (): { label: string; before: string; after: string }[] => {
    const rows: { label: string; before: string; after: string }[] = [];
    const push = (label: string, before: string, after: string) => {
      if (before !== after) rows.push({ label, before: before || "—", after: after || "—" });
    };
    const namesOf = (items: Array<{ fullName?: string | null; documentNumber?: string | null; displayLabel?: string | null; id?: string | null }>) =>
      items.map((item) => item.fullName || item.displayLabel || item.documentNumber || "").join(", ");
    // Related/Correlated document items carry displayLabel only when freshly loaded from the
    // server -- an untouched item still sitting in local editable state may only have
    // documentNumber populated. Comparing/displaying by documentNumber on BOTH sides (never
    // falling back to displayLabel) avoids a false "changed" diff for a document the user never
    // touched, purely because of which of the two sources happened to carry the full label.
    const documentNumbersOf = (items: Array<{ documentNumber?: string | null; id?: string | null }>) =>
      items.map((item) => item.documentNumber || "").join(", ");

    push("Reviewers", namesOf(document.reviewers || []), namesOf(reviewers));
    push("Approvers", namesOf(document.approvers || []), namesOf(approvers));
    push("Related Documents", documentNumbersOf(document.relatedDocuments || []), documentNumbersOf(relatedDocuments));
    push("Correlated Documents", documentNumbersOf(document.correlatedDocuments || []), documentNumbersOf(correlatedDocuments));
    push("Review Date", initialReviewDateRef.current, reviewDateDraft || initialReviewDateRef.current);
    push("Distribution List", (initialDistributionRef.current?.names ?? []).join(", "), (distributionDraft?.names ?? initialDistributionRef.current?.names ?? []).join(", "));
    push("Author", initialAuthorNameRef.current, authorNameDraft);
    push("Co-Author(s)", initialCoAuthorNamesRef.current.join(", "), namesOf(document.coAuthors || []));
    push(
      "Periodic Review Cycle (Months)",
      String(initialPeriodicReviewCycleRef.current ?? ""),
      String(document.periodicReviewCycle ?? ""),
    );
    push(
      "Periodic Review Notification (Days)",
      String(initialPeriodicReviewNotificationRef.current ?? ""),
      String(document.periodicReviewNotification ?? ""),
    );
    push("Description", initialDescriptionRef.current, document.description || "");

    return rows;
  };

  const handleSaveWorkflowConfiguration = () => {
    if (!canConfigureNextRevisionNow || !document.id) return;
    if (
      canConfigureNextRevisionMetadataNow &&
      (document.periodicReviewCycle === null ||
        document.periodicReviewCycle === undefined ||
        document.periodicReviewNotification === null ||
        document.periodicReviewNotification === undefined)
    ) {
      // The backend treats an omitted/null value as "field not touched, keep the old one" -- so
      // without this check, clearing the field and forgetting to re-enter a value would silently
      // revert to the previous saved number with no error, contradicting the required (*) marker
      // shown on both fields.
      showToast({
        type: "error",
        title: tr("Missing required field"),
        message:
          tr("Periodic Review Cycle (Months) and Periodic Review Notification (Days) cannot be empty."),
        duration: 3500,
      });
      return;
    }
    if (canConfigureNextRevisionMetadataNow && !(reviewDateDraft || "").trim()) {
      // Review Date is required while preparing an upgrade (marked with * in the General tab).
      showToast({
        type: "error",
        title: tr("Missing required field"),
        message: tr("Review Date is required."),
        duration: 3500,
      });
      return;
    }
    // Even with nothing changed the save still goes through: saving is how the DCO confirms the
    // configuration, and only then does the Author get Upload Revision.
    setShowSaveConfirmModal(true);
  };

  const handleConfirmSaveWorkflowConfiguration = async () => {
    setShowSaveConfirmModal(false);
    if (isRemovingSelfAsAuthor()) {
      setShowAuthorHandoffWarning(true);
      return;
    }
    await persistWorkflowConfiguration();
  };

  // The person who saves the configuration signs it; only then is the Author told to upload the revision.
  const persistWorkflowConfiguration = async () => {
    setShowAuthorHandoffWarning(false);
    setShowConfigSignModal(true);
  };

  const handleConfigSignatureConfirm = async (signature: {
    username: string;
    password: string;
    reason: string;
    signatureToken?: string;
  }) => {
    setIsSavingWorkflowConfiguration(true);
    try {
      const updated = await documentApi.updateActiveWorkflowConfiguration(
        document.id,
        {
          reviewerUserIds: reviewers.map((reviewer) => reviewer.id),
          approverUserIds: approvers.map((approver) => approver.id),
          relatedDocumentIds: relatedDocuments.map((related) => related.id),
          correlatedDocumentIds: correlatedDocuments.map(
            (correlated) => correlated.id,
          ),
          reviewDate: reviewDateDraft || null,
          authorUserId: document.authorId || undefined,
          coAuthorUserIds: (document.coAuthors || []).map((coAuthor) => coAuthor.id),
          periodicReviewCycle: document.periodicReviewCycle ?? null,
          periodicReviewNotification: document.periodicReviewNotification ?? null,
          description: document.description ?? null,
          distributionDepartmentIds: distributionChanged ? distributionDraft!.ids : undefined,
          signatureToken: signature.signatureToken,
          reason: signature.reason,
        },
      );
      applyDocumentDetail(updated);
      setShowConfigSignModal(false);
      setIsEditModeActive(false);
      showToast({
        type: "success",
        title: tr("Next revision configuration saved"),
        message: tr("Your changes have been saved."),
        duration: 3000,
      });
    } catch (error) {
      showToast({
        type: "error",
        title: tr("Unable to save configuration"),
        message: (error as any)?.response?.data?.message || "Please try again.",
        duration: 4000,
      });
    } finally {
      setIsSavingWorkflowConfiguration(false);
    }
  };

  const handleUploadRevisionConfirm = async (
    file: File | null,
    note: string,
    useTemplate: boolean,
    templateRevisionId?: string,
    useEffectiveSource?: boolean,
  ) => {
    if (!canUploadRevision) return;
    if (!useEffectiveSource && !file && !(useTemplate && templateRevisionId)) return;

    setIsRevisionUploadLoading(true);
    try {
      const createdRevision = await documentApi.createRevisionWithUpload(
        document.id,
        file,
        {
          changeDescription:
            note?.trim() || "New revision source uploaded from Document Master.",
          templateRevisionId: useTemplate ? templateRevisionId : undefined,
          useEffectiveSource,
        },
      );
      setIsUploadRevisionModalOpen(false);
      if (createdRevision?.id) {
        navigateTo(ROUTES.DOCUMENTS.REVISIONS.EDIT(createdRevision.id), {
          state: {
            from: location.pathname + location.search,
            revisionId: createdRevision.id,
            editMode: true,
          },
        });
      }
    } catch (error) {
      showToast({
        type: "error",
        title: tr("Unable to upload revision"),
        message:
          (error as any)?.response?.data?.message ||
          "Failed to create the Draft revision from the selected file.",
        duration: 3500,
      });
    } finally {
      setIsRevisionUploadLoading(false);
    }
  };

  const handleObsoleteDocument = () => {
    if (!canObsoleteCurrentDocument) {
      showToast({
        type: "error",
        title: tr("Obsolete unavailable"),
        message:
          tr("Obsolete is only available when the document is Active, has a current Effective Revision, and has no revision in progress."),
        duration: 3000,
      });
      return;
    }

    setShowObsoleteModal(true);
  };

  const handleObsoleteConfirm = async (signature: {
    username: string;
    password: string;
    reason: string;
    signatureToken?: string;
  }) => {
    if (!document.id) return;

    setIsObsoleteSubmitting(true);
    try {
      const response = await documentApi.obsoleteDocument(document.id, {
        reason: signature.reason,
        obsoleteDate: new Date().toISOString(),
        signatureToken: signature.signatureToken as string,
      });
      const refreshed = await documentApi.getDocumentDetailSnapshot(
        response.id || document.id,
        { force: true },
      );
      const refreshedAuditTrail = await documentApi
        .getDocumentAuditTrail(document.id)
        .catch(() => []);
      applyDocumentDetail(
        refreshed,
        refreshedAuditTrail as unknown as AuditEntry[],
      );
      setLocalStatus("Obsoleted");
      setShowObsoleteModal(false);
      showToast({
        type: "success",
        title: tr("Document obsoleted"),
        message: tr("The document has been marked as obsoleted."),
        duration: 3000,
      });
    } catch (error) {
      if ([403, 409, 410].includes(getHttpStatus(error) as number)) {
        await refreshLifecycleState();
      }
      showToast({
        type: "error",
        title: tr("Unable to obsolete document"),
        message:
          (error as any)?.response?.data?.error?.message ||
          "The document could not be marked as obsoleted.",
        duration: 3000,
      });
    } finally {
      setIsObsoleteSubmitting(false);
    }
  };

  const handleReopenConfirm = async (signature: {
    username: string;
    password: string;
    reason: string;
    signatureToken?: string;
  }) => {
    if (!document.id) return;

    setIsReopenSubmitting(true);
    try {
      const response = await documentApi.reopenDocument(document.id, {
        reason: signature.reason,
        signatureToken: signature.signatureToken as string,
      });
      const refreshed = await documentApi.getDocumentDetailSnapshot(
        response.id || document.id,
        { force: true },
      );
      const refreshedAuditTrail = await documentApi
        .getDocumentAuditTrail(document.id)
        .catch(() => []);
      applyDocumentDetail(
        refreshed,
        refreshedAuditTrail as unknown as AuditEntry[],
      );
      setShowReopenModal(false);
      showToast({
        type: "success",
        title: tr("Document reopened"),
        message:
          tr("The document is back to the state it had before it was closed. Its revisions and controlled copies stay closed."),
        duration: 4000,
      });
    } catch (error) {
      if ([403, 409, 410].includes(getHttpStatus(error) as number)) {
        await refreshLifecycleState();
      }
      showToast({
        type: "error",
        title: tr("Unable to reopen document"),
        message:
          (error as any)?.response?.data?.error?.message ||
          "The document could not be reopened.",
        duration: 3000,
      });
    } finally {
      setIsReopenSubmitting(false);
    }
  };

  const handlePublish = () => {
    setShowESignModal(true);
  };

  const handleESignConfirm = async (signature: {
    username: string;
    password: string;
    reason: string;
    signatureToken?: string;
  }) => {
    setIsSubmitting(true);

    try {
      const publishableRevision =
        revisions.find(
          (revision) =>
            revision.statusCode === "READY_FOR_PUBLISHING",
        ) || revisions[0];

      if (!publishableRevision?.id) {
        throw new Error("No revision available for publishing");
      }

      await executePublish(publishableRevision.id, {
        reason: signature.reason,
        comment: signature.reason,
        signatureToken: signature.signatureToken as string,
      });
    } catch (error) {
      setIsSubmitting(false);
      console.error("Failed to publish revision", error);
      showToast({
        type: "error",
        title: tr("Publish failed"),
        message:
          (error as any)?.response?.data?.message ||
          "Failed to publish revision.",
      });
    }
  };

  const executePublish = async (
    revisionId: string,
    params: {
      reason: string;
      comment: string;
      signatureToken: string;
    },
  ) => {
    try {
      setIsNavigating(true);
      await documentApi.publishRevision(revisionId, params);

      // force:true -- same cache-staleness reason as refreshLifecycleState() above: this refetch
      // right after a real write must not be served the pre-visit cached response.
      const [detail, auditTrailResponse] = await Promise.all([
        documentApi.getDocumentDetailSnapshot(documentId, { force: true }),
        documentApi.getDocumentAuditTrail(documentId).catch(() => []),
      ]);
      applyDocumentDetail(
        detail,
        auditTrailResponse as unknown as AuditEntry[],
      );
      setLocalStatus((detail.status || "Active") as DocumentStatus);
      setShowESignModal(false);
      setIsSubmitting(false);
      setIsNavigating(false);

      // Reload the Document tab PDF so it shows the published version with updated placeholders.
      setIsDocumentFileLoading(true);
      setDocumentFile(null);
      setDocumentPreviewError(null);
      const cacheBuster = buildPreviewVersionCacheBuster(
        detail.previewVersionToken,
      );
      loadPdfPreviewFile(
        () => documentApi.previewDocument(documentId, cacheBuster),
        buildDocumentPreviewFileName(detail.documentName),
      )
        .then((file) => {
          setDocumentFile(file);
        })
        .catch(() => {
          setDocumentFile(null);
          setDocumentPreviewError(
            translatePreviewError("The published PDF could not be loaded from the server."),
          );
        })
        .finally(() => {
          setIsDocumentFileLoading(false);
        });

      showToast({
        type: "success",
        title: tr("Document Published"),
        message: `Revision ${detail.documentNumber} ${detail.revisionNumber} has been published and is now Effective.`,
        duration: 3000,
      });
    } catch (error) {
      setIsSubmitting(false);
      const responseData = (error as any)?.response?.data;
      if (responseData?.error?.code === "RELATED_DOCUMENTS_NOT_READY") {
        // Hard block, no override: a Related Document has a revision in progress that has not
        // yet reached Ready for Publishing. Informational only -- there is no "publish anyway".
        setIsNavigating(false);
        setWarningMessage(responseData.error.message);
        setNonEffectiveDocs(responseData.error.details || []);
        setShowWarningModal(true);
      } else {
        console.error("Failed to publish document revision", error);
        showToast({
          type: "error",
          title: tr("Publish failed"),
          message:
            responseData?.error?.message ||
            responseData?.message ||
            "Failed to publish revision.",
          duration: 3500,
        });
        setIsNavigating(false);
      }
    }
  };

  // Sub-tab state (for active documents)
  const [activeSubTab, setActiveSubTab] = useViewState<SubTabType>("DetailDocumentView.activeSubTab", "revisions");


  const handleShare = () => {
    const shareUrl = `${window.location.origin}${ROUTES.DOCUMENTS.DETAIL(documentId)}`;
    void navigator.clipboard
      .writeText(shareUrl)
      .then(() => {
        showToast({
          type: "success",
          title: tr("Link copied"),
          message: tr("Document detail link has been copied to the clipboard."),
          duration: 2500,
        });
      })
      .catch(() => {
        showToast({
          type: "error",
          title: tr("Copy failed"),
          message: tr("Unable to copy the document link."),
          duration: 2500,
        });
      });
  };

  const handleViewHistory = () => {
    setActiveTab("audit");
    const params = new URLSearchParams(searchParams);
    params.set("tab", "audit");
    setSearchParams(params, { replace: true });
  };

  const tabs = [
    { id: "general" as TabType, label: tr("General Information") },
    ...(document.isTemplate ? [] : [{ id: "distribution" as TabType, label: tr("Distribution List") }]),
    { id: "document" as TabType, label: "Document" },
    { id: "signatures" as TabType, label: tr("Signatures") },
    ...(document.isTemplate ? [] : [{ id: "records" as TabType, label: "Records" }]),
    { id: "audit" as TabType, label: tr("Audit Trail") },
  ];

  const detailFormData = {
    documentName: document.documentName,
    type: document.type,
    author: document.author,
    coAuthors,
    coAuthorItems,
    coAuthorNames,
    businessUnit: document.businessUnit,
    department: document.department,
    knowledgeBase: document.knowledgeBase,
    subType: document.subType,
    periodicReviewCycle: document.periodicReviewCycle,
    periodicReviewNotification: document.periodicReviewNotification,
    language: document.language,
    reviewDate: document.reviewDate || "",
    description: document.description,
    isTemplate: document.isTemplate,
    titleLocalLanguage: document.titleLocalLanguage,
  };

  const signatureRecords = useMemo<SignatureRecord[]>(() => {
    const signatures = document.signatures || [];
    if (signatures.length > 0) {
      return signatures;
    }
    const normalizeLabel = (value?: string | null) =>
      String(value || "")
        .trim()
        .toLowerCase();
    const getSignatureMatches = (labels: string[]) =>
      signatures.filter((record) => {
        const actionBy = normalizeLabel(record.actionBy);
        return labels.some((label) => {
          const normalized = normalizeLabel(label);
          return (
            actionBy === normalized || actionBy.startsWith(`${normalized} `)
          );
        });
      });
    const getSignatureMatch = (labels: string[]) =>
      getSignatureMatches(labels)[0];
    const findEntry = (...actionTypes: string[]) =>
      auditTrail.find((entry) =>
        actionTypes.includes(String(entry.actionType || "").toUpperCase()),
      );
    const formatTimestamp = (value?: string | null) => value || "";
    const hasMeaningful = (record: any) => {
      if (!record) return false;
      const byName = normalizeLabel(record.actionByName);
      const onValue = normalizeLabel(record.actionOnValue);
      return (
        (byName && byName !== "-" && byName !== "—") ||
        (onValue && onValue !== "-" && onValue !== "—")
      );
    };

    const buildDynamicRows = (
      baseLabelBy: string,
      labelOn: string,
      matches: any[],
    ) =>
      matches.map((record, index) => ({
        actionBy:
          matches.length > 1 ? `${baseLabelBy} ${index + 1}` : baseLabelBy,
        actionByName: record?.actionByName || record?.user?.fullName || "-",
        actionOn: labelOn,
        actionOnValue:
          formatTimestamp(record?.actionOnValue || record?.timestamp) || "-",
      }));

    const submittedEntry = (getSignatureMatch(["submitted by", "submitted"]) ??
      findEntry(
        "SUBMIT",
        "SUBMIT_FOR_REVIEW",
        "RESUBMIT_FOR_REVIEW",
        "SUBMITTED",
      )) as any;
    const reviewedEntries = getSignatureMatches([
      "reviewed by",
      "reviewed",
    ]).filter(hasMeaningful);
    const rejectedEntry = (getSignatureMatch(["rejected by", "rejected"]) ??
      findEntry("REVIEW_REJECT", "APPROVE_REJECT")) as any;
    const approvedEntries = getSignatureMatches([
      "approved by",
      "approved",
    ]).filter(hasMeaningful);
    const publishedEntry = (getSignatureMatch(["published by", "published"]) ??
      findEntry("PUBLISH")) as any;
    const obsoletedEntry = (getSignatureMatch(["obsoleted by", "obsoleted"]) ??
      findEntry("OBSOLETE")) as any;
    const cancelledEntry = (getSignatureMatch(["cancelled by", "cancelled"]) ??
      findEntry("CANCEL")) as any;
    const reviewedParticipantRows = reviewers
      .filter((participant) => {
        const status = normalizeLabel(participant.actionStatus);
        return (
          !!participant.actedAt &&
          (status === "reviewed" || status === "approved")
        );
      })
      .map((participant, index, arr) => ({
        actionBy: arr.length > 1 ? `Reviewed By ${index + 1}` : tr("Reviewed By"),
        actionByName: participant.fullName || "-",
        actionOn: "Reviewed On (Date - Time)",
        actionOnValue: formatTimestamp(participant.actedAt) || "-",
      }));
    const approvedParticipantRows = approvers
      .filter((participant) => {
        const status = normalizeLabel(participant.actionStatus);
        return !!participant.actedAt && status === "approved";
      })
      .map((participant, index, arr) => ({
        actionBy: arr.length > 1 ? `Approved By ${index + 1}` : tr("Approved By"),
        actionByName: participant.fullName || "-",
        actionOn: "Approved On (Date - Time)",
        actionOnValue: formatTimestamp(participant.actedAt) || "-",
      }));
    const reviewedRows =
      reviewedEntries.length > 0
        ? buildDynamicRows(
            "Reviewed By",
            "Reviewed On (Date - Time)",
            reviewedEntries.length > 0
              ? reviewedEntries
              : findEntry("REVIEW_COMPLETE")
                ? [findEntry("REVIEW_COMPLETE")]
                : [],
          )
        : reviewedParticipantRows;
    const approvedRows =
      approvedEntries.length > 0
        ? buildDynamicRows(
            "Approved By",
            "Approved On (Date - Time)",
            approvedEntries.length > 0
              ? approvedEntries
              : findEntry("APPROVE_COMPLETE")
                ? [findEntry("APPROVE_COMPLETE")]
                : [],
          )
        : approvedParticipantRows;

    return [
      {
        actionBy: "Submitted By",
        actionByName:
          submittedEntry?.actionByName || submittedEntry?.user?.fullName || "-",
        actionOn: "Submitted On (Date - Time)",
        actionOnValue:
          formatTimestamp(
            submittedEntry?.actionOnValue || submittedEntry?.timestamp,
          ) || "-",
      },
      ...reviewedRows,
      {
        actionBy: "Rejected By",
        actionByName:
          rejectedEntry?.actionByName || rejectedEntry?.user?.fullName || "-",
        actionOn: "Rejected On (Date - Time)",
        actionOnValue:
          formatTimestamp(
            rejectedEntry?.actionOnValue || rejectedEntry?.timestamp,
          ) || "-",
      },
      ...approvedRows,
      {
        actionBy: "Published By",
        actionByName:
          publishedEntry?.actionByName || publishedEntry?.user?.fullName || "-",
        actionOn: "Published On (Date - Time)",
        actionOnValue:
          formatTimestamp(
            publishedEntry?.actionOnValue || publishedEntry?.timestamp,
          ) || "-",
      },
      {
        actionBy: "Obsoleted By",
        actionByName:
          obsoletedEntry?.actionByName || obsoletedEntry?.user?.fullName || "-",
        actionOn: "Obsoleted On (Date - Time)",
        actionOnValue:
          formatTimestamp(
            obsoletedEntry?.actionOnValue || obsoletedEntry?.timestamp,
          ) || "-",
      },
      {
        actionBy: "Cancelled By",
        actionByName:
          cancelledEntry?.actionByName || cancelledEntry?.user?.fullName || "-",
        actionOn: "Cancelled On (Date - Time)",
        actionOnValue:
          formatTimestamp(
            cancelledEntry?.actionOnValue || cancelledEntry?.timestamp,
          ) || "-",
      },
    ];
  }, [auditTrail, approvers, document.signatures, reviewers, getCatalogLanguage()]);

  const subTabs = [
    { id: "revisions" as SubTabType, label: tr("Document Revisions") },
    {
      id: "reviewers" as SubTabType,
      label: "Reviewers",
      count: reviewers.length,
    },
    {
      id: "approvers" as SubTabType,
      label: "Approvers",
      count: approvers.length,
    },
    {
      id: "controlledCopies" as SubTabType,
      label: tr("Controlled Copies"),
      count: controlledCopiesPagination.total,
    },
    {
      id: "uncontrolledCopies" as SubTabType,
      label: tr("Uncontrolled Copies"),
      count: 0,
    },
    {
      id: "relatedDocuments" as SubTabType,
      label: tr("Related Documents"),
      count: relatedDocuments.length,
    },
    {
      id: "correlatedDocuments" as SubTabType,
      label: tr("Correlated Documents"),
      count: correlatedDocuments.length,
    },
  ];

  if (isDetailLoading && !document.id) {
    return <FullPageLoading text="Loading..." />;
  }

  return (
    <div className="space-y-4 md:space-y-6 w-full">
      {(isDetailLoading ||
        isRouteNavigating ||
        isNavigating ||
        isSubmitting ||
        isBackLoading ||
        isObsoleteSubmitting ||
        isReopenSubmitting ||
        isRevisionUploadLoading) && <FullPageLoading text="Loading..." />}
      {/* Header: Title + Breadcrumb + Actions */}
      <div className="flex flex-col gap-4">
        <PageHeader
          title={tr("Document Details")}
          breadcrumbItems={documentDetail(navigateTo, {
            fromOwned: state?.fromOwned ?? fromOwned,
          })}
          actions={
            <div className="flex items-center gap-2">
              <Button
                onClick={handleBack}
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
              >
                {tr("Back")}
              </Button>
              {periodicReviewAction}
            </div>
          }
        />
      </div>

      {/* Status Stepper */}
      <WorkflowProgressStepper workflow={document.workflow} />

      {/* SOP.0001 5.3.6 / 5.3.5: a document whose review date has passed is shown as such; it is only a notice, nothing is blocked */}
      {(localStatus ?? document.status) === "Active" && !document.isTemplate && isPastDate(document.reviewDate) && (
        <WarningBanner variant="warning" description={trFormat("Overdue for periodic review: the review date was {date}. The Document Control Officer is asked to record the review.", { date: document.reviewDate })} />
      )}

      {/* Tab Navigation */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav
          tabs={tabs}
          activeTab={activeTab}
          onChange={(id) => {
            setActiveTab(id as TabType);
            const params = new URLSearchParams(searchParams);
            params.set("tab", id);
            setSearchParams(params, { replace: true });
          }}
          layoutId="doc-detail-main-tab"
        />

        {/* Tab Content */}
        <div className="p-4 md:p-5">
          {activeTab === "general" && (
            <>
            <GeneralInformationTab
              document={document as any}
              isReadOnly={false}
              canEditReviewDate={canConfigureNextRevisionNow && canConfigureNextRevisionMetadataNow}
              canEditMetadata={canConfigureNextRevisionNow && canConfigureNextRevisionMetadataNow}
              reviewDateInputValue={
                canConfigureNextRevisionNow && canConfigureNextRevisionMetadataNow
                  ? reviewDateDraft
                  : undefined
              }
              onDocumentChange={(nextDocument) =>
                {
                  setReviewDateDraft(nextDocument.reviewDate || "");
                  setDocument((current) => ({ ...current, ...(nextDocument as any) }));
                }
              }
              onAuthorChange={handleAuthorChange}
              onCoAuthorsChange={handleCoAuthorsChange}
              authorOptions={
                document.authorId
                  ? [{ label: authorNameDraft || document.author, value: document.authorId }]
                  : []
              }
              coAuthorOptions={(document.coAuthors || []).map((coAuthor) => ({
                label: coAuthor.fullName || coAuthor.username || knownUserNamesRef.current.get(coAuthor.id) || "",
                value: coAuthor.id,
              }))}
              onSearchWorkflowUsers={searchWorkflowUsers}
            />
            </>
          )}
          {activeTab === "distribution" && (
            <DistributionListTab
              documentId={document.id}
              isTemplate={Boolean(document.isTemplate)}
              {...(canConfigureNextRevisionNow && canConfigureNextRevisionMetadataNow
                ? {
                    selectedIds: distributionDraft?.ids ?? [],
                    onSelectedChange: (ids: string[], names: string[]) => setDistributionDraft({ ids, names }),
                    ownerDepartmentId: undefined,
                  }
                : { readOnly: true })}
              onLoaded={(ids, names) => {
                // what the server holds: the department of the document is always on it, so it is not part of what the person ticks
                if (!initialDistributionRef.current) {
                  const withoutOwner = ids.slice();
                  initialDistributionRef.current = { ids: withoutOwner, names };
                  setDistributionDraft({ ids: withoutOwner, names });
                }
              }}
            />
          )}
          {activeTab === "document" && document.isTemplate && (
            (latestEffectiveRevision?.id || revisions[0]?.id) ? (
              <OnlyOfficeDocumentViewer revisionId={String(latestEffectiveRevision?.id || revisions[0]?.id)} />
            ) : (
              <div className="w-full border rounded-xl flex items-center justify-center bg-slate-50 text-sm text-slate-500" style={{ minHeight: "320px" }}>
                {tr("This template has no revision file yet.")}
              </div>
            )
          )}
          {activeTab === "document" && !document.isTemplate &&
            (isDocumentFileLoading ? (
              <div
                className="w-full border rounded-xl flex items-center justify-center bg-slate-50"
                style={{ height: "calc(100vh - 120px)", minHeight: "720px" }}
              >
                <div className="text-slate-500 flex flex-col items-center gap-2">
                  <div className="h-6 w-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                  <span>{tr("Loading preview...")}</span>
                </div>
              </div>
            ) : documentFile ? (
              <DocumentTab documentFile={documentFile} />
            ) : (
              <div
                className="w-full border rounded-xl flex items-center justify-center bg-slate-50"
                style={{ height: "calc(100vh - 120px)", minHeight: "480px" }}
              >
                <div className="text-slate-500 flex flex-col items-center gap-2 text-center px-4">
                  <span className="text-sm font-medium">
                    {documentPreviewError ||
                      "No effective published document available."}
                  </span>
                  <span className="text-xs text-slate-400">
                    {documentPreviewError
                      ? tr("Refresh the page after access is granted, or contact Document Control if the issue persists.")
                      : tr("The official published PDF will appear here once the document has been published.")}
                  </span>
                </div>
              </div>
            ))}
          {activeTab === "signatures" && (
            <SignaturesTab records={signatureRecords} />
          )}
          {activeTab === "records" && !document.isTemplate && (
            <ExecutedRecordsTab formDocumentId={document.id} />
          )}
          {activeTab === "audit" && (
            <AuditTrailTab
              documentId={document.id}
              documentNumber={document.documentNumber}
              entityType="Document"
              includeChildren
            />
          )}
        </div>
      </div>
      {/* Footer Actions: wraps onto a second line when the user holds many actions (e.g. upgrade mode) */}
      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <Button
          onClick={handleBack}
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
        >
          {tr("Back")}
        </Button>
        {periodicReviewAction}
        {canConfigureNextRevision && !isEditModeActive && (
          <Button
            size="sm"
            variant="outline-emerald"
            className="whitespace-nowrap"
            onClick={() => setShowEditModeConfirmModal(true)}
          >
            {upgradeConfigActionLabel}
          </Button>
        )}
        {canConfigureNextRevisionNow &&
          (canConfigureNextRevisionReviewersNow ||
            canConfigureNextRevisionApproversNow ||
            canConfigureNextRevisionRelatedDocumentsNow ||
            canConfigureNextRevisionCorrelatedDocumentsNow ||
            canConfigureNextRevisionMetadataNow) && (
            <Button
              size="sm"
              variant="outline-emerald"
              className="whitespace-nowrap"
              disabled={isSavingWorkflowConfiguration}
              onClick={handleSaveWorkflowConfiguration}
            >
              {tr("Save")}
            </Button>
          )}
        {canReopenCurrentDocument && (
          <Button
            size="sm"
            variant="default"
            className="whitespace-nowrap gap-2"
            onClick={() => setShowReopenModal(true)}
          >
            {tr("Reopen")}
          </Button>
        )}
        {canObsoleteCurrentDocument && (
          <Button
            size="sm"
            variant="default"
            className="whitespace-nowrap gap-2"
            onClick={handleObsoleteDocument}
          >
            {tr("Obsolete")}
          </Button>
        )}
        {(canRequestControlledCopy || controlledCopyExpired) && (
          <Button
            size="sm"
            variant="outline-emerald"
            className="whitespace-nowrap gap-2"
            onClick={handleRequestControlledCopy}
          >
            {tr("Request Controlled Copy")}
          </Button>
        )}
        {(canRequestUncontrolledCopy || uncontrolledCopyExpired) && (
          <Button
            size="sm"
            variant="outline-emerald"
            className="whitespace-nowrap gap-2"
            onClick={() => {
              if (uncontrolledCopyExpired) {
                setExpiredCopyModalKind("uncontrolled");
                return;
              }
              setIsUncontrolledCopyModalOpen(true);
            }}
            title={uncontrolledCopyContextMessage || undefined}
          >
            {tr("Request Uncontrolled Copy")}
          </Button>
        )}
        {canUploadRevision && (
          <Button
            size="sm"
            variant="outline-emerald"
            className="whitespace-nowrap gap-2"
            onClick={handleUploadRevision}
            disabled={isRevisionUploadLoading}
          >
            {tr("Upload Revision")}
          </Button>
        )}
        {canConfigureNextRevisionNow && (
          <>
            {canConfigureNextRevisionRelatedDocumentsNow && (
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => {
                  setActiveSubTab("relatedDocuments");
                  setIsRelatedDocumentsModalOpen(true);
                }}
              >
                {tr("Select Related Documents")}
              </Button>
            )}
            {canConfigureNextRevisionCorrelatedDocumentsNow && (
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => {
                  setActiveSubTab("correlatedDocuments");
                  setIsCorrelatedDocumentsModalOpen(true);
                }}
              >
                {tr("Select Correlated Documents")}
              </Button>
            )}
            {canConfigureNextRevisionReviewersNow && (
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => {
                  setActiveSubTab("reviewers");
                  setIsReviewerModalOpen(true);
                }}
              >
                {tr("Reviewers")}
              </Button>
            )}
            {canConfigureNextRevisionApproversNow && (
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => {
                  setActiveSubTab("approvers");
                  setIsApproverModalOpen(true);
                }}
              >
                {tr("Approvers")}
              </Button>
            )}
          </>
        )}
      </div>

      {/* Sub-tabs (separate card, shown on General tab) */}
      {activeTab === "general" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <TabNav
            tabs={subTabs}
            activeTab={activeSubTab}
            onChange={(id) => setActiveSubTab(id as SubTabType)}
            variant="simple-underline"
          />

          <div className="p-4 md:p-5">
            {activeSubTab === "revisions" && (
              <DocumentRevisionsTab
                revisions={revisions}
                documentId={document.id}
                navigationMode={revisionWorkspaceMode}
                workspaceReturnPath={revisionWorkspaceReturnPath}
                workspaceState={state?.workspaceState ?? undefined}
                documentAuthor={document.author}
                documentStatus={document.status}
                documentCreated={document.created}
                documentNumber={document.documentNumber}
                formData={detailFormData}
                reviewers={reviewers}
                approvers={approvers}
                relationshipDocs={relatedDocuments}
                correlatedDocuments={correlatedDocuments}
              />
            )}
            {activeSubTab === "reviewers" && (
              canConfigureNextRevisionReviewersNow ? (
                <EditableReviewersTab
                  reviewers={reviewers}
                  onReviewersChange={setReviewers}
                  isModalOpen={isReviewerModalOpen}
                  onModalClose={() => setIsReviewerModalOpen(false)}
                  reviewRequirement={document.reviewRequirement}
                />
              ) : (
                <ReadOnlyReviewersTable reviewers={reviewers} reviewRequirement={document.reviewRequirement} />
              )
            )}
            {activeSubTab === "approvers" && (
              canConfigureNextRevisionApproversNow ? (
                <EditableApproversTab
                  approvers={approvers}
                  onApproversChange={setApprovers}
                  isModalOpen={isApproverModalOpen}
                  onModalClose={() => setIsApproverModalOpen(false)}
                />
              ) : (
                <ReadOnlyApproversTable approvers={approvers} />
              )
            )}
            {activeSubTab === "controlledCopies" && (
              <ControlledCopiesTab
                documentId={document.id}
                onRowClick={handleControlledCopyRowClick}
              />
            )}
            {activeSubTab === "uncontrolledCopies" && (
              <UncontrolledCopiesTab documentId={document.id} />
            )}
            {activeSubTab === "relatedDocuments" && (
              <RelatedDocumentsTab
                relatedDocuments={relatedDocuments}
                onRelatedDocumentsChange={setRelatedDocuments}
              />
            )}
            {activeSubTab === "correlatedDocuments" && (
              <CorrelatedDocumentsTab
                correlatedDocuments={correlatedDocuments}
                onCorrelatedDocumentsChange={setCorrelatedDocuments}
              />
            )}
          </div>
        </div>
      )}

      {(isRelatedDocumentsModalOpen || isCorrelatedDocumentsModalOpen) && (
        <DocumentRelationships
          currentDocumentId={document.id}
          relatedDocuments={relatedDocuments}
          onRelatedDocumentsChange={setRelatedDocuments}
          correlatedDocuments={correlatedDocuments}
          onCorrelatedDocumentsChange={setCorrelatedDocuments}
          isRelatedModalOpen={isRelatedDocumentsModalOpen}
          onRelatedModalClose={() => setIsRelatedDocumentsModalOpen(false)}
          isCorrelatedModalOpen={isCorrelatedDocumentsModalOpen}
          onCorrelatedModalClose={() =>
            setIsCorrelatedDocumentsModalOpen(false)
          }
        />
      )}

      <FormModal
        isOpen={showSaveConfirmModal}
        onClose={() => setShowSaveConfirmModal(false)}
        onConfirm={() => void handleConfirmSaveWorkflowConfiguration()}
        title={tr("Save Next-Revision Configuration?")}
        description={tr("Review the changes below before saving. This only affects the next Draft revision — the current Effective revision is not changed.")}
        confirmText="Save"
        cancelText="Cancel"
        showCancel
        isLoading={isSavingWorkflowConfiguration}
        size="xl"
      >
        {(() => {
          const changes = buildWorkflowConfigChangeSummary();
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

      {/* Publish blocked: a Related Document has a revision in progress not yet Ready for
          Publishing. Informational only -- there is no override/force option. Previously this
          state was set but never rendered anywhere on this page (dead state, silent failure). */}
      <AlertModal
        isOpen={showWarningModal}
        onClose={() => setShowWarningModal(false)}
        onConfirm={() => setShowWarningModal(false)}
        title={tr("Cannot Publish Yet")}
        type="warning"
        confirmText="OK"
        showCancel={false}
        description={
          <div className="space-y-3">
            <p className="font-semibold text-slate-900">
              {tr("One or more Related Documents are not yet Ready for Publishing:")}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-1 text-xs text-slate-700">
              {nonEffectiveDocs.map((doc, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{doc.field}</span>
                  <span className="font-semibold text-amber-600">{doc.message}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              {tr("Bring the listed document(s) to Ready for Publishing first, then publish again.")}
            </p>
          </div>
        }
      />

      <AlertModal
        isOpen={showAuthorHandoffWarning}
        onClose={() => setShowAuthorHandoffWarning(false)}
        onConfirm={() => void persistWorkflowConfiguration()}
        type="warning"
        title={tr("Reassign Author?")}
        description={tr("You are currently the Author of this document. After saving, only the newly assigned Author will be able to Upload Revision — you will lose that ability on this document. Continue?")}
      />

      <AlertModal
        isOpen={showUploadRevisionUnsavedWarning}
        onClose={() => setShowUploadRevisionUnsavedWarning(false)}
        onConfirm={() => {
          setShowUploadRevisionUnsavedWarning(false);
          setIsUploadRevisionModalOpen(true);
        }}
        type="warning"
        title={tr("Unsaved Changes Will Be Discarded")}
        description={tr("You have unsaved changes to Author, Co-Author, Reviewers, Approvers, Related/Correlated Documents, Periodic Review Cycle/Notification or Training. Upload Revision uses the last-saved configuration, not these unsaved edits — continuing will discard them. Click Cancel and Save first if you want them applied to the new revision.")}
        confirmText={tr("Upload Anyway (Discard Unsaved Changes)")}
      />

      <AlertModal
        isOpen={showEditModeConfirmModal}
        onClose={() => setShowEditModeConfirmModal(false)}
        onConfirm={() => {
          setIsEditModeActive(true);
          setShowEditModeConfirmModal(false);
        }}
        type="warning"
        title={hasInProgressUpgradeDraft ? tr("Adjust Upgrade Configuration?") : tr("Edit Revision for Upgrade?")}
        description={
          hasInProgressUpgradeDraft
            ? tr("A Draft upgrade revision is already in progress. These changes (Author, Co-Author, Reviewers, Approvers, Related/Correlated Documents, Periodic Review Cycle/Notification, Training) will be applied to that in-progress Draft. Nothing is saved until you explicitly click Save. Continue?")
            : tr("You are about to configure the next revision (Author, Co-Author, Reviewers, Approvers, Related/Correlated Documents, Periodic Review Cycle/Notification, Training). Nothing is saved until you explicitly click Save. Continue?")
        }
      />

      <UploadRevisionModal
        isOpen={isUploadRevisionModalOpen}
        onClose={() => setIsUploadRevisionModalOpen(false)}
        onConfirm={handleUploadRevisionConfirm}
        documentId={document.id}
        documentName={document.documentName}
        revisionNumber={document.nextDraftRevisionNumber || ""}
        documentType={document.type}
        documentSubType={document.subType ?? undefined}
        canUseTemplate={canUseDocumentTemplate}
        isSubmitting={isRevisionUploadLoading}
      />

      <AlertModal
        isOpen={expiredCopyModalKind !== null}
        onClose={() => setExpiredCopyModalKind(null)}
        onConfirm={() => setExpiredCopyModalKind(null)}
        type="warning"
        showCancel={false}
        confirmText="OK"
        title={tr("Document Expired")}
        description={tr("This document has passed its Valid Until date, so no copy can be requested. Electronic copies are voided automatically when a document expires. Do not use this document.")}
      />

      <OverdueReviewNotice key={document.id} statusCode={document.statusCode} reviewDate={document.reviewDate} documentNumber={document.documentNumber} isLoading={isDetailLoading} />

      {canRequestUncontrolledCopy && (
        <RequestUncontrolledCopyModal
          isOpen={isUncontrolledCopyModalOpen}
          onClose={() => setIsUncontrolledCopyModalOpen(false)}
          documentId={documentId}
          revisionId={latestEffectiveRevisionId || undefined}
        />
      )}

      <ESignatureModal
        isOpen={showObsoleteModal}
        onClose={() => {
          setShowObsoleteModal(false);
          setIsObsoleteSubmitting(false);
        }}
        onConfirm={handleObsoleteConfirm}
        actionTitle="Obsolete Document"
        meaningDisplayName="Obsoleted"
        meaningCode="OBSOLETED"
        targetDetails={{
          code: document.documentNumber,
          title: document.documentName,
          revision: document.revisionNumber,
        }}
        changes={[
          {
            action: "Update Status",
            oldValue: "Active",
            newValue: "Obsoleted",
            category: "status",
          },
        ]}
      />

      <ESignatureModal
        isOpen={showConfigSignModal}
        onClose={() => {
          setShowConfigSignModal(false);
          setIsSavingWorkflowConfiguration(false);
        }}
        onConfirm={handleConfigSignatureConfirm}
        actionTitle="Save Next-Revision Configuration"
        meaningDisplayName="Next Revision Configured"
        meaningCode="NEXT_REVISION_CONFIGURED"
        targetDetails={{
          code: document.documentNumber,
          title: document.documentName,
          revision: document.revisionNumber,
        }}
        changes={buildWorkflowConfigChangeSummary().map((change) => ({
          action: change.label,
          oldValue: change.before,
          newValue: change.after,
          category: "metadata" as const,
        }))}
      />

      <ESignatureModal
        isOpen={showReopenModal}
        onClose={() => {
          setShowReopenModal(false);
          setIsReopenSubmitting(false);
        }}
        onConfirm={handleReopenConfirm}
        actionTitle="Reopen Document"
        meaningDisplayName="Reopened"
        meaningCode="DOCUMENT_REOPENED"
        targetDetails={{
          code: document.documentNumber,
          title: document.documentName,
          revision: document.revisionNumber,
        }}
        changes={[
          {
            action: "Update Status",
            oldValue: localStatus ?? document.status ?? "Closed",
            newValue: "Status before it was closed",
            category: "status",
          },
        ]}
      />
    </div>
  );
};
