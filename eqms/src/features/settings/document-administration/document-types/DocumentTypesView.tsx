import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import React, { useEffect, useState } from "react";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { AlertTriangle, Check, ChevronDown, ChevronUp, MoreVertical, Plus, Search, X } from "lucide-react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Badge } from "@/components/ui/badge/Badge";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { FilterAccordionItem, FilterDrawer } from "@/components/ui/filter/FilterDrawer";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useOpenedFormDirty } from "@/hooks/useFormDirty";
import { Button } from "@/components/ui/button/Button";
import { Select } from "@/components/ui/select/Select";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { cn } from "@/components/ui/utils";
import { IconFilter2, IconPencilMinus, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { documentTypesAdmin } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { dictionaryApi } from "@/api/dictionary";
import { documentNameFormatApi } from "@/features/settings/api/documentNameFormats";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useToast } from "@/components/ui/toast";
import { extractApiMessage } from "@/utils/dictionaries";
import type { DocumentTypeItem } from "@/types/dictionaries.types";
import type { DocumentNameFormatItem } from "@/features/settings/document-administration/document-name-formats/documentNameFormat.types";
import { useDictionaryServerTable } from "@/hooks/useDictionaryServerTable";
import { usePermissions } from "@/hooks/usePermissions";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { FileIcon } from "@/components/explorer/explorerIcons";
import { typeColor } from "@/components/explorer/explorerModel";
import { ColorPickerInput } from "@/components/ui/color-picker/ColorPickerInput";
import { useResetPageOnChange } from "@/hooks/useResetPageOnChange";
import { tr, trFormat } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type ResultModalState = {
  isOpen: boolean;
  type: "success" | "error";
  title: string;
  description: string;
};

type DocumentTypeFormData = {
  name: string;
  shortCode: string;
  currentSequence: number;
  description: string;
  isActive: boolean;
  nameFormatId: string | null;
  iconLabel: string;
  iconColor: string;
  periodicReviewCycleMonths: number | null;
  skipReview: boolean;
  skipApproval: boolean;
  skipTraining: boolean;
  allowsOnlineRecords: boolean;
};

/**
 * Document Types administration. The underlying API
 * is `/documents/administration/document-types`.
 */
