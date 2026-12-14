import React, { useState } from "react";
import { RevisionRowMenu, revisionMenuActions } from "./RevisionRowMenu";
import { useRevisionRowActions } from "./useRevisionRowActions";
import { useLocation } from "react-router-dom";
import { ROUTES } from '@/config/routes';
import {
  Download,
  FilePlusCorner,
  Globe,
  Goal,
} from "lucide-react";
import { Button } from '@/components/ui/button/Button';
import { Badge, type BadgeColor } from '@/components/ui/badge';
import { DocumentFilters } from "@/features/documents/shared/components/DocumentFilters";
import { cn } from '@/components/ui/utils';
import { IconChalkboardTeacher, IconArrowBarToRight, IconShare2, IconArrowBadgeRight } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { revisionList } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { SectionLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useRevisionServerTable } from "@/features/documents/hooks/useRevisionServerTable";
import { useAuth } from "@/contexts/AuthContext";
import { RevisionTableView, TableColumn, useRevisionColumnLayout } from "@/features/documents/shared/components/RevisionTableView";
import { documentApi } from "@/api/documents";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast";
import { formatRevisionDocumentDisplayLabel } from "@/features/documents/shared/documentDisplay";
import { getStatusBadgeColor } from "@/utils/status";
import {
  buildRevisionWorkspaceNavigationState,
  buildRevisionWorkspaceSourceState,
} from "@/features/documents/shared/navigationContext";

import type { Revision } from "@/features/documents/document-revisions/views/revisionViews.types";
import { mapStatusToStatusType } from "@/utils/status";
import { tr } from "@/i18n";

const getBadgeColor = (statusCode?: string, statusLabel?: string): BadgeColor =>
  getStatusBadgeColor(statusLabel, statusCode) ?? "slate";

// --- Types ---

// Default columns configuration
const DEFAULT_COLUMNS: TableColumn[] = [
  { id: "no", label: "No.", visible: true, order: 0, locked: true },
  { id: "documentNumber", get label() { return tr("Document Number"); }, visible: true, order: 1 },
  { id: "revisionNumber", get label() { return tr("Revision Number"); }, visible: true, order: 2 },
  { id: "created", label: "Created", visible: true, order: 3 },
  { id: "openedBy", label: "Opened By", visible: true, order: 4 },
  { id: "revisionName", get label() { return tr("Revision Name"); }, visible: true, order: 5 },
  { id: "state", label: "Status", visible: true, order: 6 },
  { id: "documentName", get label() { return tr("Document Name"); }, visible: true, order: 7 },
  { id: "type", get label() { return tr("Document Type"); }, visible: true, order: 8 },
  { id: "relatedDocuments", get label() { return tr("Related Document"); }, visible: true, order: 9 },
  { id: "correlatedDocuments", get label() { return tr("Correlated Document"); }, visible: true, order: 10 },
  { id: "template", label: "Template", visible: true, order: 11 },
  { id: "businessUnit", get label() { return tr("Business Unit"); }, visible: true, order: 12 },
  { id: "department", label: "Department", visible: true, order: 13 },
  { id: "author", label: "Author", visible: true, order: 14 },
  { id: "effectiveDate", get label() { return tr("Effective Date"); }, visible: true, order: 15 },
  { id: "validUntil", get label() { return tr("Valid Until"); }, visible: true, order: 16 },
  { id: "trainingNumber", get label() { return tr("Training Number"); }, visible: true, order: 17 },
  { id: "action", label: "Action", visible: true, order: 18, locked: true },
];

