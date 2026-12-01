import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useEffect, useMemo, useState } from "react";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { AlertTriangle, Check, ChevronDown, ChevronUp, MoreVertical, Plus, Search, X } from "lucide-react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Badge } from "@/components/ui/badge/Badge";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import {
  FilterAccordionItem,
  FilterDrawer,
} from "@/components/ui/filter/FilterDrawer";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useOpenedFormDirty } from "@/hooks/useFormDirty";
import { Button } from "@/components/ui/button/Button";
import { Select } from "@/components/ui/select/Select";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { cn } from "@/components/ui/utils";
import { IconFilter2, IconPencilMinus, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { documentSubTypesAdmin } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { dictionaryApi } from "@/services/api";
import { usePortalDropdown } from "@/hooks";
import { useToast } from "@/components/ui/toast";
import { extractApiMessage } from "@/features/settings/dictionaries/utils";
import type { DocumentSubTypeItem, DocumentTypeItem } from "@/features/settings/dictionaries/types";
import { useDictionaryServerTable } from "@/features/settings/dictionaries/hooks/useDictionaryServerTable";
import { usePermissions } from "@/hooks/usePermissions";
import { formatDocumentTypeLookupLabel } from "@/features/documents/shared/documentTypeDisplay";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/TablePrimitives";
import { useResetPageOnChange } from "@/hooks/useResetPageOnChange";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";

type ResultModalState = {
  isOpen: boolean;
  type: "success" | "error";
  title: string;
  description: string;
};

type SubTypeFormData = {
  name: string;
  documentTypeId: string;
  description: string;
  isActive: boolean;
};

type DocumentTypeOption = { label: string; value: string };

/**
 * Document Sub-Types administration. The underlying API
 * is `/documents/administration/document-sub-types`.
 */
export const DocumentSubTypesView: React.FC = () => {
    const {
      openId: openDropdownId,
      position: dropdownPosition,
      getRef: getButtonRef,
      toggle: handleDropdownToggle,
      close: closeDropdown,
    } = usePortalDropdown();
    const { hasPermissionAlias } = usePermissions();
    const canManage = hasPermissionAlias("documents.admin.document_types.manage");
    const navigate = useNavigate();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [selectedItem, setSelectedItem] =
      useState<DocumentSubTypeItem | null>(null);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showToggleModal, setShowToggleModal] = useState(false);
    const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
    const [statusFilter, setStatusFilter] = useViewState<
      "All" | "Active" | "Inactive"
    >("DocumentSubTypesView.statusFilter", "All");
    const [documentTypeFilter, setDocumentTypeFilter] = useViewState("DocumentSubTypesView.documentTypeFilter", "");
    const [modifiedFromDate, setModifiedFromDate] = useState("");
    const [modifiedToDate, setModifiedToDate] = useState("");
    const [expandedSections, setExpandedSections] = useState<Set<string>>(
      new Set(["status", "documentType", "date"]),
    );
    const [resultModal, setResultModal] = useState<ResultModalState>({
      isOpen: false,
      type: "success",
      title: "",
      description: "",
    });
    const [documentTypes, setDocumentTypes] = useState<DocumentTypeItem[]>([]);
    const { showToast } = useToast();

    const {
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
    } = useDictionaryServerTable<DocumentSubTypeItem>({
      fetcher: dictionaryApi.getSubTypesPage,
      defaultSortBy: "name",
      extraParams: {
        status: statusFilter,
        documentType: documentTypeFilter || undefined,
        modifiedFrom: modifiedFromDate || undefined,
        modifiedTo: modifiedToDate || undefined,
      },
    });

    useEffect(() => {
      let mounted = true;
      void dictionaryApi
        .getDocumentTypes()
        .then((result) => {
          if (!mounted) return;
          setDocumentTypes((result || []).filter((item) => item.isActive));
        })
        .catch(() => {
          if (mounted) setDocumentTypes([]);
        });
      return () => {
        mounted = false;
      };
    }, []);

    useResetPageOnChange(setCurrentPage, [statusFilter, documentTypeFilter, modifiedFromDate, modifiedToDate]);

    const documentTypeOptions = useMemo<DocumentTypeOption[]>(() => {
      const activeOptions = documentTypes.map((item) => ({
        label: formatDocumentTypeLookupLabel(item.shortCode, item.name),
        value: item.id,
      }));
      const selectedItem = documentTypeFilter
        ? documentTypes.find((row) => row.id === documentTypeFilter)
        : undefined;
      const selected =
        documentTypeFilter &&
        !activeOptions.some((option) => option.value === documentTypeFilter) &&
        selectedItem
          ? formatDocumentTypeLookupLabel(selectedItem.shortCode, selectedItem.name)
          : "";
      return [
        { label: "All", value: "All" },
        ...activeOptions,
        ...(selected ? [{ label: selected, value: documentTypeFilter }] : []),
      ];
    }, [documentTypeFilter, documentTypes, items, getCatalogLanguage()]);

    const filterDocumentTypeOptions = useMemo<DocumentTypeOption[]>(
      () => [
        { label: "All", value: "All" },
        ...documentTypes.map((item) => ({
          label: formatDocumentTypeLookupLabel(item.shortCode, item.name),
          value: item.id,
        })),
      ],
      [documentTypes, getCatalogLanguage()],
    );

    const openResultModal = (
      type: ResultModalState["type"],
      title: string,
      description: string,
    ) => {
      setResultModal({ isOpen: true, type, title, description });
    };

    const closeResultModal = () =>
      setResultModal((prev) => ({ ...prev, isOpen: false }));

    const handleSave = async (payload: SubTypeFormData) => {
      try {
        let saved;
        if (showEditModal && selectedItem) {
          saved = await dictionaryApi.updateSubType(selectedItem.id, payload);
        } else {
          saved = await dictionaryApi.createSubType(payload);
        }

        openResultModal(
          "success",
          showEditModal ? "Sub-Type Updated" : "Sub-Type Created",
          trFormat(
            showEditModal
              ? 'Sub-type "{name}" has been updated successfully.'
              : 'Sub-type "{name}" has been created successfully.',
            { name: saved.name },
          ),
        );
        reload();
        setShowAddModal(false);
        setShowEditModal(false);
        setSelectedItem(null);
      } catch (error) {
        openResultModal(
          "error",
          showEditModal ? "Sub-Type Update Failed" : "Sub-Type Create Failed",
          extractApiMessage(
            error,
            showEditModal
              ? tr("Unable to update sub-type.")
              : tr("Unable to create sub-type."),
          ),
        );
        throw error;
      }
    };

    const handleRequestToggleStatus = (item: DocumentSubTypeItem) => {
      setSelectedItem(item);
      setShowToggleModal(true);
      closeDropdown();
    };

    const handleConfirmToggleStatus = async () => {
      const item = selectedItem;
      if (!item) return;
      setIsSubmitting(true);
      try {
        const updated = await dictionaryApi.updateSubType(item.id, {
          name: item.name,
          documentTypeId: item.documentTypeId,
          description: item.description,
          isActive: !item.isActive,
        });
        setShowToggleModal(false);
        reload();
        showToast({
          type: "success",
          title: updated.isActive
            ? "Sub-Type Activated"
            : "Sub-Type Deactivated",
          message: trFormat(
            updated.isActive
              ? 'Sub-type "{name}" was activated successfully.'
              : 'Sub-type "{name}" was deactivated successfully.',
            { name: updated.name },
          ),
        });
      } catch (error) {
        setShowToggleModal(false);
        showToast({
          type: "error",
          title: tr("Sub-Type Status Update Failed"),
          message: extractApiMessage(
            error,
            tr("Unable to update sub-type status."),
          ),
        });
      } finally {
        setIsSubmitting(false);
      }
    };


    const clearFilters = () => {
      setSearchQuery("");
      setStatusFilter("All");
      setDocumentTypeFilter("");
      setModifiedFromDate("");
      setModifiedToDate("");
      setCurrentPage(1);
    };

    const hasActiveFilters =
      searchQuery.length > 0 ||
      statusFilter !== "All" ||
      documentTypeFilter.length > 0 ||
      modifiedFromDate.length > 0 ||
      modifiedToDate.length > 0;

    const toggleSection = (section: string) => {
      setExpandedSections((prev) => {
        const next = new Set(prev);
        if (next.has(section)) next.delete(section);
        else next.add(section);
        return next;
      });
    };

    const getOptionClassName = (isActive: boolean) =>
      cn(
        "w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all",
        isActive
          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
          : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50",
      );

  type Row = (typeof items)[number];
  const subTypesColumns: DataTableColumn<Row>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cell: (item, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "name", header: tr("Sub-Type Name"), label: tr("Sub-Type Name"), sort: { direction: sortConfig.key === "name" ? sortConfig.direction : undefined, onSort: () => handleSort("name") }, cell: (item) => <span className="font-medium text-slate-900">{item.name}</span> },
    { id: "documentType", header: tr("Document Type"), label: tr("Document Type"), cell: (item) => <span className="text-slate-700">{item.documentType || "-"}</span> },
    { id: "description", header: "Description", label: "Description", cellClassName: "text-slate-600 max-w-md truncate", cell: (item) => item.description || "-" },
    { id: "isActive", header: "Status", label: "Status", sort: { direction: sortConfig.key === "isActive" ? sortConfig.direction : undefined, onSort: () => handleSort("isActive") }, cell: (item) => (item.isActive ? <Badge color="emerald" size="sm">{tr("Active")}</Badge> : <Badge color={statusColor("INACTIVE")} size="sm">{tr("Inactive")}</Badge>) },
    { id: "modifiedDate", header: tr("Modified Date"), label: tr("Modified Date"), cellClassName: "text-slate-600", cell: (item) => item.modifiedDate },
  ];
  const subTypesAction: DataTableAction<Row> = {
    header: "Action",
    cell: (item) => (canManage ? (<button ref={getButtonRef(item.id)} onClick={(e) => handleDropdownToggle(item.id, e)} className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors" aria-label={tr("More actions")}><MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" /></button>) : null),
  };
  const { layout: subTypesLayout, control: subTypesControl } = useCustomColumnLayout("subTypes", subTypesColumns, subTypesAction);

  return (
    <div className="h-full flex flex-col gap-6">
      <PageHeader
        title={tr("Document Sub-Types")}
        breadcrumbItems={documentSubTypesAdmin(navigate)}
        actions={
          canManage ? (
            <Button
              size="sm"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              {tr("New Sub-Type")}
            </Button>
          ) : undefined
        }
      />

      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex-1 overflow-auto p-4 md:p-5">
      <div className="compact-filter-stack flex-1 flex flex-col gap-4 md:gap-5 min-h-0">
        <div className="bg-white w-full">
          <div className="flex md:hidden flex-col gap-1.5 w-full">
            <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">
              {tr("Search")}
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={tr("Search sub-types...")}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full h-10 pl-10 pr-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setCurrentPage(1);
                    }}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                onClick={() => setIsFilterDrawerOpen(true)}
                className="whitespace-nowrap gap-2"
              >
                <IconFilter2 className="h-4 w-4" />
                {tr("Filters")}
              </Button>
            </div>
          </div>

