import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { RevisionRowMenu, revisionMenuActions } from "./RevisionRowMenu";
import { useRevisionRowActions } from "./useRevisionRowActions";
import { ROUTES } from '@/config/routes';
import {
  Download,
  FilePlusCorner,
  MoreVertical,
} from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { DocumentFilters } from "@/features/documents/shared/components/DocumentFilters";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useRevisionServerTable } from "@/features/documents/hooks/useRevisionServerTable";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/components/ui/utils";
import { Badge, type BadgeColor } from '@/components/ui/badge';
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { revisionsOwnedByMe } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { SectionLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { RevisionTableView, TableColumn, useRevisionColumnLayout } from "@/features/documents/shared/components/RevisionTableView";
import { formatRevisionDocumentDisplayLabel } from "@/features/documents/shared/documentDisplay";
import { buildRevisionWorkspaceNavigationState, buildRevisionWorkspaceSourceState } from "@/features/documents/shared/navigationContext";

import type { Revision } from "@/features/documents/document-revisions/views/revisionViews.types";
import { mapStatusToStatusType } from "@/utils/status";
import { getStatusBadgeColor } from "@/utils/status";
import { tr } from "@/i18n";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";

const getBadgeColor = (statusCode?: string, statusLabel?: string): BadgeColor =>
  getStatusBadgeColor(statusLabel, statusCode) ?? "slate";

// --- Main Component ---
export const RevisionsOwnedByMeView: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const { navigateTo, navigateToPrepared, isNavigating } = useNavigateWithLoading();

  const [columns, setColumns] = useState<TableColumn[]>(() => [
    { id: "no", label: "No.", visible: true, order: 0, locked: true },
    { id: "documentNumber", label: "Document Number", visible: true, order: 1 },
    { id: "revisionNumber", label: "Revision Number", visible: true, order: 2 },
    { id: "created", label: "Created", visible: true, order: 3 },
    { id: "openedBy", label: "Opened By", visible: true, order: 4 },
    { id: "revisionName", label: "Revision Name", visible: true, order: 5 },
    { id: "state", label: "Status", visible: true, order: 6 },
    { id: "documentName", label: "Document Name", visible: true, order: 7 },
    { id: "type", label: "Document Type", visible: true, order: 8 },
    { id: "relatedDocuments", label: "Related Document", visible: true, order: 9 },
    { id: "correlatedDocuments", label: "Correlated Document", visible: true, order: 10 },
    { id: "template", label: "Template", visible: true, order: 11 },
    { id: "businessUnit", label: "Business Unit", visible: true, order: 12 },
    { id: "department", label: "Department", visible: true, order: 13 },
    { id: "author", label: "Author", visible: true, order: 14 },
    { id: "effectiveDate", label: "Effective Date", visible: true, order: 15 },
    { id: "validUntil", label: "Valid Until", visible: true, order: 16 },
    { id: "trainingNumber", label: "Training Number", visible: true, order: 17 },
    { id: "action", label: "Action", visible: true, order: 18, locked: true },
  ]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const waiting = useWaitingForMe("rev-owned-me", () => setCurrentPage(1));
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
  } = useRevisionServerTable({ viewType: "owned-by-me", currentUser: user, waitingForMe: waiting.on });

  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();

  const startIndex = (currentPage - 1) * itemsPerPage;

  const handleNewRevision = (revision: Revision) => {
    const parentDocumentId = String((revision as any).documentId || (revision as any).parentDocumentId || revision.documentNumber || revision.id);
    close();
    navigateTo(ROUTES.DOCUMENTS.REVISIONS.CREATE, {
      state: buildRevisionWorkspaceNavigationState({
        from: location.pathname + location.search,
        returnTo: ROUTES.DOCUMENTS.REVISIONS.OWNED,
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
          id: revision.id,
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

  const { viewRevision, runRowAction } = useRevisionRowActions({
    from: ROUTES.DOCUMENTS.REVISIONS.OWNED,
    navigateTo,
    navigateToPrepared,
  });

  // Render column cell
  const renderCell = (
    column: TableColumn,
    revision: Revision,
    index: number,
  ) => {
    switch (column.id) {
      case "no":
        return (currentPage - 1) * itemsPerPage + index + 1;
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

  const { layout: revisionLayout, control: revisionControl } = useRevisionColumnLayout("documents.revisions.owned-by-me", {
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
      {isNavigating && <FullPageLoading text="Loading..." />}
      <TableExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        dataset="revisions"
        title={tr("Revisions")}
        totalRecords={totalItems}
        onExport={exportRevisions}
      />

      <PageHeader
        title={tr("Revisions Owned By Me")}
        breadcrumbItems={revisionsOwnedByMe(navigateTo)}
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
          {waiting.node && <div className="mb-3">{waiting.node}</div>}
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
            onAuthorChange={() => { }} // Disabled -> No-op
            authorFilterDisabled={true}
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
          />

          {/* Table Section */}
          <div className="flex-1 flex flex-col relative">
          {isTableLoading && (
            <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center transition-all duration-300">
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
              getMenuActions={(revision: Revision) => revisionMenuActions(revision, { publish: false })}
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
        publish={false}
      />
    </div>
  );
};