export const DocumentTypesView: React.FC = () => {
  const { openId: openDropdownId, position: dropdownPosition, getRef: getButtonRef, toggle: handleDropdownToggle, close: closeDropdown } = usePortalDropdown();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("documents.admin.document_types.manage");
  const navigate = useNavigate();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedItem, setSelectedItem] = useState<DocumentTypeItem | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useViewState<"All" | "Active" | "Inactive">("DocumentTypesView.statusFilter", "All");
  const [modifiedFromDate, setModifiedFromDate] = useState("");
  const [modifiedToDate, setModifiedToDate] = useState("");
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["status", "date"]));
  const [resultModal, setResultModal] = useState<ResultModalState>({
    isOpen: false,
    type: "success",
    title: "",
    description: "",
  });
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
  } = useDictionaryServerTable<DocumentTypeItem>({
    fetcher: dictionaryApi.getDocumentTypesPage,
    defaultSortBy: "name",
    extraParams: {
      status: statusFilter,
      modifiedFrom: modifiedFromDate || undefined,
      modifiedTo: modifiedToDate || undefined,
    },
  });

  const openResultModal = (type: ResultModalState["type"], title: string, description: string) => {
    setResultModal({ isOpen: true, type, title, description });
  };

  const closeResultModal = () => setResultModal((prev) => ({ ...prev, isOpen: false }));

  useResetPageOnChange(setCurrentPage, [statusFilter, modifiedFromDate, modifiedToDate]);

  const handleSave = async (payload: DocumentTypeFormData) => {
    try {
      let saved;
      if (showEditModal && selectedItem) {
        // The API validates a complete dictionary record. Sequence is included
        // unchanged because it is allocated exclusively by the server.
        saved = await dictionaryApi.updateDocumentType(selectedItem.id, payload);
      } else {
        saved = await dictionaryApi.createDocumentType(payload);
      }

      openResultModal(
        "success",
        showEditModal ? "Document Type Updated" : "Document Type Created",
        `Document type "${saved.name}" has been ${showEditModal ? "updated" : "created"} successfully.`
      );
      reload();
      setShowAddModal(false);
      setShowEditModal(false);
      setSelectedItem(null);
    } catch (error) {
      openResultModal(
        "error",
        showEditModal ? tr("Document Type Update Failed") : tr("Document Type Create Failed"),
        extractApiMessage(error, showEditModal ? tr("Unable to update document type.") : tr("Unable to create document type."))
      );
      throw error;
    }
  };

  const handleRequestToggleStatus = (item: DocumentTypeItem) => {
    setSelectedItem(item);
    setShowToggleModal(true);
    closeDropdown();
  };

  const handleConfirmToggleStatus = async () => {
    const item = selectedItem;
    if (!item) return;
    setIsSubmitting(true);
    try {
      const updated = await dictionaryApi.updateDocumentType(item.id, {
        name: item.name,
        shortCode: item.shortCode,
        currentSequence: item.currentSequence,
        description: item.description,
        isActive: !item.isActive,
        nameFormatId: item.nameFormatId,
        iconLabel: item.iconLabel,
        iconColor: item.iconColor,
        periodicReviewCycleMonths: item.periodicReviewCycleMonths ?? null,
        skipReview: Boolean(item.skipReview),
        skipApproval: Boolean(item.skipApproval),
        skipTraining: Boolean(item.skipTraining),
        allowsOnlineRecords: Boolean(item.allowsOnlineRecords),
      });
      setShowToggleModal(false);
      reload();
      showToast({
        type: "success",
        title: updated.isActive ? "Document Type Activated" : "Document Type Deactivated",
        message: `Document type "${updated.name}" was ${updated.isActive ? "activated" : "deactivated"} successfully.`,
      });
    } catch (error) {
      setShowToggleModal(false);
      showToast({
        type: "error",
        title: tr("Document Type Status Update Failed"),
        message: extractApiMessage(error, "Unable to update document type status."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setModifiedFromDate("");
    setModifiedToDate("");
    setCurrentPage(1);
  };

  const hasActiveFilters =
    searchQuery.length > 0 ||
    statusFilter !== "All" ||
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
        : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
    );

  type Row = (typeof items)[number];
  const docTypesColumns: DataTableColumn<Row>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cell: (item, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "name", header: tr("Document Type Name"), label: tr("Document Type Name"), sort: { direction: sortConfig.key === "name" ? sortConfig.direction : undefined, onSort: () => handleSort("name") }, cell: (item) => <span className="font-medium text-slate-900">{item.name}</span> },
    { id: "shortCode", header: tr("Short Code"), label: tr("Short Code"), cell: (item) => <Badge color="emerald" size="sm">{item.shortCode}</Badge> },
    { id: "icon", header: "Icon", label: "Icon", cell: (item) => <FileIcon type={item.name} label={item.iconLabel || item.shortCode} color={item.iconColor || undefined} className="h-7 w-7" /> },
    { id: "currentSequence", header: tr("Document Number Sequence"), label: tr("Document Number Sequence"), cell: (item) => (<div className="flex flex-col gap-0.5 sm:gap-1"><span className="font-medium text-slate-900">{item.lastIssuedDocumentNumber ?? tr("No number issued")}</span><span className="text-2xs sm:text-xs text-slate-500">{trFormat("Next: {number}", { number: item.nextDocumentNumber ?? "-" })}</span></div>) },
    { id: "reviewCycle", header: tr("Review Cycle (Months)"), label: tr("Review Cycle (Months)"), cell: (item) => (item.periodicReviewCycleMonths ? String(item.periodicReviewCycleMonths) : "—") },
    { id: "description", header: "Description", label: "Description", cellClassName: "text-slate-600 max-w-md truncate", cell: (item) => item.description || "-" },
    { id: "isActive", header: "Status", label: "Status", sort: { direction: sortConfig.key === "isActive" ? sortConfig.direction : undefined, onSort: () => handleSort("isActive") }, cell: (item) => (item.isActive ? <Badge color="emerald" size="sm">{tr("Active")}</Badge> : <Badge color={statusColor("INACTIVE")} size="sm">{tr("Inactive")}</Badge>) },
    { id: "modifiedDate", header: tr("Modified Date"), label: tr("Modified Date"), cellClassName: "text-slate-600", cell: (item) => item.modifiedDate },
  ];
  const docTypesAction: DataTableAction<Row> = {
    header: "Action",
    cell: (item) => (canManage ? (<button ref={getButtonRef(item.id)} onClick={(e) => handleDropdownToggle(item.id, e)} className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors" aria-label={tr("More actions")}><MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" /></button>) : null),
  };
  const { layout: docTypesLayout, control: docTypesControl } = useCustomColumnLayout("docTypes", docTypesColumns, docTypesAction);

  return (
    <div className="h-full flex flex-col gap-6">
      <PageHeader
        title={tr("Document Types")}
        breadcrumbItems={documentTypesAdmin(navigate)}
        actions={
          canManage ? (
            <Button
              size="sm"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              {tr("New Document Type")}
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
          <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tr("Search")}</label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search document types...")}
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
            <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
              <IconFilter2 className="h-4 w-4" />
              {tr("Filters")}
            </Button>
          </div>
        </div>

<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{docTypesControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={searchQuery}
      onChange={(e) => {
        setSearchQuery(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search document types...")}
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
<div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <div className="w-full">
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Search")}</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr("Search document types...")}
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
            {docTypesControl}
          </div>
        </div>
</ConfiguredDesktopFilters>
      </div>

      <div className="flex-1 overflow-hidden flex flex-col">
        <DataTable
          rows={items}
          getRowKey={(item) => item.id}
          columns={docTypesLayout.columns}
          columnLayout={docTypesLayout}
          action={docTypesAction}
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
              const item = items.find((current) => current.id === openDropdownId);
              if (item) setSelectedItem(item);
              setShowEditModal(true);
              closeDropdown();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            <IconPencilMinus className="h-3.5 w-3.5" />
            <span>{tr("Edit Document Type")}</span>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              const item = items.find((current) => current.id === openDropdownId);
              if (item) handleRequestToggleStatus(item);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 transition-colors"
          >
            {items.find((current) => current.id === openDropdownId)?.isActive ? (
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

      <DocumentTypeModal
        isOpen={showAddModal || showEditModal}
        onClose={() => {
          setShowAddModal(false);
          setShowEditModal(false);
          setSelectedItem(null);
        }}
        item={selectedItem}
        isEdit={showEditModal}
        onSave={handleSave}
      />

      <AlertModal
        isOpen={showToggleModal}
        onClose={() => {
          setShowToggleModal(false);
          setSelectedItem(null);
        }}
        onConfirm={handleConfirmToggleStatus}
        type="warning"
        title={`${selectedItem?.isActive ? tr("Deactivate") : tr("Activate")} ${tr("Document Type?")}`}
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
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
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

interface DocumentTypeModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: DocumentTypeItem | null;
  isEdit: boolean;
  onSave: (data: DocumentTypeFormData) => Promise<void>;
}

const DocumentTypeModal: React.FC<DocumentTypeModalProps> = ({ isOpen, onClose, item, isEdit, onSave }) => {
  const [formData, setFormData] = useState<DocumentTypeFormData>({
    name: item?.name || "",
    shortCode: item?.shortCode || "",
    currentSequence: item?.currentSequence || 0,
    description: item?.description || "",
    isActive: item?.isActive ?? true,
    nameFormatId: item?.nameFormatId ?? null,
    iconLabel: item?.iconLabel ?? "",
    iconColor: item?.iconColor ?? "",
    periodicReviewCycleMonths: item?.periodicReviewCycleMonths ?? null,
    skipReview: Boolean(item?.skipReview),
    skipApproval: Boolean(item?.skipApproval),
    skipTraining: Boolean(item?.skipTraining),
    allowsOnlineRecords: Boolean(item?.allowsOnlineRecords),
  });
  const [isSaving, setIsSaving] = useState(false);
  const [eligibleFormats, setEligibleFormats] = useState<DocumentNameFormatItem[]>([]);

  // The backend rejects a Short Code change once any document number has been issued for this
  // type (the code is frozen into every document/revision/controlled-copy number).
  const shortCodeLocked =
    isEdit && (!!item?.lastIssuedDocumentNumber || (item?.currentSequence ?? 0) > 0);

  useEffect(() => {
    if (!isOpen) return;
    documentNameFormatApi.getFormats().then((formats) => {
      // Only a Format eligible for real document-number generation is offered here -- see
      // DocumentComponentResolver#isEligibleAsDocumentNumberFormat. Richer formats stay usable
      // for preview/cataloging (Document Name Formats screen) but would be silently rejected by
      // the backend if picked here, so they're filtered out rather than shown and then failing.
      setEligibleFormats(formats.filter((f) => f.isActive && f.eligibleForDocumentNumber));
    });
  }, [isOpen]);

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name,
        shortCode: item.shortCode,
        currentSequence: item.currentSequence,
        description: item.description || "",
        isActive: item.isActive,
        nameFormatId: item.nameFormatId ?? null,
        iconLabel: item.iconLabel ?? "",
        iconColor: item.iconColor ?? "",
        periodicReviewCycleMonths: item.periodicReviewCycleMonths ?? null,
        skipReview: Boolean(item.skipReview),
        skipApproval: Boolean(item.skipApproval),
        skipTraining: Boolean(item.skipTraining),
        allowsOnlineRecords: Boolean(item.allowsOnlineRecords),
      });
    } else {
      setFormData({
        name: "",
        shortCode: "",
        currentSequence: 0,
        description: "",
        isActive: true,
        nameFormatId: null,
        iconLabel: "",
        iconColor: "",
        periodicReviewCycleMonths: null,
        skipReview: false,
        skipApproval: false,
        skipTraining: false,
        allowsOnlineRecords: false,
      });
    }
  }, [item, isOpen]);

  // the text on the icon follows the Short Code until the person types their own
  const defaultIconText = formData.shortCode.toUpperCase().replace(/[^A-Z0-9_/-]/g, "").slice(0, 6);
  const iconText = formData.iconLabel || defaultIconText;

  const dirty = useOpenedFormDirty(formData, isOpen);
  const handleSubmit = async () => {
    setIsSaving(true);
    try {
      await onSave({
        ...formData,
        shortCode: formData.shortCode.toUpperCase(),
        // the same as the Short Code means "follow it"
        iconLabel: formData.iconLabel === defaultIconText ? "" : formData.iconLabel,
      });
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
      title={isEdit ? tr("Edit Document Type") : tr("New Document Type")}
      isLoading={isSaving}
      size="xl"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Document Type Name")}<span className="text-red-500 ml-1">*</span>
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
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
            {tr("Short Code")}<span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            value={formData.shortCode}
            onChange={(e) =>
              !shortCodeLocked && setFormData({ ...formData, shortCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_/-]/g, "") })
            }
            maxLength={20}
            className={cn(
              "w-full h-9 px-3 border border-slate-200 rounded-lg text-sm uppercase focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              shortCodeLocked && CONTROL_STATE_CLASSES.readonlyField
            )}
            placeholder={tr("e.g., SOP, POL")}
            required
            readOnly={shortCodeLocked}
            disabled={isSaving || shortCodeLocked}
          />
        </div>

        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
                  {isEdit ? tr("Issued Sequence") : tr("Starting Sequence")}
            {!isEdit && <span className="text-red-500 ml-1">*</span>}
          </label>
          <input
            type="number"
            value={formData.currentSequence}
            onChange={(e) => setFormData({ ...formData, currentSequence: parseInt(e.target.value, 10) || 0 })}
            min={0}
            className={cn(
              "w-full h-9 px-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              isEdit && "bg-slate-50 text-slate-500 cursor-not-allowed"
            )}
            required={!isEdit}
            disabled={isSaving || isEdit}
          />
          {isEdit && (
            <p className="mt-1.5 text-xs text-slate-500">
              {tr("Issued Sequence is managed automatically when a document number is allocated.")}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Document Number Format")}</label>
          <Select
            value={formData.nameFormatId ?? ""}
            onChange={(v) => setFormData({ ...formData, nameFormatId: v || null })}
            options={eligibleFormats.map((f) => ({ label: `${f.name} (e.g. ${f.previewExample})`, value: f.id }))}
            placeholder={tr("Use default (Standard)")}
            disabled={isSaving}
          />
        </div>

        <div className="space-y-2 rounded-lg border border-slate-200 p-3 md:col-span-2">
          <p className="text-xs sm:text-sm font-medium text-slate-700">{tr("Stages skipped for documents of this type")}</p>
          <Checkbox
            id="skipReview doc-type"
            checked={formData.skipReview}
            onChange={(checked) => setFormData({ ...formData, skipReview: checked })}
            label={tr("Skip Review (no Reviewer is chosen)")}
            disabled={isSaving}
          />
          <Checkbox
            id="skipApproval doc-type"
            checked={formData.skipApproval}
            onChange={(checked) => setFormData({ ...formData, skipApproval: checked })}
            label={tr("Skip Approval (no Approver is chosen)")}
            disabled={isSaving}
          />
          <Checkbox
            id="skipTraining doc-type"
            checked={formData.skipTraining}
            onChange={(checked) => setFormData({ ...formData, skipTraining: checked })}
            label={tr("Skip Training (no Distribution List, no impact assessment, no Training Number)")}
            disabled={isSaving}
          />
        </div>

        <div className="space-y-2 rounded-lg border border-slate-200 p-3 md:col-span-2">
          <p className="text-xs sm:text-sm font-medium text-slate-700">{tr("Online Records")}</p>
          <Checkbox
            id="allowsOnlineRecords doc-type"
            checked={formData.allowsOnlineRecords}
            onChange={(checked) => setFormData({ ...formData, allowsOnlineRecords: checked })}
            label={tr("Allow online records (an Effective document of this type can be copied into a record that people fill in and sign)")}
            disabled={isSaving}
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Periodic Review Cycle (Months)")}</label>
          <input
            type="number"
            value={formData.periodicReviewCycleMonths ?? ""}
            onChange={(e) => setFormData({ ...formData, periodicReviewCycleMonths: e.target.value === "" ? null : Math.min(600, Math.max(1, parseInt(e.target.value, 10) || 1)) })}
            min={1}
            max={600}
            className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            disabled={isSaving}
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Knowledge Base Icon")}</label>
          <div className="flex flex-wrap items-center gap-3">
            <FileIcon type={formData.name} label={iconText} color={formData.iconColor || undefined} className="h-12 w-[3.25rem] shrink-0 drop-shadow-sm" />
            <input
              type="text"
              aria-label={tr("Icon text")}
              value={iconText}
              onChange={(e) => setFormData({ ...formData, iconLabel: e.target.value.toUpperCase().replace(/[^A-Z0-9_/-]/g, "").slice(0, 6) })}
              maxLength={6}
              className="h-9 w-28 px-3 border border-slate-200 rounded-lg text-sm uppercase focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              placeholder={tr("Text")}
              disabled={isSaving}
            />
            <div className="w-36">
              <ColorPickerInput value={formData.iconColor || typeColor(formData.name)} onChange={(color) => setFormData({ ...formData, iconColor: color.toLowerCase() })} disabled={isSaving} />
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, iconLabel: "", iconColor: "" })} disabled={isSaving || (!formData.iconLabel && !formData.iconColor)}>
              {tr("Default")}
            </Button>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Description")}</label>
          <textarea
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            rows={3}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-none focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            placeholder={tr("Enter description (optional)")}
            disabled={isSaving}
          />
        </div>

        <div className="flex items-center gap-3">
          <Checkbox
            id="isActive doc-type"
            checked={formData.isActive}
            onChange={(checked) => setFormData({ ...formData, isActive: checked })}
            label={tr("Active")}
            disabled={isSaving}
          />
        </div>
      </div>
    </FormModal>
  );
};
