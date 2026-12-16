import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useState, useMemo } from "react";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { Trash2, MoreVertical, Search, AlertTriangle, ChevronUp, ChevronDown, X } from "lucide-react";
import { Select } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { cn } from "@/components/ui/utils";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Badge } from "@/components/ui/badge/Badge";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import type { PositionItem, BusinessUnit, DepartmentItem } from "@/types/dictionaries.types";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useOpenedFormDirty } from "@/hooks/useFormDirty";
import { Button } from "@/components/ui/button/Button";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { selectionSummary } from "@/components/ui/filter/filterSummary";
import { OptionRows } from "@/components/ui/filter/FilterDrawerFields";
import { useFilterDraft } from "@/components/ui/filter/useFilterDraft";
import {IconFilter2, IconPencilMinus, IconToggleLeft, IconToggleRight} from "@tabler/icons-react";
import { dictionaryApi } from "@/api/dictionary";
import { useToast } from "@/components/ui/toast";
import { extractApiMessage } from "@/utils/dictionaries";
import { useDictionaryServerTable } from "@/hooks/useDictionaryServerTable";
import { usePermissions } from "@/hooks/usePermissions";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { useResetPageOnChange } from "@/hooks/useResetPageOnChange";
import { tr, trFormat } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { TableExportButton } from "@/components/ui/table/TableExportButton";

export const PositionsTab = React.forwardRef<
  { openAddModal: () => void },
  {}
