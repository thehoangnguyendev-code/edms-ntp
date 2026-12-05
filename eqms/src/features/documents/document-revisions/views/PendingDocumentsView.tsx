import React, { useState } from "react";
import { RevisionRowMenu, revisionMenuActions } from "./RevisionRowMenu";
import { useRevisionRowActions } from "./useRevisionRowActions";
import { ROUTES } from "@/config/routes";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { Badge, type BadgeColor } from "@/components/ui/badge";
import { DocumentFilters } from "@/features/documents/shared/components/DocumentFilters";
import { cn } from "@/components/ui/utils";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { pendingDocuments } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { SectionLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useRevisionServerTable } from "@/features/documents/hooks/useRevisionServerTable";
import { useAuth } from "@/contexts/AuthContext";
import { RevisionTableView, TableColumn, useRevisionColumnLayout } from "@/features/documents/shared/components/RevisionTableView";
import type { Revision } from "@/features/documents/document-revisions/views/revisionViews.types";
import { formatRevisionDocumentDisplayLabel } from "@/features/documents/shared/documentDisplay";
import { getStatusBadgeColor } from "@/utils/status";
import { tr } from "@/i18n";

const getBadgeColor = (statusCode?: string, statusLabel?: string): BadgeColor =>
  getStatusBadgeColor(statusLabel, statusCode) ?? "slate";

type ViewType = "review" | "approval";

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

interface PendingDocumentsViewProps {
  viewType: ViewType;
  onViewDocument?: (documentId: string) => void;
}

export const PendingDocumentsView: React.FC<PendingDocumentsViewProps> = ({ viewType, onViewDocument }) => {
  const { user } = useAuth();
  const { navigateTo, navigateToPrepared, isNavigating } = useNavigateWithLoading();
  const [columns] = useState<TableColumn[]>(() => [...DEFAULT_COLUMNS]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();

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
  } = useRevisionServerTable({
    viewType: viewType === "review" ? "pending-review" : "pending-approval",
    currentUser: user,
  });

  const startIndex = (currentPage - 1) * itemsPerPage;

  const title = viewType === "review" ? tr("Pending My Review") : tr("Pending My Approval");
  const breadcrumbKey = viewType === "review" ? "pending-review" : "pending-approval";
  const fixedStatusLabel = viewType === "review" ? tr("Pending My Review") : tr("Pending My Approval");
  const fixedStatusValue = viewType === "review" ? "PENDING_REVIEW" : "PENDING_APPROVAL";
  const fixedStatusOptions = [{ label: fixedStatusLabel, value: fixedStatusValue }];

  const { viewRevision, runRowAction } = useRevisionRowActions({
    from: viewType === "review" ? ROUTES.DOCUMENTS.REVISIONS.PENDING_REVIEW : ROUTES.DOCUMENTS.REVISIONS.PENDING_APPROVAL,
    navigateTo,
    navigateToPrepared,
  });

  const handleTableDropdownToggle = React.useCallback(
    (id: string, e: React.MouseEvent<Element>) => {
      toggle(id, e as React.MouseEvent<HTMLButtonElement>);
    },
    [toggle],
  );

  const renderCell = (column: TableColumn, revision: Revision, index: number) => {
    switch (column.id) {
      case "no":
        return startIndex + index + 1;
      case "documentNumber":
        return <span className="font-medium text-emerald-600">{revision.documentNumber}</span>;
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
        return revision.hasRelatedDocuments ? <span className="text-emerald-600 font-medium">{tr("Yes")}</span> : <span className="text-slate-600 font-medium">{tr("No")}</span>;
      case "correlatedDocuments":
        return revision.hasCorrelatedDocuments ? <span className="text-emerald-600 font-medium">{tr("Yes")}</span> : <span className="text-slate-600 font-medium">{tr("No")}</span>;
      case "template":
        return revision.isTemplate ? <span className="text-emerald-600 font-medium">{tr("Yes")}</span> : <span className="text-slate-600 font-medium">{tr("No")}</span>;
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

  const { layout: revisionLayout, control: revisionControl } = useRevisionColumnLayout("documents.revisions.pending", {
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
        title={title}
        breadcrumbItems={pendingDocuments(navigateTo, breadcrumbKey)}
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

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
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
            onCreatedFromDateChange={(value) => {
              setCreatedFromDate(value);
              setCurrentPage(1);
            }}
            createdToDate={createdToDate}
            onCreatedToDateChange={(value) => {
              setCreatedToDate(value);
              setCurrentPage(1);
            }}
            effectiveFromDate={effectiveFromDate}
            onEffectiveFromDateChange={(value) => {
              setEffectiveFromDate(value);
              setCurrentPage(1);
            }}
            effectiveToDate={effectiveToDate}
            onEffectiveToDateChange={(value) => {
              setEffectiveToDate(value);
              setCurrentPage(1);
            }}
            validFromDate={validFromDate}
            onValidFromDateChange={(value) => {
              setValidFromDate(value);
              setCurrentPage(1);
            }}
            validToDate={validToDate}
            onValidToDateChange={(value) => {
              setValidToDate(value);
              setCurrentPage(1);
            }}
            disableStatusFilter={true}
            authorFilterDisabled={false}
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
            showTypeFilter={true}
            showDepartmentFilter={true}
            filterTrailing={revisionControl}
            onClearFilters={handleClearFilters}
            statusOptions={fixedStatusOptions}
            typeOptions={typeOptions}
            businessUnitOptions={businessUnitOptions}
            departmentOptions={departmentOptions}
            authorOptions={authorOptions}
            onAuthorSearch={searchAuthors}
          />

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
                getMenuActions={(revision: Revision) => revisionMenuActions(revision, { publish: false })}
                onViewItem={viewRevision}
                scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
                dragEvents={dragEvents}
                isDragging={isDragging}
                dropdownRef={getRef}
                dropdownToggle={handleTableDropdownToggle}
                emptyStateTitle={tr("No Pending Documents Found")}
                emptyStateMessage={tr("We couldn't find any pending documents matching your filters.")}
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
        onAction={(action, revision) => (action === "view" && onViewDocument ? onViewDocument(revision.id) : runRowAction(action, revision))}
        publish={false}
      />
    </div>
  );
};