// --- Main Component ---
export const RevisionListView: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const { navigateTo, navigateToPrepared, isNavigating: isRouteNavigating } = useNavigateWithLoading();
  const { showToast } = useToast();

  const [columns, setColumns] = useState<TableColumn[]>(() => [...DEFAULT_COLUMNS]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [showESignModal, setShowESignModal] = useState(false);
  const [selectedRevisionForPublish, setSelectedRevisionForPublish] = useState<Revision | null>(null);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [warningMessage, setWarningMessage] = useState("");
  const [nonEffectiveDocs, setNonEffectiveDocs] = useState<Array<{ field: string; message: string }>>([]);
  const [isNavigating, setIsNavigating] = useState(false);

  const {
    searchQuery,
    setSearchQuery,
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
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    totalItems,
    totalPages,
    revisions,
    isLoading: isTableLoading,
    error,
    sortConfig,
    handleSort,
    clearFilters: handleClearFilters,
    isExporting,
    exportRevisions,
    statusOptions,
    typeOptions,
    businessUnitOptions,
    departmentOptions,
    authorOptions,
    searchAuthors,
    reload,
  } = useRevisionServerTable({ viewType: "all", currentUser: user });

  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();

  const startIndex = (currentPage - 1) * itemsPerPage;

  const handleNewRevision = (revision: Revision) => {
    const parentDocumentId = String((revision as any).documentId || (revision as any).parentDocumentId || revision.documentNumber || revision.id);
    close();
    navigateTo(ROUTES.DOCUMENTS.REVISIONS.CREATE, {
      state: buildRevisionWorkspaceNavigationState({
        from: location.pathname + location.search,
        returnTo: ROUTES.DOCUMENTS.REVISIONS.ALL,
        workspaceMode: "create",
        revisionId: revision.id,
        sourceRevisionId: revision.id,
        documentId: parentDocumentId,
        parentDocumentId,
        revisionNumber: revision.revisionNumber,
        revisionCreated: revision.created,
        revisionOpenedBy: revision.openedBy,
        documentNumber: revision.documentNumber,
        documentName: revision.documentName,
        documentAuthor: revision.author,
        documentStatus: revision.status,
        workspaceState: buildRevisionWorkspaceSourceState({
          id: parentDocumentId,
          documentNumber: revision.documentNumber,
          documentName: revision.documentName,
          revisionNumber: revision.revisionNumber,
          created: revision.created,
          openedBy: revision.openedBy,
          author: revision.author,
          businessUnit: revision.businessUnit,
          department: revision.department,
          coAuthors: (revision as any).coAuthors || [],
          knowledgeBase: (revision as any).knowledgeBase || "",
          subType: (revision as any).subType || "",
          periodicReviewCycle: (revision as any).periodicReviewCycle,
          periodicReviewNotification: (revision as any).periodicReviewNotification,
          language: (revision as any).language || "",
          reviewDate: (revision as any).reviewDate || "",
          description: (revision as any).description || "",
          isTemplate: Boolean((revision as any).isTemplate),
          titleLocalLanguage: (revision as any).titleLocalLanguage || "",
          type: revision.type,
        }),
      }),
    });
  };

  const handlePublishConfirm = async (signature: {
    username: string;
    password: string;
    reason: string;
    signatureToken?: string;
  }) => {
    if (!selectedRevisionForPublish) return;

    try {
      setIsNavigating(true);
      setShowESignModal(false);
      await executePublish(selectedRevisionForPublish.id, {
        reason: signature.reason,
        comment: signature.reason,
        signatureToken: signature.signatureToken as string,
      });
    } catch (error) {
      console.error("Failed to publish revision", error);
      showToast({
        type: "error",
        title: tr("Publish failed"),
        message: (error as any)?.response?.data?.message || "Failed to publish revision.",
      });
      setSelectedRevisionForPublish(null);
      setIsNavigating(false);
    }
  };

  const executePublish = async (revisionId: string, params: {
    reason: string;
    comment: string;
    signatureToken: string;
  }) => {
    try {
      await documentApi.publishRevision(revisionId, params);
      showToast({
        type: "success",
        title: tr("Revision published"),
        message: tr("The revision was published and is now Effective."),
      });
      await Promise.resolve(reload());
      setSelectedRevisionForPublish(null);
    } catch (error) {
      const responseData = (error as any)?.response?.data;
      if (responseData?.error?.code === "RELATED_DOCUMENTS_NOT_READY") {
        // Hard block, no override: a Related Document has a revision in progress that has not
        // yet reached Ready for Publishing. Informational only -- there is no "publish anyway".
        setIsNavigating(false);
        setWarningMessage(responseData.error.message);
        setNonEffectiveDocs(responseData.error.details || []);
        setShowWarningModal(true);
      } else {
        console.error("Failed to publish revision", error);
        showToast({
          type: "error",
          title: tr("Publish failed"),
          message: responseData?.error?.message || responseData?.message || "Failed to publish revision.",
        });
        setSelectedRevisionForPublish(null);
        setIsNavigating(false);
      }
    } finally {
      setIsNavigating(false);
    }
  };

  // A controlled-document template has no Publishing Workspace: it is published directly (signature,
  // then Effective) and stays as its Word file.
  const handlePublish = (revision: Revision) => {
    if (revision.isTemplate) {
      setSelectedRevisionForPublish(revision);
      setShowESignModal(true);
      return;
    }
    navigateTo(ROUTES.DOCUMENTS.REVISIONS.PUBLISHING(revision.id), {
      state: {
        from: location.pathname + location.search,
        returnTo: location.pathname + location.search,
        workspaceReturnPath: location.pathname + location.search,
      },
    });
  };

  const { viewRevision, runRowAction } = useRevisionRowActions({
    from: ROUTES.DOCUMENTS.REVISIONS.ALL,
    navigateTo,
    navigateToPrepared,
    onPublish: handlePublish,
  });

  // Render column cell
  const renderCell = (
    column: TableColumn,
    revision: Revision,
    index: number,
  ) => {
    switch (column.id) {
      case "no":
        return startIndex + index + 1;
      case "documentNumber":
        return (
          <span className="font-medium text-emerald-600">
            {revision.documentNumber}
          </span>
        );
      case "revisionNumber":
        return revision.revisionNumber;
      case "created":
        return revision.created;
      case "openedBy":
        return revision.openedBy;
      case "revisionName":
        return <span className="font-medium text-slate-900">{revision.revisionName}</span>;
      case "state":
        return (
          <Badge color={getBadgeColor(revision.statusCode, revision.status)} size="sm">
            {revision.statusInfo?.name ?? revision.status}
          </Badge>
        );
      case "documentName":
        return <span className="text-slate-600">{formatRevisionDocumentDisplayLabel(revision.displayLabel, revision.documentNumber, revision.documentName)}</span>;
      case "type":
        return revision.type;
      case "relatedDocuments":
        return revision.hasRelatedDocuments ? (
          <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">{tr("Yes")}</span>
        ) : (
          <span className="text-slate-600 font-medium">{tr("No")}</span>
        );
      case "correlatedDocuments":
        return revision.hasCorrelatedDocuments ? (
          <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">{tr("Yes")}</span>
        ) : (
          <span className="text-slate-600 font-medium">{tr("No")}</span>
        );
      case "template":
        return revision.isTemplate ? (
          <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">{tr("Yes")}</span>
        ) : (
          <span className="text-slate-600 font-medium">{tr("No")}</span>
        );
      case "businessUnit":
        return revision.businessUnit;
      case "department":
        return revision.department;
      case "author":
        return revision.author;
      case "effectiveDate":
        return revision.effectiveDate;
      case "validUntil":
        return revision.validUntil;
      case "trainingNumber":
        return revision.trainingNumber ?? "";
      default:
        return null;
    }
  };

  const { layout: revisionLayout, control: revisionControl } = useRevisionColumnLayout("documents.revisions.list", {
    columns,
    sortConfig,
    onSort: handleSort,
    renderCell,
    expandedRowId,
    onExpandRow: setExpandedRowId,
    onViewItem: viewRevision,
  });

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      {(isRouteNavigating || isNavigating) && <FullPageLoading text="Loading..." />}
      {/* Header */}
      <TableExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        dataset="revisions"
        title={tr("Revisions")}
        totalRecords={totalItems}
        onExport={exportRevisions}
      />

      <PageHeader
        title={tr("All Revisions")}
        breadcrumbItems={revisionList(navigateTo)}
        actions={
          <Button
            onClick={() => setIsExportOpen(true)}
            variant="outline"
            size="sm"
            className="whitespace-nowrap gap-2 self-start md:self-auto"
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
        }
      />

      {/* Unified Content Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
        {/* Main Content Area (Filters + Table) */}
        <div className="p-4 md:p-5 flex-1 flex flex-col">
          <DocumentFilters
            showCard={false}
            searchQuery={searchQuery}
            onSearchChange={(value) => {
              setSearchQuery(value);
              setCurrentPage(1);
            }}
            statusFilter={statusFilter}
            onStatusChange={(value) => {
              setStatusFilter(value);
              setCurrentPage(1);
            }}
            typeFilter={typeFilter}
            onTypeChange={(value) => {
              setTypeFilter(value);
              setCurrentPage(1);
            }}
            businessUnitFilter={businessUnitFilter}
            onBusinessUnitChange={(value) => {
              setBusinessUnitFilter(value);
              setCurrentPage(1);
            }}
            departmentFilter={departmentFilter}
            onDepartmentChange={(value) => {
              setDepartmentFilter(value);
              setCurrentPage(1);
            }}
            authorFilter={authorFilter}
            onAuthorChange={(value) => {
              setAuthorFilter(value);
              setCurrentPage(1);
            }}
            createdFromDate={createdFromDate}
            onCreatedFromDateChange={(dateStr) => {
              setCreatedFromDate(dateStr);
              setCurrentPage(1);
            }}
            createdToDate={createdToDate}
            onCreatedToDateChange={(dateStr) => {
              setCreatedToDate(dateStr);
              setCurrentPage(1);
            }}
            effectiveFromDate={effectiveFromDate}
            onEffectiveFromDateChange={(dateStr) => {
              setEffectiveFromDate(dateStr);
              setCurrentPage(1);
            }}
            effectiveToDate={effectiveToDate}
            onEffectiveToDateChange={(dateStr) => {
              setEffectiveToDate(dateStr);
              setCurrentPage(1);
            }}
            validFromDate={validFromDate}
            onValidFromDateChange={(dateStr) => {
              setValidFromDate(dateStr);
              setCurrentPage(1);
            }}
            validToDate={validToDate}
            onValidToDateChange={(dateStr) => {
              setValidToDate(dateStr);
              setCurrentPage(1);
            }}
            showTypeFilter={true}
            showDepartmentFilter={true}
            relatedDocumentFilter={relatedDocumentFilter}
            onRelatedDocumentFilterChange={(value) => {
              setRelatedDocumentFilter(value);
              setCurrentPage(1);
            }}
            correlatedDocumentFilter={correlatedDocumentFilter}
            onCorrelatedDocumentFilterChange={(value) => {
              setCorrelatedDocumentFilter(value);
              setCurrentPage(1);
            }}
            templateFilter={templateFilter}
            onTemplateFilterChange={(value) => {
              setTemplateFilter(value);
              setCurrentPage(1);
            }}
            filterTrailing={revisionControl}
            onClearFilters={handleClearFilters}
            statusOptions={statusOptions}
            typeOptions={typeOptions}
            businessUnitOptions={businessUnitOptions}
            departmentOptions={departmentOptions}
            authorOptions={authorOptions}
            onAuthorSearch={searchAuthors}
          />

          {/* Table Section */}
          <div className="flex-1 flex flex-col relative">
            {isTableLoading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center transition-all duration-300 rounded-xl">
                <SectionLoading text="Searching..." minHeight="150px" />
              </div>
            )}

            <div className={cn(
              "border border-slate-200 rounded-xl overflow-hidden flex flex-col flex-1 bg-white transition-all duration-300 relative",
              isTableLoading && "blur-[2px] opacity-80 pointer-events-none"
            )}>
              <RevisionTableView
                revisions={revisions}
                columnLayout={revisionLayout}
                columns={columns}
                expandedRowId={expandedRowId}
                sortConfig={sortConfig}
                currentPage={currentPage}
                itemsPerPage={itemsPerPage}
                isTableLoading={isTableLoading}
                totalItems={totalItems}
                totalPages={totalPages}
                onExpandRow={setExpandedRowId}
                onSort={handleSort}
                onPageChange={setCurrentPage}
                onItemsPerPageChange={setItemsPerPage}
                renderCell={renderCell}
                getMenuActions={revisionMenuActions}
                onViewItem={viewRevision}
                scrollerRef={scrollerRef}
                dragEvents={dragEvents}
                isDragging={isDragging}
                dropdownRef={getRef}
                dropdownToggle={toggle}
                emptyStateTitle={tr("No Revisions Found")}
                emptyStateMessage={tr("We couldn't find any revision records matching your filters. Try adjusting your search criteria or clear filters.")}
              />
            </div>
          </div>
        </div>
      </div>

      <RevisionRowMenu
        revision={openId ? revisions.find((revision) => revision.id === openId) : null}
        isOpen={openId !== null}
        onClose={close}
        position={position}
        onAction={runRowAction}
      />

      {/* E-Signature Modal for Publish action */}
      <ESignatureModal
        isOpen={showESignModal}
        onClose={() => {
          setShowESignModal(false);
          setSelectedRevisionForPublish(null);
        }}
        onConfirm={handlePublishConfirm}
        actionTitle="Publish Document"
        meaningDisplayName="Published"
        meaningCode="PUBLISHED"
        changes={[
          {
            action: "Update Status",
            oldValue: "Ready for Publishing",
            newValue: "Effective",
            category: "status",
          },
        ]}
        targetDetails={{
          code: selectedRevisionForPublish?.documentNumber || "",
          title: selectedRevisionForPublish?.documentName || "",
          revision: selectedRevisionForPublish?.revisionNumber || "",
        }}
      />

      {/* Publish blocked: a Related Document has a revision in progress not yet Ready for
          Publishing. Informational only -- there is no override/force option. */}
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
            <p className="font-semibold text-slate-900">{tr("One or more Related Documents are not yet Ready for Publishing:")}</p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-1 text-xs text-slate-700">
              {nonEffectiveDocs.map((doc, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{doc.field}</span>
                  <span className="font-semibold text-amber-600">{doc.message}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">{tr("Bring the listed document(s) to Ready for Publishing first, then publish again.")}</p>
          </div>
        }
      />
    </div>
  );
};