>((_, ref) => {
  const [resultModal, setResultModal] = useState<{ isOpen: boolean; type: "success" | "error"; title: string; description: string }>({
    isOpen: false,
    type: "success",
    title: "",
    description: "",
  });
  const [businessUnitFilter, setBusinessUnitFilter] = useViewState<"All" | BusinessUnit>("PositionsTab.businessUnitFilter", "All");
  const [departmentFilter, setDepartmentFilter] = useViewState<string>("PositionsTab.departmentFilter", "All");
  const [statusFilter, setStatusFilter] = useViewState<"All" | "Active" | "Inactive">("PositionsTab.statusFilter", "All");
  const [modifiedFromDate, setModifiedFromDate] = useState("");
  const [modifiedToDate, setModifiedToDate] = useState("");
  const {
    openId: openDropdownId,
    position: dropdownPosition,
    getRef: getButtonRef,
    toggle: handleDropdownToggle,
    close: closeDropdown,
  } = usePortalDropdown();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("settings.position.manage");

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const filterDraft = useFilterDraft(() => setCurrentPage(1));
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["businessUnit", "department", "status", "date"])
  );
  const [selectedItem, setSelectedItem] = useState<PositionItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [businessUnits, setBusinessUnits] = useState<{ label: string; value: string }[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const { showToast } = useToast();

  const { listParams,
    searchQuery,
    setSearchQuery,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    totalPages,
    totalItems,
    items,
    isLoading,
    sortConfig,
    handleSort,
    reload,
  } = useDictionaryServerTable<PositionItem>({
    fetcher: dictionaryApi.getPositionsPage,
    defaultSortBy: "name",
    extraParams: {
      businessUnit: businessUnitFilter === "All" ? undefined : businessUnitFilter,
      department: departmentFilter === "All" ? undefined : departmentFilter,
      status: statusFilter,
      modifiedFrom: modifiedFromDate || undefined,
      modifiedTo: modifiedToDate || undefined,
    },
  });

  const openResultModal = (type: "success" | "error", title: string, description: string) => {
    setResultModal({ isOpen: true, type, title, description });
  };

  const closeResultModal = () => setResultModal((prev) => ({ ...prev, isOpen: false }));

  React.useImperativeHandle(ref, () => ({
    openAddModal: () => setShowAddModal(true),
  }));

  const availableDepartments = useMemo(() => {
    const filtered = departments
      .filter((dept) => businessUnitFilter === "All" || dept.businessUnit === businessUnitFilter)
      .map((dept) => dept.name);
    return ["All", ...filtered];
  }, [businessUnitFilter, departments]);

  const pickedBusinessUnit = filterDraft.get("businessUnitFilter", businessUnitFilter);
  const pickedDepartment = filterDraft.get("departmentFilter", departmentFilter);
  const businessUnitChoices = useMemo(() => [{ label: "All", value: "All" }, ...businessUnits], [businessUnits]);
  const departmentChoices = useMemo(() => [
    { label: "All", value: "All" },
    ...departments
      .filter((dept) => pickedBusinessUnit === "All" || dept.businessUnit === pickedBusinessUnit)
      .map((dept) => ({ label: dept.name, value: dept.name })),
  ], [departments, pickedBusinessUnit]);

  useResetPageOnChange(setCurrentPage, [businessUnitFilter, departmentFilter, statusFilter, modifiedFromDate, modifiedToDate]);

  React.useEffect(() => {
    const load = async () => {
      try {
        const [businessUnitRows, departmentRows] = await Promise.all([
          dictionaryApi.getBusinessUnits(),
          dictionaryApi.getDepartments(),
        ]);
        setBusinessUnits(businessUnitRows.map((unit) => ({ raw: true, label: unit.name, value: unit.name })));
        setDepartments(departmentRows);
      } catch (error) {
      }
    };

    load();
  }, []);

  // Reset department filter when BU changes
  React.useEffect(() => {
    if (departmentFilter !== "All" && !departments.some(dept => dept.name === departmentFilter && dept.businessUnit === businessUnitFilter)) setDepartmentFilter("All");
  }, [businessUnitFilter, departmentFilter, departments]);

  const handleEdit = (item: PositionItem) => {
    setSelectedItem(item);
    setShowEditModal(true);
    closeDropdown();
  };

  const handleDelete = (item: PositionItem) => {
    setSelectedItem(item);
    setShowDeleteModal(true);
    closeDropdown();
  };

  const handleRequestToggleStatus = (item: PositionItem) => {
    setSelectedItem(item);
    setShowToggleModal(true);
    closeDropdown();
  };

  const handleConfirmToggleStatus = () => {
    const item = selectedItem;
    if (!item) return;
    dictionaryApi.updatePosition(item.id, {
      name: item.name,
      businessUnit: item.businessUnit,
      department: item.department,
      description: item.description,
      isActive: !item.isActive,
    })
      .then((updated) => {
        setShowToggleModal(false);
        reload();
        showToast({
          type: "success",
          title: updated.isActive ? tr("Position activated") : tr("Position deactivated"),
          message: updated.isActive ? trFormat("Position \"{name}\" can now be selected.", { name: updated.name }) : trFormat("Position \"{name}\" can no longer be selected.", { name: updated.name }),
        });
      })
      .catch((error) => {
        if (import.meta.env.DEV) console.error("Failed to toggle position", error);
        setShowToggleModal(false);
        showToast({
          type: "error",
          title: tr("Status not changed"),
          message: extractApiMessage(error, "Unable to update position status."),
        });
      });
  };

  const handleConfirmDelete = async () => {
    setIsSubmitting(true);
    try {
      if (selectedItem) {
        await dictionaryApi.deletePosition(selectedItem.id);
        reload();
        showToast({
          type: "success",
          title: tr("Position deleted"),
          message: trFormat("Position \"{name}\" was deleted.", { name: selectedItem.name }),
        });
      }
      setShowDeleteModal(false);
      setSelectedItem(null);
    } catch (error) {
      if (import.meta.env.DEV) console.error("Failed to delete position", error);
      showToast({
        type: "error",
        title: tr("Position Delete Failed"),
        message: extractApiMessage(error, "Unable to delete position."),
      });
      setShowDeleteModal(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setBusinessUnitFilter("All");
    setDepartmentFilter("All");
    setStatusFilter("All");
    setModifiedFromDate("");
    setModifiedToDate("");
    setCurrentPage(1);
  };

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };


  type Row = (typeof items)[number];
  const positionsColumns: DataTableColumn<Row>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cell: (item, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "name", header: tr("Position Name"), label: tr("Position Name"), sort: { direction: sortConfig.key === "name" ? sortConfig.direction : undefined, onSort: () => handleSort("name") }, cell: (item) => <span className="font-medium text-slate-900">{item.name}</span> },
    { id: "businessUnit", header: tr("Business Unit"), label: tr("Business Unit"), cell: (item) => item.businessUnit },
    { id: "department", header: "Department", label: "Department", cell: (item) => item.department },
    { id: "employeeCount", header: "Employees", label: "Employees", cellClassName: "text-slate-700", cell: (item) => new Intl.NumberFormat("en-US").format(item.employeeCount ?? 0) },
    { id: "description", header: "Description", label: "Description", cellClassName: "text-slate-600 max-w-md truncate", cell: (item) => item.description || "-" },
    { id: "seniorManagement", header: "Senior management", label: "Senior management", cell: (item) => (item.seniorManagement ? <Badge color="purple" size="sm">{tr("Yes")}</Badge> : "—") },
    { id: "isActive", header: "Status", label: "Status", sort: { direction: sortConfig.key === "isActive" ? sortConfig.direction : undefined, onSort: () => handleSort("isActive") }, cell: (item) => (item.isActive ? <Badge color="emerald" size="sm">{tr("Active")}</Badge> : <Badge color={statusColor("INACTIVE")} size="sm">{tr("Inactive")}</Badge>) },
    { id: "modifiedDate", header: tr("Modified Date"), label: tr("Modified Date"), cellClassName: "text-slate-600", cell: (item) => item.modifiedDate },
  ];
  const positionsAction: DataTableAction<Row> = {
    header: "Action",
    cell: (item) => (canManage ? (<button ref={getButtonRef(item.id)} onClick={(e) => handleDropdownToggle(item.id, e)} className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors" aria-label={tr("More actions")}><MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" /></button>) : null),
  };
  const { layout: positionsLayout, control: positionsControl } = useCustomColumnLayout("positions", positionsColumns, positionsAction);

  return (
    <div className="compact-filter-stack flex-1 flex flex-col gap-4 md:gap-5 min-h-0">
      {/* Filter Section */}
      <div className="bg-white w-full">
        {/* Mobile */}
        <div className="flex md:hidden flex-col gap-1.5 w-full">
          <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tr("Search")}</label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search positions...")}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full h-10 pl-10 pr-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  onClick={() => { setSearchQuery(""); setCurrentPage(1); }}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400"
                >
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

        {/* Desktop */}
<ConfiguredDesktopFilters
  trailing={<div className="hidden items-center gap-2 md:flex"><TableExportButton dataset="positions" title={tr("Positions")} totalRecords={totalItems} params={listParams} className="h-9" />{positionsControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={searchQuery}
      onChange={(e) => {
        setSearchQuery(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search positions...")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "businessUnitFilter",
      label: tr("Business Unit"),
      value: String(businessUnitFilter),
      resetOnChange: { departmentFilter: "All" },
      options: [{ label: "All", value: "All" }, ...businessUnits],
      onChange: (value) => {
        setBusinessUnitFilter(value as "All" | BusinessUnit);
        setCurrentPage(1);
      },
    },
    {
      id: "departmentFilter",
      label: "Department",
      value: String(departmentFilter),
      options: availableDepartments.map((d) => ({
        label: d === "All" ? "All" : d,
        value: d,
      })),
      getOptions: (draft) => [
        { label: "All", value: "All" },
        ...departments
          .filter((dept) => dept.businessUnit === draft.businessUnitFilter)
          .map((dept) => ({ raw: true, label: dept.name, value: dept.name })),
      ],
      onChange: (value) => {
        setDepartmentFilter(value);
        setCurrentPage(1);
      },
      isDisabled: (draft) => draft.businessUnitFilter === "All",
    },
    {
      id: "statusFilter",
      label: "Status",
      value: String(statusFilter),
      options: [
        { label: "All", value: "All" },
        { label: "Active", value: "Active" },
        { label: "Inactive", value: "Inactive" },
      ],
      onChange: (value) => {
        setStatusFilter(value as "All" | "Active" | "Inactive");
        setCurrentPage(1);
      },
    },
  ]}
  dates={[
    {
      id: "modifiedFromDate",
      label: tr("Modified Date Range"),
      from: modifiedFromDate,
      to: modifiedToDate,
      onFromChange: (v) => {
        setModifiedFromDate(v);
        setCurrentPage(1);
      },
      onToChange: (v) => {
        setModifiedToDate(v);
        setCurrentPage(1);
      },
    },
  ]}
>
<div className="hidden md:grid grid-cols-3 gap-4 items-end">
          <div className="w-full">
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Search")}</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search positions...")}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full h-9 pl-10 pr-4 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="w-full">
            <Select
              label={tr("Business Unit")}
              value={businessUnitFilter}
              onChange={(value) => { setBusinessUnitFilter(value as "All" | BusinessUnit); setDepartmentFilter("All"); setCurrentPage(1); }}
              options={[
                { label: "All", value: "All" },
                ...businessUnits,
              ]}
              placeholder={tr("All")}
            />
          </div>

          <div className="w-full">
            <Select
              label={tr("Department")}
              value={departmentFilter}
              onChange={(value) => { setDepartmentFilter(value); setCurrentPage(1); }}
              options={availableDepartments.map((d) => ({ label: d === "All" ? "All" : d, value: d }))}
              placeholder={tr("All")}
              disabled={businessUnitFilter === "All"}
            />
          </div>

          <div className="w-full">
            <Select
              label={tr("Status")}
              value={statusFilter}
              onChange={(value) => { setStatusFilter(value as "All" | "Active" | "Inactive"); setCurrentPage(1); }}
              options={[
                { label: "All", value: "All" },
                { label: "Active", value: "Active" },
                { label: "Inactive", value: "Inactive" },
              ]}
              placeholder={tr("All")}
            />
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
            <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={clearFilters}  disabled={!hasFilterValue(searchQuery, businessUnitFilter, departmentFilter, statusFilter, modifiedFromDate, modifiedToDate)} />
            {positionsControl}
          </div>
        </div>
</ConfiguredDesktopFilters>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-hidden flex flex-col">
        <DataTable
          rows={items}
          getRowKey={(item) => item.id}
          columns={positionsLayout.columns}
          columnLayout={positionsLayout}
          action={positionsAction}
          emptyState={
            <TableEmptyState
  title={tr("No positions found")} description={tr("Try adjusting your search or filters")} />
          }
          pagination={
            totalItems > 0 ? (
              <TablePagination currentPage={currentPage} totalPages={totalPages} totalItems={totalItems} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
            ) : undefined
          }
        />
      </div>

      {/* Portal Dropdown */}
      <PortalDropdownMenu isOpen={openDropdownId !== null} onClose={closeDropdown} position={dropdownPosition} minWidth={180}>
        <div className="py-1">
          <button
            onClick={(e) => { e.stopPropagation(); handleEdit(items.find((i) => i.id === openDropdownId)!); }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            <IconPencilMinus className="h-3.5 w-3.5" />
            <span>{tr("Edit Position")}</span>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleRequestToggleStatus(items.find((i) => i.id === openDropdownId)!); }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            {items.find((i) => i.id === openDropdownId)?.isActive ? (
              <><IconToggleLeft className="h-3.5 w-3.5" /><span>{tr("Disable")}</span></>
            ) : (
              <><IconToggleRight className="h-3.5 w-3.5" /><span>{tr("Enable")}</span></>
            )}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleDelete(items.find((i) => i.id === openDropdownId)!); }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{tr("Delete")}</span>
          </button>
        </div>
      </PortalDropdownMenu>

      {/* Add / Edit Modal */}
      <PositionModal
        isOpen={showAddModal || showEditModal}
        onClose={() => { setShowAddModal(false); setShowEditModal(false); setSelectedItem(null); }}
        item={selectedItem}
        isEdit={showEditModal}
        businessUnitOptions={businessUnits}
        allDepartments={departments}
        onSave={async (data) => {
          const payload = {
            name: data.name,
            businessUnit: data.businessUnit,
            department: data.department,
            description: data.description,
            isActive: data.isActive,
            seniorManagement: data.seniorManagement,
          };
          try {
            const saved = showEditModal && selectedItem
              ? await dictionaryApi.updatePosition(selectedItem.id, payload)
              : await dictionaryApi.createPosition(payload);
            openResultModal(
              "success",
              showEditModal ? "Position Updated" : "Position Created",
              `Position "${saved.name}" has been ${showEditModal ? "updated" : "created"} successfully.`
            );
            reload();
          } catch (error) {
            openResultModal(
              "error",
              showEditModal ? "Position Update Failed" : "Position Creation Failed",
              extractApiMessage(error, showEditModal ? tr("Unable to update position.") : tr("Unable to create position."))
            );
            throw error;
          }
        }}
      />

      {/* Delete Confirm */}
      <AlertModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleConfirmDelete}
        type="warning"
        title={tr("Delete Position?")}
        description={
          <div className="space-y-3">
            <p>
              {tr("Are you sure you want to delete")}{" "}
              <strong>{selectedItem?.name}</strong>?
            </p>
            <WarningBanner variant="warning">
              <p className="text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />{" "}
                <span className="font-semibold">{tr("Warning:")}</span> {tr("This action cannot be undone.")}
              </p>
            </WarningBanner>
          </div>
        }
        confirmText="Delete"
        cancelText="Cancel"
        isLoading={isSubmitting}
        showCancel
      />

      <AlertModal
        isOpen={showToggleModal}
        onClose={() => {
          setShowToggleModal(false);
          setSelectedItem(null);
        }}
        onConfirm={handleConfirmToggleStatus}
        type="warning"
        title={`${selectedItem?.isActive ? tr("Deactivate") : tr("Activate")} ${tr("Position?")}`}
        description={
          <div className="space-y-3">
            <p>
              {tr("Are you sure you want to")} {selectedItem?.isActive ? tr("deactivate") : tr("activate")}{" "}
              <strong>{selectedItem?.name}</strong>?
            </p>
            <WarningBanner variant="warning">
              <p className="text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />{" "}
                <span className="font-semibold">{tr("Warning:")}</span> {tr("This change will take effect immediately.")}
              </p>
            </WarningBanner>
          </div>
        }
        confirmText={selectedItem?.isActive ? tr("Deactivate") : "Activate"}
        cancelText="Cancel"
        isLoading={isSubmitting}
        showCancel
      />

      <AlertModal
        isOpen={resultModal.isOpen}
        onClose={closeResultModal}
        onConfirm={closeResultModal}
        type={resultModal.type}
        title={resultModal.title}
        description={resultModal.description}
        confirmText="OK"
        showCancel={false}
      />

      {/* Filter Drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        fields={[
          { id: "statusFilter", label: tr("Status"), value: statusFilter, options: [
              { label: "All", value: "All" },
              { label: "Active", value: "Active" },
              { label: "Inactive", value: "Inactive" },
            ], onChange: (value: string) => setStatusFilter(value as "All" | "Active" | "Inactive") },
          { id: "modifiedFromDate", type: "dateRange", label: tr("Modified Date Range"), from: modifiedFromDate, to: modifiedToDate, onChange: (from, to) => { setModifiedFromDate(from); setModifiedToDate(to); }, placeholder: tr("Select range") },
        ]}
        onApplied={() => setCurrentPage(1)}
        draft={filterDraft}
      >
        <FilterAccordionItem
          label={tr("Business Unit")}
          isExpanded={expandedSections.has("businessUnit")}
          onToggle={() => toggleSection("businessUnit")}
          {...selectionSummary(pickedBusinessUnit, businessUnitChoices)}
        >
          <OptionRows
            options={businessUnitChoices}
            value={pickedBusinessUnit}
            onPick={(unit) => {
              filterDraft.set("businessUnitFilter", setBusinessUnitFilter, unit as "All" | BusinessUnit);
              filterDraft.set("departmentFilter", setDepartmentFilter, "All");
            }}
          />
        </FilterAccordionItem>
        <FilterAccordionItem
          label={tr("Department")}
          isExpanded={expandedSections.has("department")}
          onToggle={() => toggleSection("department")}
          {...selectionSummary(pickedDepartment, departmentChoices)}
        >
          <OptionRows options={departmentChoices} value={pickedDepartment} onPick={(dept) => filterDraft.set("departmentFilter", setDepartmentFilter, dept)} />
        </FilterAccordionItem>
      </FilterDrawer>
    </div>
  );
});

// ─── Position Modal ───────────────────────────────────────────────────────────

interface PositionModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: PositionItem | null;
  isEdit: boolean;
  businessUnitOptions: { label: string; value: string }[];
  allDepartments: DepartmentItem[];
  onSave: (data: Omit<PositionItem, "id" | "createdDate" | "modifiedDate">) => Promise<void>;
}

const PositionModal: React.FC<PositionModalProps> = ({ isOpen, onClose, item, isEdit, businessUnitOptions, allDepartments, onSave }) => {
  const [formData, setFormData] = useState({
    name: item?.name || "",
    businessUnit: (item?.businessUnit || "Corporate") as BusinessUnit,
    department: item?.department || "",
    description: item?.description || "",
    isActive: item?.isActive ?? true,
    seniorManagement: item?.seniorManagement ?? false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<{ [k: string]: string }>({});

  React.useEffect(() => {
    if (item) {
      setFormData({
        name: item.name,
        businessUnit: item.businessUnit,
        department: item.department,
        description: item.description || "",
        isActive: item.isActive,
        seniorManagement: item.seniorManagement ?? false,
      });
    } else {
      setFormData({ name: "", businessUnit: "Corporate", department: "", description: "", isActive: true, seniorManagement: false });
    }
    setErrors({});
  }, [item, isOpen]);

  // Reset department when BU changes in modal
  React.useEffect(() => {
    if (!item) setFormData((prev) => ({ ...prev, department: "" }));
  }, [formData.businessUnit, item]);

  const validate = () => {
    const e: { [k: string]: string } = {};
    if (!formData.name.trim()) e.name = "Position name is required";
    if (!formData.department && !formData.seniorManagement) e.department = "Department is required";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const dirty = useOpenedFormDirty(formData, isOpen);
  const handleSubmit = async () => {
    if (!validate()) return;
    setIsSaving(true);
    try {
      await onSave(formData);
      onClose();
    } catch (error) {
      if (import.meta.env.DEV) console.error("Failed to save position", error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      dirty={dirty}
      onClose={onClose}
      onConfirm={handleSubmit}
        title={`${isEdit ? tr("Edit") : tr("New")} ${tr("Position")}`}
      isLoading={isSaving}
      size="lg"
    >
      <div className="space-y-4">
        {/* Business Unit */}
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Business Unit")} <span className="text-red-500 ml-1">*</span>
          </label>
          <Select
            value={formData.businessUnit}
            onChange={(value) =>
              setFormData((prev) => ({ ...prev, businessUnit: value as BusinessUnit, department: "" }))
            }
            options={businessUnitOptions}
            disabled={isSaving}
          />
        </div>

        {/* Department */}
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Department")} {!formData.seniorManagement && <span className="text-red-500 ml-1">*</span>}
          </label>
          <Select
            value={formData.department}
            onChange={(value) => {
              setFormData((prev) => ({ ...prev, department: value }));
              setErrors((prev) => ({ ...prev, department: "" }));
            }}
            options={[
              { label: formData.seniorManagement ? tr("No department") : tr("Select Department"), value: "" },
              ...allDepartments
                .filter((d) => d.businessUnit === formData.businessUnit)
                .map((d) => ({ raw: true, label: d.name, value: d.name })),
            ]}
            placeholder={formData.seniorManagement ? tr("No department") : tr("Select Department")}
            disabled={isSaving}
          />
          {formData.seniorManagement && <p className="text-xs text-slate-500 mt-1.5">{tr("A senior management position may have no department, for example a director.")}</p>}
          {errors.department && <p className="text-xs text-red-600 mt-1.5">{tr(errors.department)}</p>}
        </div>

        {/* Position Name */}
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Position Name")} <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => { setFormData((prev) => ({ ...prev, name: e.target.value })); setErrors((prev) => ({ ...prev, name: "" })); }}
            className={cn(
              "w-full h-9 px-3 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              errors.name ? "border-red-300 bg-red-50" : "border-slate-200"
            )}
            placeholder={tr("e.g. QA Specialist")}
            disabled={isSaving}
          />
          {errors.name && <p className="text-xs text-red-600 mt-1.5">{tr(errors.name)}</p>}
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Description")}
          </label>
          <textarea
            value={formData.description}
            onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            rows={3}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-none focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            placeholder={tr("Enter position description (optional)")}
            disabled={isSaving}
          />
        </div>

        {/* Senior management: pre-fills the tick of the accounts; the account itself decides who has a matrix of their own */}
        <div>
          <Checkbox
            id="seniorManagement-position"
            checked={formData.seniorManagement}
            onChange={(checked) => { setFormData((prev) => ({ ...prev, seniorManagement: checked })); if (checked) setErrors((prev) => ({ ...prev, department: "" })); }}
            label={tr("Senior management")}
            disabled={isSaving}
          />
          <p className="mt-1 pl-7 text-xs text-slate-500">{tr("Pre-fills the Senior management tick of a user who gets this job title.")}</p>
        </div>

        {/* Active */}
        <div className="flex items-center gap-3">
          <Checkbox
            id="isActive-position"
            checked={formData.isActive}
            onChange={(checked) => setFormData((prev) => ({ ...prev, isActive: checked }))}
            label={tr("Active")}
            disabled={isSaving}
          />
        </div>
      </div>
    </FormModal>
  );
};