<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{subTypesControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={searchQuery}
      onChange={(e) => {
        setSearchQuery(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search sub-types...")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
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
    {
      id: 'documentTypeFilter || "All"',
      label: tr("Document Type"),
      value: String(documentTypeFilter || "All"),
      options: filterDocumentTypeOptions,
      onChange: (value) => {
        setDocumentTypeFilter(value === "All" ? "" : String(value));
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
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
                {tr("Search")}
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={tr("Search sub-types...")}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full h-9 pl-10 pr-4 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="w-full">
              <Select
                label={tr("Status")}
                value={statusFilter}
                onChange={(value) => {
                  setStatusFilter(value as "All" | "Active" | "Inactive");
                  setCurrentPage(1);
                }}
                options={[
                  { label: "All", value: "All" },
                  { label: "Active", value: "Active" },
                  { label: "Inactive", value: "Inactive" },
                ]}
                placeholder={tr("All")}
              />
            </div>

            <div className="w-full">
              <Select
                label={tr("Document Type")}
                value={documentTypeFilter || "All"}
                onChange={(value) => {
                  setDocumentTypeFilter(value === "All" ? "" : String(value));
                  setCurrentPage(1);
                }}
                options={filterDocumentTypeOptions}
                placeholder={tr("All")}
                enableSearch={true}
              />
            </div>

            <div className="w-full">
              <DateRangePicker
                label={tr("Modified Date Range")}
                startDate={modifiedFromDate}
                endDate={modifiedToDate}
                onStartDateChange={(v) => {
                  setModifiedFromDate(v);
                  setCurrentPage(1);
                }}
                onEndDateChange={(v) => {
                  setModifiedToDate(v);
                  setCurrentPage(1);
                }}
                placeholder={tr("Select range")}
              />
            </div>

            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={clearFilters} disabled={!hasActiveFilters} />
            {subTypesControl}
            </div>
          </div>
</ConfiguredDesktopFilters>
        </div>

        <div className="flex-1 overflow-hidden border border-slate-200 rounded-xl bg-white shadow-sm flex flex-col">
          <DataTable
            rows={items}
            getRowKey={(item) => item.id}
            columns={subTypesLayout.columns}
            columnLayout={subTypesLayout}
            action={subTypesAction}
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

        <PortalDropdownMenu
          isOpen={!!openDropdownId}
          onClose={closeDropdown}
          position={dropdownPosition}
        >
          <div className="py-1.5">
            <button
              onClick={(e) => {
                e.stopPropagation();
                const item = items.find(
                  (current) => current.id === openDropdownId,
                );
                if (item) setSelectedItem(item);
                setShowEditModal(true);
                closeDropdown();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
            >
              <IconPencilMinus className="h-3.5 w-3.5" />
              <span>{tr("Edit Sub-Type")}</span>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                const item = items.find(
                  (current) => current.id === openDropdownId,
                );
                if (item) handleRequestToggleStatus(item);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
            >
              {items.find((current) => current.id === openDropdownId)
                ?.isActive ? (
                <>
                  <IconToggleLeft className="h-3.5 w-3.5" />
                  <span>{tr("Disable")}</span>
                </>
              ) : (
                <>
                  <IconToggleRight className="h-3.5 w-3.5" />
                  <span>{tr("Enable")}</span>
                </>
              )}
            </button>
          </div>
        </PortalDropdownMenu>

        <SubTypeModal
          isOpen={showAddModal || showEditModal}
          onClose={() => {
            setShowAddModal(false);
            setShowEditModal(false);
            setSelectedItem(null);
          }}
          item={selectedItem}
          isEdit={showEditModal}
          onSave={handleSave}
          documentTypeOptions={documentTypes.map((item) => ({
            label: formatDocumentTypeLookupLabel(item.shortCode, item.name),
            value: item.id,
          }))}
        />


        <AlertModal
          isOpen={showToggleModal}
          onClose={() => {
            setShowToggleModal(false);
            setSelectedItem(null);
          }}
          onConfirm={handleConfirmToggleStatus}
          type="warning"
          title={`${selectedItem?.isActive ? tr("Deactivate") : tr("Activate")} ${tr("Sub-Type?")}`}
          description={
            <div className="space-y-3">
              <p>
                {tr("Are you sure you want to")}{" "}
                {selectedItem?.isActive ? tr("deactivate") : tr("activate")}{" "}
                <strong>{selectedItem?.name}</strong>?
              </p>
              <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-3">
                <p className="text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />{" "}
                  <span className="font-semibold">{tr("Warning:")}</span> {tr("This change will take effect immediately.")}
                </p>
              </div>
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
          title={resultModal.title}
          description={resultModal.description}
          type={resultModal.type}
          confirmText="OK"
          showCancel={false}
        />

        <FilterDrawer
          isOpen={isFilterDrawerOpen}
          onClose={() => setIsFilterDrawerOpen(false)}
          onClear={clearFilters}
          onApply={() => setIsFilterDrawerOpen(false)}
        >
          <FilterAccordionItem
            label={tr("Status")}
            isExpanded={expandedSections.has("status")}
            onToggle={() => toggleSection("status")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {[
                { label: "All", value: "All" },
                { label: "Active", value: "Active" },
                { label: "Inactive", value: "Inactive" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setStatusFilter(opt.value as "All" | "Active" | "Inactive");
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(statusFilter === opt.value)}
                >
                  <span className="text-xs">{tr(opt.label)}</span>
                  {statusFilter === opt.value && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ))}
            </div>
          </FilterAccordionItem>

          <FilterAccordionItem
            label={tr("Document Type")}
            isExpanded={expandedSections.has("documentType")}
            onToggle={() => toggleSection("documentType")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {filterDocumentTypeOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setDocumentTypeFilter(opt.value === "All" ? "" : opt.value);
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(
                    (documentTypeFilter || "All") === opt.value,
                  )}
                >
                  <span className="text-xs">{tr(opt.label)}</span>
                  {(documentTypeFilter || "All") === opt.value && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ))}
            </div>
          </FilterAccordionItem>

          <FilterAccordionItem
            label={tr("Modified Date Range")}
            isExpanded={expandedSections.has("date")}
            onToggle={() => toggleSection("date")}
          >
            <div className="pt-2 pb-4">
              <DateRangePicker
                label=""
                startDate={modifiedFromDate}
                endDate={modifiedToDate}
                onStartDateChange={(v) => {
                  setModifiedFromDate(v);
                  setCurrentPage(1);
                }}
                onEndDateChange={(v) => {
                  setModifiedToDate(v);
                  setCurrentPage(1);
                }}
                placeholder={tr("Select range")}
              />
            </div>
          </FilterAccordionItem>
        </FilterDrawer>
      </div>
          </div>
        </div>
      </div>
    </div>
    );
  };

interface SubTypeModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: DocumentSubTypeItem | null;
  isEdit: boolean;
  onSave: (data: SubTypeFormData) => Promise<void>;
  documentTypeOptions: DocumentTypeOption[];
}

const SubTypeModal: React.FC<SubTypeModalProps> = ({
  isOpen,
  onClose,
  item,
  isEdit,
  onSave,
  documentTypeOptions,
}) => {
  const documentTypeSelectOptions = useMemo(() => {
    if (
      !item?.documentTypeId ||
      documentTypeOptions.some((option) => option.value === item.documentTypeId)
    ) {
      return documentTypeOptions;
    }
    return [
      ...documentTypeOptions,
      {
        label: item.documentType || "—",
        value: item.documentTypeId,
      },
    ];
  }, [documentTypeOptions, item?.documentType, item?.documentTypeId]);

  const [formData, setFormData] = useState<SubTypeFormData>({
    name: item?.name || "",
    documentTypeId: item?.documentTypeId || "",
    description: item?.description || "",
    isActive: item?.isActive ?? true,
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name,
        documentTypeId: item.documentTypeId,
        description: item.description || "",
        isActive: item.isActive,
      });
    } else {
      setFormData({
        name: "",
        documentTypeId: "",
        description: "",
        isActive: true,
      });
    }
  }, [item, isOpen]);

  const dirty = useOpenedFormDirty(formData, isOpen);
  const handleSubmit = async () => {
    setIsSaving(true);
    try {
      await onSave(formData);
      onClose();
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
      title={isEdit ? tr("Edit Sub-Type") : tr("New Sub-Type")}
      isLoading={isSaving}
      size="lg"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Sub-Type Name")}<span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            placeholder={tr("Enter name")}
            required
            disabled={isSaving}
          />
        </div>

        <div>
          <Select
            label={<>{tr("Document Type")}<span className="text-red-500 ml-1">*</span></>}
            value={formData.documentTypeId}
            onChange={(value) =>
              setFormData({ ...formData, documentTypeId: String(value) })
            }
            options={documentTypeSelectOptions}
            placeholder={tr("Select document type...")}
            enableSearch={true}
            disabled={isSaving}
          />
        </div>

        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Description")}
          </label>
          <textarea
            value={formData.description}
            onChange={(e) =>
              setFormData({ ...formData, description: e.target.value })
            }
            className="w-full h-24 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 resize-none"
            placeholder={tr("Enter description")}
            disabled={isSaving}
          />
        </div>

        <Checkbox
          id="subtype-active"
          checked={formData.isActive}
          onChange={(checked) => setFormData({ ...formData, isActive: checked })}
          disabled={isSaving}
          label={tr("Active")}
        />
      </div>
    </FormModal>
  );
};
