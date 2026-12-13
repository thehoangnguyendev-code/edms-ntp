import { trFormat as __ariaTrFormat } from "@/i18n";
import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { ROUTES } from "@/config/routes";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { documentList } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Button } from "@/components/ui/button/Button";
import { Badge, type BadgeColor } from "@/components/ui/badge/Badge";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { FullPageLoading, SectionLoading } from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import type { PortalDropdownMenuProps } from "@/components/ui/dropdown/PortalDropdownMenu";
import { IconInfoCircle, IconPencilMinus, IconPlus, IconHistory, IconSparkles, IconArrowRight, IconFileUpload, IconFilePlus } from "@tabler/icons-react";
import { ChevronRight, Download, MoreVertical, Edit, FileStack } from "lucide-react";
import { formatDateTimeLong, formatDateUS } from "@/utils/format";
import { DocumentFilters } from "@/features/documents/shared/components/DocumentFilters";
import { ExpandedDocumentRow, preloadExpandedDocumentDetails } from "@/features/documents/shared/components/ExpandedDocumentRow";
import { hasDocumentExpansion } from "@/features/documents/shared/rowExpansion";
import { useDocumentServerTable } from "@/features/documents/hooks/useDocumentServerTable";
import { useDocumentPermissions } from "@/features/documents/shared/useDocumentPermissions";
import {
  buildControlledCopyRequestStateFromDocument,
  canRequestControlledCopyFromDocument,
  isDraftDocumentMaster,
} from "@/features/documents/shared/controlledCopyRequest";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { useToast } from "@/components/ui/toast";
import { documentApi } from "@/api/documents";
import { buildDocumentDetailSnapshotState } from "@/features/documents/shared/detailSnapshotHelpers";
import type { DocumentViewType, DocumentListItem } from "@/features/documents/document-list/documentList.types";
import type { SelectOption } from "@/components/ui/select/Select";
import { mapRevisionSummaryFromApi } from "@/features/documents/shared/statusMapping";
import { getStatusBadgeColor } from "@/utils/status";
import { TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { tr } from "@/i18n";

interface DocumentsViewProps {
  viewType: DocumentViewType;
  onViewDocument?: (documentId: string, tab?: string) => void;
}

const getBadgeColor = (statusCode?: string, statusLabel?: string): BadgeColor =>
  getStatusBadgeColor(statusLabel, statusCode) ?? "slate";

const formatCellDate = (value?: string | null) => {
  if (!value) return "-";
  return formatDateUS(value);
};

const clearNewDocumentDraftState = () => {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.removeItem("eqms.documents.new-document.draft");
  window.sessionStorage.removeItem("eqms.documents.new-document.resume");
};

interface RowMenuProps {
  onView: () => void;
  onEdit: () => void | Promise<void>;
  onRequestControlledCopy: () => void;
  isOpen: boolean;
  onClose: () => void;
  position: PortalDropdownMenuProps["position"];
  canEditDocument?: boolean;
  canRequestControlledCopy?: boolean;
}

const RowMenu: React.FC<RowMenuProps> = ({
  onView,
  onEdit,
  onRequestControlledCopy,
  isOpen,
  onClose,
  position,
  canEditDocument,
  canRequestControlledCopy,
}) => {
  return (
    <PortalDropdownMenu isOpen={isOpen} onClose={onClose} position={position}>
      <div className="py-1">
        <DropdownMenuItem icon={<IconInfoCircle className="h-4 w-4" />} onClick={() => { onView(); onClose(); }}>
          {tr("View Detail")}
        </DropdownMenuItem>
        {canEditDocument && (
          <DropdownMenuItem icon={<IconPencilMinus className="h-4 w-4" />} onClick={() => { onEdit(); onClose(); }}>
            {tr("Edit Document")}
          </DropdownMenuItem>
        )}
        {canRequestControlledCopy && (
          <DropdownMenuItem icon={<FileStack className="h-4 w-4" />} onClick={() => { onRequestControlledCopy(); onClose(); }}>
            {tr("Request Controlled Copy")}
          </DropdownMenuItem>
        )}
      </div>
    </PortalDropdownMenu>
  );
};

// "New Document" choice modal card -- a full-surface clickable option, Swiss/minimalist styling
// (soft neutral by default, single accent color revealed only on hover/focus so the two options
// read as equally weighted choices, not a pre-picked "recommended" one).
const NewDocumentChoiceCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: string;
  onClick: () => void;
}> = ({ icon, title, description, cta, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 hover:border-emerald-300 hover:shadow-md hover:shadow-emerald-100/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
  >
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors duration-200 group-hover:bg-emerald-50 group-hover:text-emerald-600">
      {icon}
    </span>

    <span className="mt-3 block text-sm font-semibold text-slate-900">{title}</span>
    <span className="mt-1 block flex-1 text-xs leading-5 text-slate-500">{description}</span>

    <span className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-700 transition-colors duration-200 group-hover:text-emerald-700">
      {cta}
      <IconArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
    </span>
  </button>
);

export const DocumentsView: React.FC<DocumentsViewProps> = ({ viewType, onViewDocument }) => {
  const { user } = useAuth();
  const location = useLocation();
  const { canCreateDocumentShell } = useDocumentPermissions();
  const { showToast } = useToast();
  const { navigateTo, navigateToPrepared, isNavigating } = useNavigateWithLoading();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const [isNewDocChoiceOpen, setIsNewDocChoiceOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [expandedDocumentId, setExpandedDocumentId] = React.useState<string | null>(null);
  const {
    searchQuery,
    setSearchQuery,
    applyFilters,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    businessUnitFilter,
    setBusinessUnitFilter,
    departmentFilter,
    setDepartmentFilter,
    relatedDocumentFilter,
    setRelatedDocumentFilter,
    correlatedDocumentFilter,
    setCorrelatedDocumentFilter,
    templateFilter,
    setTemplateFilter,
    authorFilter,
    setAuthorFilter,
    reviewerFilter,
    setReviewerFilter,
    approverFilter,
    setApproverFilter,
    participantOptions,
    createdFromDate,
    setCreatedFromDate,
    createdToDate,
    setCreatedToDate,
    effectiveFromDate,
    setEffectiveFromDate,
    effectiveToDate,
    setEffectiveToDate,
    validFromDate,
    setValidFromDate,
    validToDate,
    setValidToDate,
    reviewFromDate,
    setReviewFromDate,
    reviewToDate,
    setReviewToDate,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    totalItems,
    totalPages,
    documents,
    isLoading,
    isExporting,
    isLookupLoading,
    error,
    reload,
    sortConfig,
    handleSort,
    clearFilters,
    statusOptions,
    typeOptions,
    businessUnitOptions,
    departmentOptions,
    authorOptions,
    searchAuthors,
    authorFilterDisabled,
    exportDocuments,
  } = useDocumentServerTable({ viewType, currentUser: user });

  const title = viewType === "owned-by-me" ? tr("Documents Owned By Me") : tr("All Documents");
  const fromOwned = viewType === "owned-by-me";
  const showNewDocButton = viewType === "all";
  const canCreateDocument = canCreateDocumentShell;
  const canCurrentUserEditDocument = (doc: DocumentListItem) => {
    // After the DCO saved "Edit Revision for Upgrade", the Author of that (Active) document gets
    // "Edit Document" to go and Upload Revision. The backend decides (author, permission, no open
    // revision, configuration saved); nothing is inferred here.
    if (doc.canEditForUpgrade) return true;
    // Edit Document only applies to a Document Master that is still Draft and has never
    // had a revision created against it yet — once any revision exists, editing moves to
    // the revision workflow itself.
    const isEditableDraft =
      isDraftDocumentMaster(doc.status, doc.statusInfo) && !doc.hasAnyRevision;
    if (!isEditableDraft) return false;

    // The backend evaluates the assigned permissions. Do not infer eligibility
    // from a profile name, role label, or client-side display values.
    return Boolean(doc.canStartInitialAuthoring);
  };
  const isInitialLoading = (isLoading || isLookupLoading) && documents.length === 0;
  const isTableLoading = isLoading && documents.length > 0;

  const navigateToDocument = async (documentId: string, tab?: string) => {
    if (onViewDocument) {
      onViewDocument(documentId, tab);
      return;
    }

    const returnTo = `${location.pathname}${location.search}`;

    try {
      await navigateToPrepared(
        tab === "audit" ? `${ROUTES.DOCUMENTS.DETAIL(documentId)}?tab=audit` : ROUTES.DOCUMENTS.DETAIL(documentId),
        async () => {
          const [detail, auditTrail] = await Promise.all([
            documentApi.getDocumentDetailSnapshot(documentId),
            tab === "audit" ? documentApi.getDocumentAuditTrail(documentId) : Promise.resolve(undefined),
          ]);

          return {
            ...buildDocumentDetailSnapshotState(detail),
            ...(auditTrail ? { preloadedDocumentAuditTrail: auditTrail } : {}),
          };
        },
        { state: { fromOwned, returnTo } },
      );
    } catch (error) {
      console.error("Failed to preload document before navigation", error);
      navigateTo(
        tab === "audit" ? `${ROUTES.DOCUMENTS.DETAIL(documentId)}?tab=audit` : ROUTES.DOCUMENTS.DETAIL(documentId),
        { state: { fromOwned, returnTo } }
      );
    }
  };

  const handleExpandDocument = (documentId: string) => {
    setExpandedDocumentId(expandedDocumentId === documentId ? null : documentId);
  };

  const mapRelationDocument = (doc: any) => ({
    id: String(doc.id || ""),
    documentNumber: String(doc.documentNumber || ""),
    created: String(doc.created || doc.createdDate || ""),
    openedBy: String(doc.openedBy || ""),
    documentName: String(doc.documentName || ""),
    status: String(doc.status || ""),
    type: String(doc.type || ""),
    revisionNumber: String(doc.revisionNumber || ""),
    department: String(doc.department || ""),
    authorCoAuthor: String(doc.author || ""),
    effectiveDate: String(doc.effectiveDate || ""),
    validUntil: String(doc.validUntil || ""),
  });

  const mapRevisionSummaryToLocal = (revision: any) => {
    const mapped = mapRevisionSummaryFromApi({
      id: String(revision.id || ""),
      revisionNumber: String(revision.revisionNumber || ""),
      created: String(revision.created || ""),
      openedBy: String(revision.openedBy || ""),
      revisionName: String(revision.revisionName || ""),
      status: String(revision.status || ""),
      statusCode: revision.statusCode,
      statusInfo: revision.statusInfo,
    });

    return {
      id: mapped.id,
      revisionNumber: mapped.revisionNumber,
      created: mapped.created,
      openedBy: mapped.openedBy,
      revisionName: mapped.revisionName,
      // As the server gave it: the label, with its code. (This used to be the badge key, which the next screen then read back as if it were a status.)
      status: mapped.status,
      statusCode: mapped.statusCode,
      statusInfo: revision.statusInfo,
    };
  };

  const handleEditDocument = async (documentId: string) => {
    clearNewDocumentDraftState();
    try {
      await navigateToPrepared(
        ROUTES.DOCUMENTS.EDIT(documentId),
        async () => {
          const detail = await documentApi.getDocumentDetailSnapshot(documentId);
          const reviewers = (detail.reviewers || []).map((item) => ({
            id: item.id,
            fullName: item.fullName || "",
            username: item.username || "",
            position: item.position || "",
            email: item.email || "",
            department: item.department || "",
            order: item.sequenceOrder || 1,
          }));
          const approvers = (detail.approvers || []).map((item) => ({
            id: item.id,
            fullName: item.fullName || "",
            username: item.username || "",
            position: item.position || "",
            email: item.email || "",
            department: item.department || "",
          }));
          const revisions = (detail.revisions || []).map(mapRevisionSummaryToLocal);

          return {
            ...buildDocumentDetailSnapshotState(detail),
            documentData: {
              id: detail.id,
              screenMode: "edit",
              documentNumber: detail.documentNumber || "",
              createdDateTime: detail.created || "",
              openedBy: detail.openedBy || "",
              isSaved: true,
              isWorkflowSaved: true,
              status: detail.status,
              formData: {
                documentName: detail.documentName || "",
                type: detail.type || "",
                author: detail.author || "",
                coAuthors: (detail.coAuthors || []).map((item) => item.id).filter(Boolean),
                businessUnit: detail.businessUnit || "",
                department: detail.department || "",
                knowledgeBase: detail.knowledgeBase || "",
                subType: detail.subType || "",
                periodicReviewCycle: detail.periodicReviewCycle || 0,
                periodicReviewNotification: detail.periodicReviewNotification || 0,
                language: detail.language || "English",
                reviewDate: detail.reviewDate || "",
                description: detail.description || "",
                isTemplate: Boolean(detail.isTemplate),
                titleLocalLanguage: detail.titleLocalLanguage || "",
              },
              reviewers,
              approvers,
              relationshipDocs: (detail.relatedDocuments || []).map(mapRelationDocument),
              correlatedDocuments: (detail.correlatedDocuments || []).map(mapRelationDocument),
              revisions,
            },
          };
        },
        { state: {} },
      );
    } catch (error) {
      console.error("Failed to load document detail before edit", error);
      navigateTo(ROUTES.DOCUMENTS.EDIT(documentId), {
        state: {
          documentData: {
            id: documentId,
            screenMode: "edit",
            status: "Draft",
            isSaved: true,
          },
        },
      });
    }
  };

  const handleRequestControlledCopy = (doc: DocumentListItem) => {
    if (!canRequestControlledCopyFromDocument(doc)) {
      showToast({
        type: "error",
        title: tr("Request unavailable"),
        message: tr("Request Controlled Copy is only available when the document has an Effective revision."),
        duration: 3000,
      });
      return;
    }

    navigateTo(ROUTES.DOCUMENTS.CONTROLLED_COPIES.REQUEST, {
      state: buildControlledCopyRequestStateFromDocument(doc),
    });
  };

  

  const visibleAuthorOptions = authorOptions as SelectOption[];
  const canRequestControlledCopyForRow = (doc: DocumentListItem) => Boolean(doc.canRequestControlledCopy);

  type Row = DocumentListItem;
  const renderYesNo = (value?: boolean) =>
    value ? <span className="text-emerald-600 font-medium">{tr("Yes")}</span> : <span className="text-slate-400">{tr("No")}</span>;
  const renderNames = (names?: string[]) =>
    names && names.length > 0 ? <span title={names.join(", ")}>{names.join(", ")}</span> : "-";
  const documentColumns: DataTableColumn<Row>[] = [
    {
      id: "expand",
      header: "",
      label: "Expand",
      locked: true,
      headerClassName: TABLE_STYLES.headerCell36,
      cell: (doc) =>
        hasDocumentExpansion(doc) ? (
          <button
            type="button"
            onClick={() => handleExpandDocument(doc.id)}
            // Fetch the document's revisions as soon as the pointer reaches the chevron, so the row opens with them.
            onPointerEnter={() => expandedDocumentId !== doc.id && preloadExpandedDocumentDetails({ documentId: doc.id })}
            onPointerDown={() => expandedDocumentId !== doc.id && preloadExpandedDocumentDetails({ documentId: doc.id })}
            onFocus={() => expandedDocumentId !== doc.id && preloadExpandedDocumentDetails({ documentId: doc.id })}
            aria-label={__ariaTrFormat("{v1} document {v2}", { v1: expandedDocumentId === doc.id ? tr("Collapse") : tr("Expand"), v2: doc.documentNumber })}
            aria-expanded={expandedDocumentId === doc.id}
            className="inline-flex items-center justify-center h-5 w-5 rounded-lg transition-colors hover:bg-slate-200"
          >
            <ChevronRight className={cn("h-3.5 w-3.5 text-slate-500 transition-transform", expandedDocumentId === doc.id ? "rotate-90" : "rotate-0")} />
          </button>
        ) : null,
    },
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cellClassName: TABLE_STYLES.cell30, cell: (_doc, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    {
      id: "documentNumber",
      header: tr("Document Number"),
      label: tr("Document Number"),
      sort: { direction: sortConfig.key === "documentNumber" ? sortConfig.direction : undefined, onSort: () => handleSort("documentNumber") },
      cellClassName: TABLE_STYLES.cell27,
      cell: (doc) => (
        <button type="button" className="cursor-pointer text-left hover:underline focus-visible:underline focus-visible:outline-none" onClick={() => { void navigateToDocument(doc.id); }}>
          {doc.documentNumber}
        </button>
      ),
    },
    { id: "created", header: "Created", label: "Created", sort: { direction: sortConfig.key === "created" ? sortConfig.direction : undefined, onSort: () => handleSort("created") }, cellClassName: "text-slate-600 whitespace-nowrap", cell: (doc) => formatDateTimeLong(doc.created) },
    { id: "openedBy", header: "Opened By", label: "Opened By", sort: { direction: sortConfig.key === "openedBy" ? sortConfig.direction : undefined, onSort: () => handleSort("openedBy") }, cellClassName: "text-slate-700 whitespace-nowrap", cell: (doc) => doc.openedBy || "-" },
    { id: "title", header: tr("Document Name"), label: tr("Document Name"), sort: { direction: sortConfig.key === "title" ? sortConfig.direction : undefined, onSort: () => handleSort("title") }, cellClassName: TABLE_STYLES.cell28, cell: (doc) => doc.documentName || "-" },
    { id: "status", header: "Status", label: "Status", sort: { direction: sortConfig.key === "status" ? sortConfig.direction : undefined, onSort: () => handleSort("status") }, cell: (doc) => <Badge color={getBadgeColor(doc.statusCode, doc.status)} size="sm">{doc.status}</Badge> },
    { id: "type", header: tr("Document Type"), label: tr("Document Type"), sort: { direction: sortConfig.key === "type" ? sortConfig.direction : undefined, onSort: () => handleSort("type") }, cellClassName: "text-slate-700 whitespace-nowrap", cell: (doc) => doc.type || "-" },
    { id: "relatedDocuments", header: tr("Related Document"), label: tr("Related Document"), cell: (doc) => renderYesNo(doc.hasRelatedDocuments) },
    { id: "correlatedDocuments", header: tr("Correlated Document"), label: tr("Correlated Document"), cell: (doc) => renderYesNo(doc.hasCorrelatedDocuments) },
    { id: "template", header: "Template", label: "Template", cell: (doc) => renderYesNo(doc.isTemplate) },
    { id: "businessUnit", header: tr("Business Unit"), label: tr("Business Unit"), sort: { direction: sortConfig.key === "businessUnit" ? sortConfig.direction : undefined, onSort: () => handleSort("businessUnit") }, cellClassName: "text-slate-700 whitespace-nowrap", cell: (doc) => doc.businessUnit || "-" },
    { id: "department", header: "Department", label: "Department", sort: { direction: sortConfig.key === "department" ? sortConfig.direction : undefined, onSort: () => handleSort("department") }, cellClassName: "text-slate-700 whitespace-nowrap", cell: (doc) => doc.department || "-" },
    { id: "author", header: "Author", label: "Author", sort: { direction: sortConfig.key === "author" ? sortConfig.direction : undefined, onSort: () => handleSort("author") }, cellClassName: "text-slate-700 whitespace-nowrap", cell: (doc) => doc.author || "-" },
    { id: "effectiveDate", header: tr("Effective Date"), label: tr("Effective Date"), sort: { direction: sortConfig.key === "effectiveDate" ? sortConfig.direction : undefined, onSort: () => handleSort("effectiveDate") }, cellClassName: "text-slate-600 whitespace-nowrap", cell: (doc) => formatCellDate(doc.effectiveDate) },
    { id: "validUntil", header: tr("Valid Until"), label: tr("Valid Until"), sort: { direction: sortConfig.key === "validUntil" ? sortConfig.direction : undefined, onSort: () => handleSort("validUntil") }, cellClassName: "text-slate-600 whitespace-nowrap", cell: (doc) => formatCellDate(doc.validUntil) },
    { id: "reviewDate", header: tr("Review Date"), label: tr("Review Date"), sort: { direction: sortConfig.key === "reviewDate" ? sortConfig.direction : undefined, onSort: () => handleSort("reviewDate") }, cellClassName: "text-slate-600 whitespace-nowrap", cell: (doc) => formatCellDate(doc.reviewDate) },
    { id: "reviewers", header: "Reviewers", label: "Reviewers", sort: { direction: sortConfig.key === "reviewers" ? sortConfig.direction : undefined, onSort: () => handleSort("reviewers") }, cellClassName: "text-slate-700", cell: (doc) => renderNames(doc.reviewerNames) },
    { id: "approvers", header: "Approvers", label: "Approvers", sort: { direction: sortConfig.key === "approvers" ? sortConfig.direction : undefined, onSort: () => handleSort("approvers") }, cellClassName: "text-slate-700", cell: (doc) => renderNames(doc.approverNames) },
  ];
  const documentsAction: DataTableAction<Row> = {
    header: "Action",
    cell: (doc) => (
      <div onClick={(e) => e.stopPropagation()}>
        <button
          ref={getRef(doc.id)}
          onClick={(e) => toggle(doc.id, e)}
          className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors"
          aria-label={tr("More actions")}
        >
          <MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
        </button>
        <RowMenu
          onView={() => {
            void navigateToDocument(doc.id);
          }}
          onEdit={() => {
            // An Active document being upgraded is not an initial draft: the Author goes to its
            // detail page, where Upload Revision is offered once the DCO saved the configuration.
            if (doc.canEditForUpgrade) {
              void navigateToDocument(doc.id);
              return;
            }
            void handleEditDocument(doc.id);
          }}
          onRequestControlledCopy={() => {
            handleRequestControlledCopy(doc);
          }}
          isOpen={openId === doc.id}
          onClose={close}
          position={position}
          canEditDocument={canCurrentUserEditDocument(doc)}
          canRequestControlledCopy={canRequestControlledCopyForRow(doc)}
        />
      </div>
    ),
  };
  const { layout: documentLayout, control: documentControl } = useCustomColumnLayout("documents.list", documentColumns, documentsAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      {(isNavigating || isInitialLoading) && <FullPageLoading text="Loading documents..." />}

      <PageHeader
        title={title}
        breadcrumbItems={documentList(navigateTo, fromOwned ? "owned" : undefined)}
        actions={
          <>
            <Button
              onClick={() => setIsExportOpen(true)}
              variant="outline"
              size="sm"
              className="whitespace-nowrap gap-2"
              disabled={isExporting}
            >
              {isExporting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-600" />
                  {tr("Exporting...")}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  {tr("Export")}
                </>
              )}
            </Button>
            {showNewDocButton && canCreateDocument && (
              <Button onClick={() => setIsNewDocChoiceOpen(true)} size="sm" className="whitespace-nowrap gap-2">
                <IconPlus className="h-4 w-4" />
                {tr("New Document")}
              </Button>
            )}
          </>
        }
      />

      <FormModal
        isOpen={isNewDocChoiceOpen}
        onClose={() => setIsNewDocChoiceOpen(false)}
        title={tr("New Document")}
        description={tr("Choose how this document should be created.")}
        showFooter={false}
        size="xl"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <NewDocumentChoiceCard
            icon={<IconFilePlus className="h-5 w-5" />}
            title={tr("New Document")}
            description={tr("Create a brand-new document and take it through the normal Draft, Review, Approval and Publishing workflow.")}
            cta={tr("Start from scratch")}
            onClick={() => {
              setIsNewDocChoiceOpen(false);
              clearNewDocumentDraftState();
              navigateTo(ROUTES.DOCUMENTS.NEW);
            }}
          />

          <NewDocumentChoiceCard
            icon={<IconFileUpload className="h-5 w-5" />}
            title={tr("Legacy Import")}
            description={tr("Bring in a document that already exists outside the system (e.g. a paper original) — one revision, or its entire historical revision chain — publishing it directly as Effective.")}
            cta={tr("Import existing document")}
            onClick={() => {
              setIsNewDocChoiceOpen(false);
              navigateTo(ROUTES.DOCUMENTS.LEGACY_IMPORT);
            }}
          />
        </div>
      </FormModal>

      <TableExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        dataset="documents"
        title={tr("Documents")}
        totalRecords={totalItems}
        onExport={exportDocuments}
      />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
        <div className="p-4 md:p-5 flex-1 flex flex-col">
          <DocumentFilters
            filterTrailing={documentControl}
            onApplyFilters={applyFilters}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            statusFilter={statusFilter as any}
            onStatusChange={(value) => setStatusFilter(value as any)}
            typeFilter={typeFilter as any}
            onTypeChange={(value) => setTypeFilter(value as any)}
            departmentFilter={departmentFilter}
            onDepartmentChange={setDepartmentFilter}
            relatedDocumentFilter={relatedDocumentFilter}
            onRelatedDocumentFilterChange={setRelatedDocumentFilter}
            correlatedDocumentFilter={correlatedDocumentFilter}
            onCorrelatedDocumentFilterChange={setCorrelatedDocumentFilter}
            templateFilter={templateFilter}
            onTemplateFilterChange={setTemplateFilter}
            showReviewerFilter
            showApproverFilter
            reviewerFilter={reviewerFilter}
            onReviewerChange={setReviewerFilter}
            approverFilter={approverFilter}
            onApproverChange={setApproverFilter}
            participantOptions={participantOptions}
            authorFilter={authorFilter}
            onAuthorChange={(value) => {
              if (!authorFilterDisabled) {
                setAuthorFilter(value);
              }
            }}
            createdFromDate={createdFromDate}
            onCreatedFromDateChange={setCreatedFromDate}
            createdToDate={createdToDate}
            onCreatedToDateChange={setCreatedToDate}
            effectiveFromDate={effectiveFromDate}
            onEffectiveFromDateChange={setEffectiveFromDate}
            effectiveToDate={effectiveToDate}
            onEffectiveToDateChange={setEffectiveToDate}
            validFromDate={validFromDate}
            onValidFromDateChange={setValidFromDate}
            validToDate={validToDate}
            onValidToDateChange={setValidToDate}
            reviewFromDate={reviewFromDate}
            onReviewFromDateChange={setReviewFromDate}
            reviewToDate={reviewToDate}
            onReviewToDateChange={setReviewToDate}
            businessUnitFilter={businessUnitFilter}
            onBusinessUnitChange={setBusinessUnitFilter}
            onClearFilters={clearFilters}
            authorFilterDisabled={authorFilterDisabled}
            statusOptions={statusOptions}
            typeOptions={typeOptions}
            businessUnitOptions={businessUnitOptions}
            departmentOptions={departmentOptions}
            authorOptions={visibleAuthorOptions}
            onAuthorSearch={searchAuthors}
            showCard={false}
          />

          <div className="flex-1 flex flex-col relative">
            {isTableLoading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center transition-all duration-300 rounded-xl">
                <SectionLoading text="Searching..." minHeight="150px" />
              </div>
            )}

            <div className="overflow-hidden flex flex-col flex-1 transition-all duration-300 relative">
              <DataTable
                rows={documents}
                getRowKey={(doc) => doc.id}
                columns={documentLayout.columns}
                columnLayout={documentLayout}
                action={documentsAction}
                isLoading={isLoading}
                expandedRow={{
                  isExpanded: (doc) => expandedDocumentId === doc.id && hasDocumentExpansion(doc),
                  render: (doc) => (
                    <ExpandedDocumentRow
                      revision={doc}
                      isExpanded={true}
                      visibleColumnsLength={documentLayout.columns.length + 1}
                      hasDocs={hasDocumentExpansion(doc)}
                      documentId={doc.id}
                    />
                  ),
                  asRow: false,
                }}
                emptyState={
                  error ? (
                    <TableEmptyState
                      role="alert"
                      title={tr("Unable to load documents")}
                      description={error}
                      action={
                        <Button size="sm" variant="outline" onClick={reload}>
                          {tr("Retry")}
                        </Button>
                      }
                    />
                  ) : (
                    <TableEmptyState
                      title="No Documents Found"
                      description="We couldn't find any documents matching your filters. Try adjusting your search criteria."
                    />
                  )
                }
                pagination={
                  totalItems > 0 ? (
                    <div className="border-t border-slate-200">
                      <TablePagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={totalItems}
                        itemsPerPage={itemsPerPage}
                        isLoading={isTableLoading}
                        onPageChange={setCurrentPage}
                        onItemsPerPageChange={(value) => {
                          setItemsPerPage(value);
                        }}
                        itemsPerPageOptions={[10, 20, 50]}
                      />
                    </div>
                  ) : undefined
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
