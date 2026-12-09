import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  MoreVertical,
  Puzzle,
  Search,
  X,
} from "lucide-react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Badge } from "@/components/ui/badge/Badge";
import { FilterAccordionItem, FilterDrawer } from "@/components/ui/filter/FilterDrawer";
import { Button } from "@/components/ui/button/Button";
import { Select } from "@/components/ui/select/Select";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { cn } from "@/components/ui/utils";
import { IconFilter2, IconPencilMinus, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { documentNameFormatApi } from "@/features/settings/api/documentNameFormats";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useToast } from "@/components/ui/toast";
import { extractApiMessage } from "@/utils/dictionaries";
import { useDictionaryServerTable } from "@/hooks/useDictionaryServerTable";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import type { DocumentComponentItem } from "@/features/settings/document-administration/document-name-formats/documentNameFormat.types";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { useResetPageOnChange } from "@/hooks/useResetPageOnChange";
import { readableCode } from "@/utils/machineText";
import { tr } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

export const DocumentComponentsTab: React.FC = () => {
  const navigate = useNavigate();
  const { openId: openDropdownId, position: dropdownPosition, getRef: getButtonRef, toggle: handleDropdownToggle, close: closeDropdown } = usePortalDropdown();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("documents.admin.name_formats.manage");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedItem, setSelectedItem] = useState<DocumentComponentItem | null>(null);
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useViewState<"All" | "Active" | "Inactive">("DocumentComponentsTab.statusFilter", "All");
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["status"]));
  const { showToast } = useToast();

  const {
    searchQuery, setSearchQuery, currentPage, setCurrentPage, itemsPerPage, setItemsPerPage,
    totalPages, totalItems, items, isLoading, sortConfig, handleSort, reload,
  } = useDictionaryServerTable<DocumentComponentItem>({
    fetcher: documentNameFormatApi.getComponentsPage,
    defaultSortBy: "displayOrder",
    extraParams: { status: statusFilter },
  });

  useResetPageOnChange(setCurrentPage, [statusFilter]);

  const goToEdit = (id: string) => navigate(ROUTES.DOCUMENTS.ADMIN.DOCUMENT_COMPONENTS_EDIT(id));

  const handleConfirmToggleStatus = async () => {
    const item = selectedItem;
    if (!item) return;
    setIsSubmitting(true);
    try {
      const updated = await documentNameFormatApi.updateComponent(item.id, {
        name: item.name,
        shortDescription: item.shortDescription || "",
        freeText: item.freeText || "",
        isActive: !item.isActive,
        displayOrder: item.displayOrder,
      });
      setShowToggleModal(false);
      reload();
      showToast({
        type: "success",
        title: updated.isActive ? "Component Activated" : "Component Deactivated",
        message: `"${updated.name}" was ${updated.isActive ? "activated" : "deactivated"} successfully.`,
      });
    } catch (error) {
      setShowToggleModal(false);
      showToast({ type: "error", title: tr("Status Update Failed"), message: extractApiMessage(error, "Unable to update component status.") });
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setCurrentPage(1);
  };
  const hasActiveFilters = searchQuery.length > 0 || statusFilter !== "All";

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      next.has(section) ? next.delete(section) : next.add(section);
      return next;
    });
  };

  const getOptionClassName = (isActive: boolean) =>
    cn(
      "w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all",
      isActive ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
    );

  type Row = (typeof items)[number];
  const docComponentsColumns: DataTableColumn<Row>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cell: (item, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "name", header: "Name", label: "Name", sort: { direction: sortConfig.key === "name" ? sortConfig.direction : undefined, onSort: () => handleSort("name") }, cell: (item) => (<div className="flex items-center gap-1.5"><span className="font-medium text-slate-900">{item.systemDefined ? tr(item.name) : item.name}</span>{item.systemDefined && (<span title={tr("System-defined — Table/Field mapping is fixed by the backend, cannot be edited")}><Lock className="h-3 w-3 text-slate-400" /></span>)}</div>) },
    { id: "value", header: tr("Value (Token)"), label: tr("Value (Token)"), cell: (item) => <code className="text-2xs sm:text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{"{{" + item.value + "}}"}</code> },
    { id: "shortDescription", header: tr("Short Description"), label: tr("Short Description"), cellClassName: "text-slate-600 max-w-xs truncate", cell: (item) => (item.shortDescription ? (item.systemDefined ? tr(item.shortDescription) : item.shortDescription) : "-") },
    { id: "sourceTable", header: "Source", label: "Source", cell: (item) => (<Badge color={item.sourceTable === "FREE_TEXT" ? "sky" : "emerald"} size="sm">{tr(item.sourceTable === "FREE_TEXT" ? "Free Text" : readableCode(item.sourceTable))}</Badge>) },
    { id: "isActive", header: "Status", label: "Status", sort: { direction: sortConfig.key === "isActive" ? sortConfig.direction : undefined, onSort: () => handleSort("isActive") }, cell: (item) => (item.isActive ? <Badge color="emerald" size="sm">{tr("Active")}</Badge> : <Badge color={statusColor("INACTIVE")} size="sm">{tr("Inactive")}</Badge>) },
    { id: "displayOrder", header: "Order", label: "Order", cellClassName: "text-slate-600", cell: (item) => item.displayOrder },
  ];
  const docComponentsAction: DataTableAction<Row> = {
    header: "Action",
    cell: (item) => (canManage ? (<button ref={getButtonRef(item.id)} onClick={(e) => handleDropdownToggle(item.id, e)} className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors" aria-label={tr("More actions")}><MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" /></button>) : null),
  };
  const { layout: docComponentsLayout, control: docComponentsControl } = useCustomColumnLayout("docComponents", docComponentsColumns, docComponentsAction);

  return (
    <div className="flex-1 flex flex-col gap-4 md:gap-5 min-h-0">
      <div className="bg-white w-full">
        <div className="flex md:hidden flex-col gap-1.5 w-full">
          <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tr("Search")}</label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search components...")}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full h-10 pl-10 pr-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              />
              {searchQuery && (
                <button onClick={() => { setSearchQuery(""); setCurrentPage(1); }} className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
              <IconFilter2 className="h-4 w-4" />
              {tr("Filters")}
            </Button>
          </div>
        </div>

        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <div className="w-full">
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Search")}</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search components...")}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full h-9 pl-10 pr-4 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="w-full">
            <Select
              label={tr("Status")}
              value={statusFilter}
              onChange={(value) => { setStatusFilter(value as "All" | "Active" | "Inactive"); setCurrentPage(1); }}
              options={[{ label: "All", value: "All" }, { label: "Active", value: "Active" }, { label: "Inactive", value: "Inactive" }]}
              placeholder={tr("All")}
            />
          </div>
          <div className="filter-actions flex items-end gap-2">
            <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={clearFilters} disabled={!hasActiveFilters} />
            {docComponentsControl}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden flex flex-col">
        <DataTable
          rows={items}
          getRowKey={(item) => item.id}
          columns={docComponentsLayout.columns}
          columnLayout={docComponentsLayout}
          action={docComponentsAction}
          onRowClick={(item) => goToEdit(item.id)}
          emptyState={
            <TableEmptyState
  title={tr("No items found")} description={tr("Try adjusting your search")} />
          }
          pagination={
            totalItems > 0 ? (
              <TablePagination currentPage={currentPage} totalPages={totalPages} totalItems={totalItems} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
            ) : undefined
          }
        />
      </div>

      <PortalDropdownMenu isOpen={!!openDropdownId} onClose={closeDropdown} position={dropdownPosition}>
        <div className="py-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (openDropdownId) goToEdit(openDropdownId);
              closeDropdown();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            <IconPencilMinus className="h-3.5 w-3.5" />
            <span>{tr("Edit Component")}</span>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              const item = items.find((current) => current.id === openDropdownId);
              if (item) { setSelectedItem(item); setShowToggleModal(true); }
              closeDropdown();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            {items.find((current) => current.id === openDropdownId)?.isActive
              ? (<><IconToggleLeft className="h-3.5 w-3.5" /><span>{tr("Disable")}</span></>)
              : (<><IconToggleRight className="h-3.5 w-3.5" /><span>{tr("Enable")}</span></>)}
          </button>
        </div>
      </PortalDropdownMenu>

      <AlertModal
        isOpen={showToggleModal}
        onClose={() => { setShowToggleModal(false); setSelectedItem(null); }}
        onConfirm={handleConfirmToggleStatus}
        type="warning"
        title={`${selectedItem?.isActive ? tr("Deactivate") : tr("Activate")} ${tr("Document Component?")}`}
        description={
          <div className="space-y-3">
            <p>{tr("Are you sure you want to")} {selectedItem?.isActive ? tr("deactivate") : tr("activate")} <strong>{selectedItem?.name}</strong>?</p>
            <WarningBanner variant="warning">
              <p className="text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />{" "}
                <span className="font-semibold">{tr("Warning:")}</span> {tr("Deactivating a component removes it from any Document Name Format that still references it the next time that format is edited.")}
              </p>
            </WarningBanner>
          </div>
        }
        confirmText={selectedItem?.isActive ? tr("Deactivate") : "Activate"}
        cancelText="Cancel"
        isLoading={isSubmitting}
        showCancel
      />

      <FilterDrawer isOpen={isFilterDrawerOpen} onClose={() => setIsFilterDrawerOpen(false)} onClear={clearFilters} onApply={() => setIsFilterDrawerOpen(false)}>
        <FilterAccordionItem label={tr("Status")} isExpanded={expandedSections.has("status")} onToggle={() => toggleSection("status")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "All" }, { label: "Active", value: "Active" }, { label: "Inactive", value: "Inactive" }].map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setStatusFilter(opt.value as "All" | "Active" | "Inactive"); setCurrentPage(1); }}
                className={getOptionClassName(statusFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
      </FilterDrawer>
    </div>
  );
};
