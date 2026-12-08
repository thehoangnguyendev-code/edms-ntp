import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from "@/components/ui/filter/ConfiguredDesktopFilters";
import React, { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { AlertTriangle, Check, MoreVertical, Search, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Badge } from "@/components/ui/badge/Badge";
import { FilterAccordionItem, FilterDrawer } from "@/components/ui/filter/FilterDrawer";
import { Button } from "@/components/ui/button/Button";
import { Select } from "@/components/ui/select/Select";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { cn } from "@/components/ui/utils";
import { IconFilter2, IconInfoCircle, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useToast } from "@/components/ui/toast";
import { useDictionaryServerTable, type DictionaryServerQuery } from "@/hooks/useDictionaryServerTable";
import { usePermissions } from "@/hooks/usePermissions";
import { reportError } from "@/api/reportTemplates";
import { reportTypesApi, type ReportTypeListItem } from "@/features/report/api/reportTypes";
import { reportBreadcrumbs } from "@/features/report/shared/reportBreadcrumbs";
import { pickerDateToIso } from "@/components/table/ReportListToolbar";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { displayDateTime } from "@/utils/format";
import { useResetPageOnChange } from "@/hooks/useResetPageOnChange";
import { tr } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type StatusFilter = "All" | "Enabled" | "Disabled";
const SERVER_STATUS: Record<StatusFilter, "ALL" | "ENABLED" | "DISABLED"> = { All: "ALL", Enabled: "ENABLED", Disabled: "DISABLED" };
const typePath = (code: string) => `/settings/report-types/${encodeURIComponent(code)}`;
const when = (value?: string) => (value ? displayDateTime(value) : "-");

/**
 * Report Types (REPORT-PLATFORM-2026-10-15): the sources of report data. Laid out like Report Name Formats: filters above, the table in its own card, a row
 * a three-dot menu and the same pagination. The server searches, filters, sorts and pages.
 */
export const ReportTypesView: React.FC = () => {
  const navigate = useNavigate();
  const { openId: openDropdownId, position: dropdownPosition, getRef: getButtonRef, toggle: handleDropdownToggle, close: closeDropdown } = usePortalDropdown();
  const { hasAnyPermission } = usePermissions();
  const canManage = hasAnyPermission(["reports.types.manage"]);
  const { showToast } = useToast();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ReportTypeListItem | null>(null);
  const [toggleReason, setToggleReason] = useState("");
  const [toggleError, setToggleError] = useState("");
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useViewState<StatusFilter>("ReportTypesView.statusFilter", "All");
  const [categoryFilter, setCategoryFilter] = useViewState("ReportTypesView.categoryFilter", "");
  const [categories, setCategories] = useState<string[]>([]);
  const [modifiedFromDate, setModifiedFromDate] = useState("");
  const [modifiedToDate, setModifiedToDate] = useState("");
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["status", "category"]));

  // A stable function: the table loads again when the fetcher changes.
  const fetcher = useCallback(async (params: DictionaryServerQuery) => {
    const page = await reportTypesApi.list({
      status: params.status as "ALL" | "ENABLED" | "DISABLED",
      category: params.category as string | undefined,
      search: params.search as string | undefined,
      modifiedFrom: params.modifiedFrom as string | undefined,
      modifiedTo: params.modifiedTo as string | undefined,
      sortBy: params.sortBy as string,
      sortDirection: params.sortDirection as "asc" | "desc",
      page: params.page as number,
      limit: params.limit as number,
    });
    setCategories(page.categories);
    return page;
  }, []);
  const extraParams = useMemo(
    () => ({ status: SERVER_STATUS[statusFilter], category: categoryFilter || undefined, modifiedFrom: pickerDateToIso(modifiedFromDate) || undefined, modifiedTo: pickerDateToIso(modifiedToDate) || undefined }),
    [statusFilter, categoryFilter, modifiedFromDate, modifiedToDate],
  );
  const { searchQuery, setSearchQuery, currentPage, setCurrentPage, itemsPerPage, setItemsPerPage, totalPages, totalItems, items, isLoading, sortConfig, handleSort, reload } =
    useDictionaryServerTable<ReportTypeListItem>({ fetcher, defaultSortBy: "name", extraParams });

  useResetPageOnChange(setCurrentPage, [statusFilter, categoryFilter, modifiedFromDate, modifiedToDate]);

  const closeToggle = () => {
    setShowToggleModal(false);
    setSelectedItem(null);
    setToggleReason("");
    setToggleError("");
  };
  const handleConfirmToggle = async () => {
    const item = selectedItem;
    if (!item) return;
    if (!toggleReason.trim()) {
      setToggleError("A reason is required. It is recorded with your name and the time.");
      return;
    }
    setIsSubmitting(true);
    try {
      await reportTypesApi.setEnabled(item.code, item.version, !item.enabled, toggleReason.trim());
      closeToggle();
      reload();
      showToast({ type: "success", title: item.enabled ? tr("Report Type Disabled") : tr("Report Type Enabled"), message: `"${item.name}" was ${item.enabled ? "disabled" : "enabled"} successfully.` });
    } catch (error) {
      setToggleError(reportError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setCategoryFilter("");
    setModifiedFromDate("");
    setModifiedToDate("");
    setCurrentPage(1);
  };
  const hasActiveFilters = searchQuery.length > 0 || statusFilter !== "All" || categoryFilter.length > 0 || modifiedFromDate.length > 0 || modifiedToDate.length > 0;
  const toggleSection = (section: string) =>
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  const getOptionClassName = (isActive: boolean) =>
    cn(
      "w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all",
      isActive ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50",
    );

  const sortOf = (key: string) => ({ direction: sortConfig.key === key ? sortConfig.direction : undefined, onSort: () => handleSort(key) });
  const columns: DataTableColumn<ReportTypeListItem>[] = [
    { id: "no", header: "No.", label: "No.", headerClassName: TABLE_STYLES.headerCell35, cell: (_item, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "name", header: tr("Report Type Name"), label: tr("Report Type Name"), sort: sortOf("name"), cell: (item) => <span className="font-medium text-emerald-700 hover:underline">{tr(item.name)}</span> },
    { id: "code", header: tr("Report Type Code"), label: tr("Report Type Code"), sort: sortOf("code"), cell: (item) => <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{item.code}</code> },
    { id: "category", header: tr("Report Type Category"), label: tr("Report Type Category"), sort: sortOf("category"), cell: (item) => tr(item.category) },
    { id: "description", header: "Description", label: "Description", cellClassName: "text-slate-600 max-w-md truncate", cell: (item) => (item.description ? tr(item.description) : "-") },
    { id: "columns", header: tr("Number of Columns"), label: tr("Number of Columns"), sort: sortOf("columns"), cellClassName: "text-slate-600", cell: (item) => item.columnCount },
    { id: "templates", header: tr("Number of Templates"), label: tr("Number of Templates"), sort: sortOf("templates"), cellClassName: "text-slate-600", cell: (item) => item.templateCount },
    {
      id: "status",
      header: tr("Report Type Status"),
      label: tr("Report Type Status"),
      sort: sortOf("status"),
      cell: (item) => (item.enabled ? <Badge color="emerald" size="sm">{tr("Enabled")}</Badge> : <Badge color={statusColor("DISABLED")} size="sm">{tr("Disabled")}</Badge>),
    },
    { id: "modifiedDate", header: tr("Modified Date"), label: tr("Modified Date"), cellClassName: "text-slate-600", sort: sortOf("updatedAt"), cell: (item) => when(item.updatedAt) },
  ];
  const action: DataTableAction<ReportTypeListItem> = {
    header: "Action",
    cell: (item) => (
      <button
        ref={getButtonRef(item.code)}
        onClick={(e) => handleDropdownToggle(item.code, e)}
        className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors"
        aria-label={tr("More actions")}
      >
        <MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
      </button>
    ),
  };
  const { layout, control } = useCustomColumnLayout("reportTypes", columns, action);
  const openItem = items.find((current) => current.code === openDropdownId);
  const statusOptions = [
    { label: "All", value: "All" },
    { label: "Enabled", value: "Enabled" },
    { label: "Disabled", value: "Disabled" },
  ];
  const categoryOptions = [{ label: "All", value: "" }, ...categories.map((category) => ({ label: category, value: category }))];

  return (
    <div className="h-full flex flex-col gap-6">
      <PageHeader title={tr("Report Types")} breadcrumbItems={reportBreadcrumbs(navigate, "Report Types", true)} />
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex-1 overflow-auto p-4 md:p-5">
            <div className="compact-filter-stack flex-1 flex flex-col gap-4 md:gap-5 min-h-0">
              <div className="bg-white w-full">
                <div className="flex md:hidden flex-col gap-1.5 w-full">
                  <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tr("Search")}</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder={tr("Search report types...")}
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

                <ConfiguredDesktopFilters
                  trailing={<div className="hidden md:block">{control}</div>}
                  search={
                    <input
                      aria-label={tr("Search")}
                      value={searchQuery}
                      onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                      placeholder={tr("Search report types...")}
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
                    />
                  }
                  filters={[
                    { id: "statusFilter", label: tr("Report Type Status"), value: String(statusFilter), options: statusOptions, onChange: (value) => { setStatusFilter(value as StatusFilter); setCurrentPage(1); } },
                    { id: "categoryFilter", label: tr("Report Type Category"), value: categoryFilter, options: categoryOptions, onChange: (value) => { setCategoryFilter(value); setCurrentPage(1); } },
                  ]}
                  dates={[
                    {
                      id: "modifiedFromDate",
                      label: tr("Modified Date Range"),
                      from: modifiedFromDate,
                      to: modifiedToDate,
                      onFromChange: (v) => { setModifiedFromDate(v); setCurrentPage(1); },
                      onToChange: (v) => { setModifiedToDate(v); setCurrentPage(1); },
                    },
                  ]}
                >
                  <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                    <div className="w-full">
                      <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Search")}</label>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          placeholder={tr("Search report types...")}
                          value={searchQuery}
                          onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                          className="w-full h-9 pl-10 pr-4 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                      </div>
                    </div>
                    <div className="w-full">
                      <Select label={tr("Report Type Status")} value={statusFilter} onChange={(value) => { setStatusFilter(value as StatusFilter); setCurrentPage(1); }} options={statusOptions} placeholder={tr("All")} />
                    </div>
                    <div className="w-full">
                      <Select label={tr("Report Type Category")} value={categoryFilter} onChange={(value) => { setCategoryFilter(String(value)); setCurrentPage(1); }} options={categoryOptions} placeholder={tr("All")} />
                    </div>
                    <div className="w-full">
                      <DateRangePicker
                        label={tr("Modified Date Range")}
                        startDate={modifiedFromDate}
                        endDate={modifiedToDate}
                        onStartDateChange={(v) => { setModifiedFromDate(v); setCurrentPage(1); }}
                        onEndDateChange={(v) => { setModifiedToDate(v); setCurrentPage(1); }}
                        placeholder={tr("Select range")}
                      />
                    </div>
                    <div className="filter-actions flex items-end gap-2">
                      <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={clearFilters} disabled={!hasActiveFilters} />
                      {control}
                    </div>
                  </div>
                </ConfiguredDesktopFilters>
              </div>

              <div className="flex-1 overflow-hidden flex flex-col">
                <DataTable
                  rows={items}
                  getRowKey={(item) => item.code}
                  isLoading={isLoading}
                  columns={layout.columns}
                  columnLayout={layout}
                  action={action}
                  onRowClick={(item) => navigate(typePath(item.code))}
                  emptyState={<TableEmptyState title={tr("No items found")} description={tr("Try adjusting your search")} />}
                  pagination={
                    totalItems > 0 ? (
                      <TablePagination currentPage={currentPage} totalPages={totalPages} totalItems={totalItems} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
                    ) : undefined
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <PortalDropdownMenu isOpen={!!openDropdownId} onClose={closeDropdown} position={dropdownPosition}>
        <div className="py-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (openDropdownId) navigate(typePath(openDropdownId));
              closeDropdown();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            <IconInfoCircle className="h-3.5 w-3.5" />
            <span>{tr("View Detail")}</span>
          </button>
          {canManage && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (openItem) {
                  setSelectedItem(openItem);
                  setToggleReason("");
                  setToggleError("");
                  setShowToggleModal(true);
                }
                closeDropdown();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
            >
              {openItem?.enabled ? (<><IconToggleLeft className="h-3.5 w-3.5" /><span>{tr("Disable")}</span></>) : (<><IconToggleRight className="h-3.5 w-3.5" /><span>{tr("Enable")}</span></>)}
            </button>
          )}
        </div>
      </PortalDropdownMenu>

      <AlertModal
        isOpen={showToggleModal}
        onClose={closeToggle}
        onConfirm={handleConfirmToggle}
        type="warning"
        title={`${selectedItem?.enabled ? tr("Disable") : tr("Enable")} ${tr("Report Type?")}`}
        description={
          <div className="space-y-3">
            <p>{tr("Are you sure you want to")} {selectedItem?.enabled ? tr("disable") : tr("enable")} <strong>{selectedItem?.name}</strong>?</p>
            <WarningBanner variant="warning">
              <p className="text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />{" "}
                <span className="font-semibold">{tr("Warning:")}</span>{" "}
                {selectedItem?.enabled
                  ? tr("No new template or report can use this type. Reports already made are not affected; schedules of its templates are suspended.")
                  : tr("New templates and reports can use this type again.")}
              </p>
            </WarningBanner>
            <div>
              <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">
                {tr("Reason")} <span className="text-red-500">*</span>
              </label>
              <textarea
                value={toggleReason}
                maxLength={1000}
                rows={2}
                onChange={(e) => { setToggleReason(e.target.value); setToggleError(""); }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 resize-none"
                placeholder={tr("Recorded with your name and the time")}
              />
              {toggleError && <p role="alert" className="mt-1.5 text-xs text-red-600">{toggleError}</p>}
            </div>
          </div>
        }
        confirmText={selectedItem?.enabled ? "Disable" : "Enable"}
        cancelText="Cancel"
        isLoading={isSubmitting}
        showCancel
      />

      <FilterDrawer isOpen={isFilterDrawerOpen} onClose={() => setIsFilterDrawerOpen(false)} onClear={clearFilters} onApply={() => setIsFilterDrawerOpen(false)}>
        <FilterAccordionItem label={tr("Report Type Status")} isExpanded={expandedSections.has("status")} onToggle={() => toggleSection("status")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {statusOptions.map((opt) => (
              <button key={opt.value} onClick={() => { setStatusFilter(opt.value as StatusFilter); setCurrentPage(1); }} className={getOptionClassName(statusFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Report Type Category")} isExpanded={expandedSections.has("category")} onToggle={() => toggleSection("category")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {categoryOptions.map((opt) => (
              <button key={opt.value || "all"} onClick={() => { setCategoryFilter(opt.value); setCurrentPage(1); }} className={getOptionClassName(categoryFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {categoryFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Modified Date Range")} isExpanded={expandedSections.has("date")} onToggle={() => toggleSection("date")}>
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
              startDate={modifiedFromDate}
              endDate={modifiedToDate}
              onStartDateChange={(v) => { setModifiedFromDate(v); setCurrentPage(1); }}
              onEndDateChange={(v) => { setModifiedToDate(v); setCurrentPage(1); }}
              placeholder={tr("Select range")}
            />
          </div>
        </FilterAccordionItem>
      </FilterDrawer>
    </div>
  );
};
