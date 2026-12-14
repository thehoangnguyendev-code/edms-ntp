import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { downloadTableExport } from '@/api/tableExport';
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Download,
  MoreVertical,
  Search,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { auditTrail } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Button } from "@/components/ui/button/Button";
import { Select } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { formatDateTime } from "@/utils/format";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { IconFilter2, IconInfoCircle } from "@tabler/icons-react";
import { PortalDropdownPosition, usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useDebounce } from "@/hooks/useDebounce";
import { useUrlStateSync } from "@/hooks/useUrlStateSync";
import { auditTrailApi } from "@/api/auditTrail";
import { AuditTrailDetailView } from "./AuditTrailDetailView";
import { AuditExportModal } from "@/components/audit-trail/AuditExportModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { getAuditActionBadgeClass } from "@/components/audit-trail/utils/actionBadge";
import { getDefaultAuditTrailDateRange } from "@/components/audit-trail/utils/dateRange";
import { AUDIT_ACTION_VERBS } from "./utils/auditActionVerbs";
import {
  FilterDrawer,
} from "@/components/ui/filter/FilterDrawer";
import { rangeSummary, selectionSummary } from "@/components/ui/filter/filterSummary";
import { FilterOptionButton } from "@/components/ui/filter/FilterOptionButton";
import type { AuditTrailRecord } from "@/types/auditTrail.types";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";

const formatSignatureId = (id?: string | null): string => {
  if (!id || !id.trim()) return "";
  const trimmed = id.trim();
  if (trimmed.startsWith("SIG-") || trimmed.startsWith("ESIG-")) return trimmed;
  const cleaned = trimmed.replace(/-/g, "").toUpperCase();
  return `SIG-${cleaned.substring(0, 8)}`;
};

const ACTION_OPTIONS = [
  { label: "All", value: "All" },
  ...AUDIT_ACTION_VERBS.map((verb) => ({ label: verb, value: verb })),
];

// the names of the Module column (AuditMenuModule on the server); the prefix tells the server to filter by them
const MODULE_OPTIONS = [
  { label: "All", value: "" },
  ...["Document Control", "Training Management", "Reports", "Audit Trail", "Backup & Restore", "Security & Authorization",
    "Application Settings", "System Administration", "Notifications", "Self-Service", "Other"].map((name) => ({ label: name, value: `menu:${name}` })),
];

import { hasESignature, mapModuleLabel, buildStatusChange, formatProgressDuration } from "@/components/audit-trail/utils/recordColumns";
import { ROUTES } from "@/config/routes";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

interface DropdownMenuProps {
  record: AuditTrailRecord;
  isOpen: boolean;
  onClose: () => void;
  onViewDetails: () => void;
  onExport: () => void;
  position: PortalDropdownPosition;
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({
  isOpen,
  onClose,
  onViewDetails,
  onExport,
  position,
}) => (
  <PortalDropdownMenu
    isOpen={isOpen}
    onClose={onClose}
    position={position}
    minWidth={200}
  >
    <div className="py-1">
      <button
        onClick={(e) => {
          e.stopPropagation();
          onViewDetails();
        }}
        className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
      >
        <IconInfoCircle className="h-4 w-4 flex-shrink-0" />
        <span className="font-medium">{tr("View Details")}</span>
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onExport();
        }}
        className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
      >
        <Download className="h-4 w-4 flex-shrink-0" />
        <span className="font-medium">{tr("Export")}</span>
      </button>
    </div>
  </PortalDropdownMenu>
);

/**
 * The All Records screen. With {@code userId} it is the same screen for one account (the Audit Trail tab of the User Profile): the user is fixed and not offered as a
 * filter, the address of the page is not touched, and the choices it keeps are its own, not those of the Audit Trail menu.
 */
export const AuditTrailView: React.FC<{ userId?: string }> = ({ userId }) => {
  const embedded = Boolean(userId);
  const viewKey = (name: string) => (userId ? `UserProfileAudit.${userId}.${name}` : `AuditTrailView.${name}`);
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [records, setRecords] = useState<AuditTrailRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AuditTrailRecord | null>(
    null,
  );
  const [exportingRecord, setExportingRecord] =
    useState<AuditTrailRecord | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isBulkExportESignOpen, setIsBulkExportESignOpen] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [userOptions, setUserOptions] = useState<
    { label: string; value: string }[]
  >([{ label: "All", value: "" }]);
  const [isUserOptionsLoading, setIsUserOptionsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useViewState(viewKey("searchQuery"), "");
  const debouncedSearchQuery = useDebounce(searchQuery, SEARCH_DEBOUNCE_MS);
  const [actionFilter, setActionFilter] = useViewState<string>(viewKey("actionFilter"), "All");
  const [moduleFilter, setModuleFilter] = useViewState(viewKey("moduleFilter"), "");
  const [chosenUser, setUserFilter] = useViewState(viewKey("userFilter"), "");
  const userFilter = userId ?? chosenUser;
  /** One object whose whole history is shown (from the link on a record's detail); the code is the words the chip shows. */
  const [entityFilter, setEntityFilter] = useViewState<{ id: string; code: string } | null>(viewKey("entityFilter"), null);
  const [eSignatureFilter, setESignatureFilter] = useViewState<
    "All" | "Yes" | "No"
  >(viewKey("eSignatureFilter"), "All");
  const defaultDateRange = useMemo(() => getDefaultAuditTrailDateRange(), []);
  const [dateFrom, setDateFrom] = useViewState(viewKey("dateFrom"), defaultDateRange.startDate);
  const [dateTo, setDateTo] = useViewState(viewKey("dateTo"), defaultDateRange.endDate);
  const [currentPage, setCurrentPage] = useViewState(viewKey("currentPage"), 1);
  const [itemsPerPage, setItemsPerPage] = useViewState(viewKey("itemsPerPage"), 10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sortConfig, setSortConfig] = useViewState<{
    key: "timestamp" | "user" | "module" | "action" | "entityId";
    direction: "asc" | "desc";
  }>(viewKey("sortConfig"), { key: "timestamp", direction: "desc" });
  const pendingPageResetRef = useRef(false);

  const {
    openId: openDropdownId,
    position: dropdownPosition,
    getRef,
    toggle: handleDropdownToggle,
    close: closeDropdown,
  } = usePortalDropdown();
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  useUrlStateSync({ searchParams, setSearchParams, enabled: !embedded, read: (searchParams) => {
    const defaults = getDefaultAuditTrailDateRange();
    setSearchQuery(searchParams.get("search") ?? "");
    setActionFilter(searchParams.get("action") ?? "All");
    setUserFilter(searchParams.get("user") ?? "");
    setModuleFilter(searchParams.get("module") ?? "");
    const entityIdParam = searchParams.get("entityId");
    const entityCodeParam = searchParams.get("objectCode") ?? "";
    setEntityFilter((current) => (entityIdParam ? (current?.id === entityIdParam && current.code === entityCodeParam ? current : { id: entityIdParam, code: entityCodeParam }) : null));
    setESignatureFilter((searchParams.get("eSignature") as "All" | "Yes" | "No") ?? "All");
    setDateFrom(searchParams.get("dateFrom") ?? defaults.startDate);
    setDateTo(searchParams.get("dateTo") ?? defaults.endDate);
    setCurrentPage(Math.max(1, Number(searchParams.get("page")) || 1));
    setItemsPerPage(Number(searchParams.get("limit")) || 10);
    const sortBy = (searchParams.get("sortBy") as typeof sortConfig.key) ?? "timestamp";
    const sortDirection = searchParams.get("sortDirection") === "asc" ? "asc" : "desc";
    // Keep the same object when nothing changed: a new one on every URL update looked like a new sort and sent the list back to page 1.
    setSortConfig((current) => (current.key === sortBy && current.direction === sortDirection ? current : { key: sortBy, direction: sortDirection }));
  }, write: () => {
    if (searchQuery !== debouncedSearchQuery) return null;
    const params = new URLSearchParams();
    if (debouncedSearchQuery.trim()) params.set("search", debouncedSearchQuery.trim());
    if (actionFilter !== "All") params.set("action", actionFilter);
    if (userFilter) params.set("user", userFilter);
    if (moduleFilter) params.set("module", moduleFilter);
    if (entityFilter) {
      params.set("entityId", entityFilter.id);
      if (entityFilter.code) params.set("objectCode", entityFilter.code);
    }
    if (eSignatureFilter !== "All") params.set("eSignature", eSignatureFilter);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    if (currentPage > 1) params.set("page", String(currentPage));
    if (itemsPerPage !== 10) params.set("limit", String(itemsPerPage));
    if (sortConfig.key !== "timestamp") params.set("sortBy", sortConfig.key);
    if (sortConfig.direction !== "desc") params.set("sortDirection", sortConfig.direction);
    return params;
  } });


  const handleClearFilters = () => {
    setSearchQuery("");
    setActionFilter("All");
    setUserFilter("");
    setModuleFilter("");
    setEntityFilter(null);
    setESignatureFilter("All");
    const defaults = getDefaultAuditTrailDateRange();
    setDateFrom(defaults.startDate);
    setDateTo(defaults.endDate);
    setCurrentPage(1);
  };

  const handleSort = (key: typeof sortConfig.key) => {
    setSortConfig((current) => ({
      key,
      direction:
        current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
    setCurrentPage(1);
  };

  useEffect(() => {
    setSelectedRecord(null);
  }, [location.key]);

  useEffect(() => {
    if (embedded) return;
    let alive = true;
    setIsUserOptionsLoading(true);

    auditTrailApi
      .getAuditTrailUsers()
      .then((response) => {
        if (!alive) return;
        setUserOptions([{ label: "All", value: "" }, ...response]);
      })
      .catch(() => {
        if (!alive) return;
        setUserOptions([{ label: "All", value: "" }]);
      })
      .finally(() => {
        if (alive) {
          setIsUserOptionsLoading(false);
        }
      });

    return () => {
      alive = false;
    };
  }, []);

  useViewFilterChange(() => {
    if (currentPage !== 1) {
      pendingPageResetRef.current = true;
      setCurrentPage(1);
    }
  }, [
    debouncedSearchQuery,
    actionFilter,
    userFilter,
    moduleFilter,
    eSignatureFilter,
    dateFrom,
    dateTo,
    itemsPerPage,
    sortConfig.key,
    sortConfig.direction,
  ]);

  useEffect(() => {
    if (pendingPageResetRef.current && currentPage !== 1) {
      return;
    }
    if (pendingPageResetRef.current && currentPage === 1) {
      pendingPageResetRef.current = false;
    }

    let alive = true;
    setIsLoading(true);
    setLoadError(null);

    (async () => {
      try {
        const response = await auditTrailApi.getAuditTrail({
          searchQuery: debouncedSearchQuery,
          action: actionFilter as any,
          user: userFilter,
          module: moduleFilter,
          entityId: entityFilter?.id,
          eSignatureOnly:
            eSignatureFilter === "All" ? undefined : eSignatureFilter === "Yes",
          dateFrom,
          dateTo,
          page: currentPage,
          limit: itemsPerPage,
          sortBy: sortConfig.key,
          sortDirection: sortConfig.direction,
        });

        if (!alive) return;
        setRecords(response.data || []);
        setTotalItems(response.pagination?.total || 0);
        setTotalPages(response.pagination?.totalPages || 1);
      } catch (error) {
        if (!alive) return;
        setRecords([]);
        setTotalItems(0);
        setTotalPages(1);
        setLoadError(
          error instanceof Error
            ? error.message
            : tr("Unable to load audit trail."),
        );
      } finally {
        if (alive) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [
    debouncedSearchQuery,
    actionFilter,
    userFilter,
    moduleFilter,
    entityFilter,
    eSignatureFilter,
    dateFrom,
    dateTo,
    currentPage,
    itemsPerPage,
    sortConfig,
  ]);

  const sorted = (key: typeof sortConfig.key) => ({ direction: sortConfig.key === key ? sortConfig.direction : undefined, onSort: () => handleSort(key) });
  const actionLabelOf = (record: AuditTrailRecord) => (record.metadata?.actionLabel as string | undefined) || record.action || "-";
  const truncated = (width: string, text: string) => <div className={cn("truncate", width)} title={text}>{text}</div>;

  const columns: DataTableColumn<AuditTrailRecord>[] = [
    { id: "no", header: "No.", locked: true, cell: (_record, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    { id: "auditNumber", header: "Audit Number", cellClassName: "font-medium", cell: (record) => (record.metadata?.auditNumber as string | undefined) || "-" },
    { id: "timestamp", header: "Timestamp", sort: sorted("timestamp"), cell: (record) => formatDateTime(record.timestamp) || "-" },
    { id: "user", header: "User", sort: sorted("user"), cell: (record) => record.user?.fullName || record.fullName || "-" },
    {
      id: "employeeId",
      header: "Employee ID",
      cell: (record) => {
        const profileId = record.user?.id;
        const employeeCode = record.user?.employeeCode;
        return profileId && employeeCode ? (
          <button type="button" onClick={() => navigate(ROUTES.SETTINGS.USERS_PROFILE(profileId))} className="font-medium text-emerald-600 transition-colors hover:text-emerald-700">
            {employeeCode}
          </button>
        ) : (
          <span className="text-slate-500">{employeeCode || "-"}</span>
        );
      },
    },
    // Module, Object Type, Object Code and Action as the server words them (AuditObjectCatalog, AuditActionVerb); the detail screen has the full record.
    { id: "module", header: "Module", sort: sorted("module"), cell: (record) => tr((record.metadata?.menuModule as string | undefined) || mapModuleLabel(record.module)) },
    { id: "objectType", header: "Object Type", cell: (record) => tr((record.metadata?.objectTypeLabel as string | undefined) || mapModuleLabel(record.module) || "-") },
    { id: "objectCode", header: "Object Code", sort: sorted("entityId"), cell: (record) => truncated("max-w-[200px]", (record.metadata?.objectCodeLabel as string | null | undefined) || "-") },
    {
      id: "action",
      header: "Action",
      sort: sorted("action"),
      cell: (record) => (
        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium", getAuditActionBadgeClass(actionLabelOf(record)))}>
          {tr(actionLabelOf(record))}
        </span>
      ),
    },
    { id: "statusChange", header: "Status Change", cell: (record) => buildStatusChange(record) },
    {
      id: "eSignature",
      header: "E-Signature",
      cell: (record) => (
        <Badge color={flagColor(hasESignature(record))} size="sm">
          {tr(hasESignature(record) ? "Yes" : "No")}
        </Badge>
      ),
    },
    { id: "progressDuration", header: "Progress Duration", cell: (record) => formatProgressDuration(record.progressDurationSeconds) },
    { id: "ipAddress", header: "IP Address", cell: (record) => truncated("max-w-[220px]", record.ipAddress || "-") },
    { id: "device", header: "Device / Browser", cell: (record) => truncated("max-w-[260px]", record.device || "-") },
  ];
  const rowAction: DataTableAction<AuditTrailRecord> = {
    header: "Action",
    cell: (record) => (
      <button
        ref={getRef(record.id)}
        onClick={(e) => handleDropdownToggle(record.id, e)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-slate-100 sm:h-8 sm:w-8"
        aria-label={tr("More actions")}
      >
        <MoreVertical className="h-3.5 w-3.5 text-slate-600 sm:h-4 sm:w-4" />
      </button>
    ),
  };
  const { layout, control: customColumnControl } = useCustomColumnLayout("audittrail.records.list", columns, rowAction);

  // The Action filter lists the small vocabulary of verbs of the Action column, not the hundreds of action codes.
  const actionOptions = ACTION_OPTIONS;

  const isInitialLoading = isLoading && records.length === 0;

  if (selectedRecord) {
    return (
      <AuditTrailDetailView
        record={selectedRecord}
        onBack={() => setSelectedRecord(null)}
      />
    );
  }

  return (
    <div className="flex h-full flex-col gap-4 md:gap-6">
      {(isNavigating || (isInitialLoading && !embedded)) && (
        <FullPageLoading text="Loading..." />
      )}

      {embedded ? (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setIsBulkExportESignOpen(true)}>
            <Download className="mr-2 h-4 w-4" />
            {tr("Export")}
          </Button>
        </div>
      ) : (
        <PageHeader
          title={tr("All Records")}
          breadcrumbItems={auditTrail(navigate)}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsBulkExportESignOpen(true)}
            >
              <Download className="mr-2 h-4 w-4" />
              {tr("Export")}
            </Button>
          }
        />
      )}

      {loadError && !isLoading && (
        <WarningBanner variant="error">
          {loadError}
        </WarningBanner>
      )}

      <div className="flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-1 flex-col p-4 md:p-5">
          <div className="flex w-full flex-col gap-1.5 pb-4 md:hidden">
            <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">
              {tr("Search")}
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={tr("Search audit trail...")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="block w-full pl-10 pr-10 h-10 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-all placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                    aria-label={tr("Clear search")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                onClick={() => setIsFilterDrawerOpen(true)}
                className="whitespace-nowrap gap-2 h-10"
              >
                <IconFilter2 className="h-4 w-4" />
                {tr("Filters")}
              </Button>
            </div>
          </div>

<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{customColumnControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={searchQuery}
      onChange={(e) => setSearchQuery(e.target.value)}
      placeholder={tr("Search audit trail...")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "moduleFilter",
      label: tr("Module"),
      value: moduleFilter,
      options: MODULE_OPTIONS,
      onChange: (value: string) => setModuleFilter(String(value)),
    },
    {
      id: "actionFilter",
      label: tr("Action Type"),
      value: String(actionFilter),
      options: actionOptions,
      onChange: (value: string) => setActionFilter(String(value)),
    },
    ...(embedded ? [] : [{
      id: "userFilter",
      label: "User",
      value: String(userFilter),
      options: userOptions,
      onChange: (value: string | number) => setUserFilter(String(value)),
      loading: isUserOptionsLoading,
    }]),
    {
      id: "eSignatureFilter",
      label: tr("E-Signature"),
      value: String(eSignatureFilter),
      options: [
        { label: "All", value: "All" },
        { label: "Yes", value: "Yes" },
        { label: "No", value: "No" },
      ],
      onChange: (value: string) => setESignatureFilter(value as "All" | "Yes" | "No"),
    },
  ]}
  dates={[
    {
      id: "dateFrom",
      label: tr("Date Range"),
      from: dateFrom,
      to: dateTo,
      onFromChange: (value) => {
        setDateFrom(value);
        setCurrentPage(1);
      },
      onToChange: (value) => {
        setDateTo(value);
        setCurrentPage(1);
      },
      includeTime: true,
    },
  ]}
>
<div className="hidden md:grid grid-cols-1 items-end gap-4 pb-4 md:grid-cols-3 md:pb-5">
            <div className="w-full">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm capitalize">
                {tr("Search")}
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                  <Search className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={tr("Search audit trail...")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="block h-9 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-10 text-sm transition-colors placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 transition-colors hover:text-slate-600"
                    aria-label={tr("Clear search")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="w-full">
              <Select
                label={tr("Module")}
                value={moduleFilter}
                onChange={(value) => setModuleFilter(String(value))}
                options={MODULE_OPTIONS}
                placeholder={tr("All")}
              />
            </div>

            <div className="w-full">
              <Select
                label={tr("Action Type")}
                value={actionFilter}
                onChange={(value) => setActionFilter(String(value))}
                options={actionOptions}
                placeholder={tr("All")}
              />
            </div>

            {!embedded && (
              <div className="w-full">
                <Select
                  label={tr("User")}
                  value={userFilter}
                  onChange={(value) => setUserFilter(String(value))}
                  options={userOptions}
                  placeholder={tr("All")}
                  isLoading={isUserOptionsLoading}
                  loadingText="Loading users..."
                />
              </div>
            )}

            <div className="w-full">
              <Select
                label={tr("E-Signature")}
                value={eSignatureFilter}
                onChange={(value) =>
                  setESignatureFilter(value as "All" | "Yes" | "No")
                }
                options={[
                  { label: "All", value: "All" },
                  { label: "Yes", value: "Yes" },
                  { label: "No", value: "No" },
                ]}
                placeholder={tr("All")}
              />
            </div>

            <div className="w-full">
              <DateRangePicker
                label={tr("Date Range")}
                startDate={dateFrom}
                endDate={dateTo}
                onStartDateChange={(value) => {
                  setDateFrom(value);
                  setCurrentPage(1);
                }}
                onEndDateChange={(value) => {
                  setDateTo(value);
                  setCurrentPage(1);
                }}
                placeholder={tr("Select date range")}
                includeTime
              />
            </div>

            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={handleClearFilters}  disabled={!hasFilterValue(searchQuery, moduleFilter, actionFilter, chosenUser, entityFilter, eSignatureFilter, dateFrom === defaultDateRange.startDate ? "" : dateFrom, dateTo === defaultDateRange.endDate ? "" : dateTo)} />
              {customColumnControl}
            </div>
          </div>
</ConfiguredDesktopFilters>

          {entityFilter && (
            <WarningBanner variant="success" className="flex flex-wrap items-center gap-2">
              <span>{tr("History of this object only")}{entityFilter.code ? <>: <span className="font-semibold">{entityFilter.code}</span></> : null}</span>
              <button type="button" onClick={() => { setEntityFilter(null); setCurrentPage(1); }} className="ml-auto font-semibold text-emerald-700 hover:underline">
                {tr("Show all records")}
              </button>
            </WarningBanner>
          )}

          <DataTable
            rows={records}
            getRowKey={(record) => record.id}
            isLoading={isLoading}
            columns={columns}
            columnLayout={layout}
            action={rowAction}
            emptyState={
              <TableEmptyState
                title={tr("No Audit Records Found")}
                description={tr("We couldn't find any audit records matching your filters. Try adjusting your search criteria.")}
              />
            }
            pagination={
              totalItems > 0 ? (
                <div className="border-t border-slate-200">
                  <TablePagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={setCurrentPage}
                    totalItems={totalItems}
                    itemsPerPage={itemsPerPage}
                    onItemsPerPageChange={setItemsPerPage}
                    showItemCount
                  />
                </div>
              ) : undefined
            }
          />
        </div>
      </div>

      {openDropdownId &&
        records.find((record) => record.id === openDropdownId) && (
          <DropdownMenu
            record={records.find((record) => record.id === openDropdownId)!}
            isOpen={true}
            onClose={() => closeDropdown()}
            onViewDetails={() => {
              const record = records.find((item) => item.id === openDropdownId);
              if (record) {
                closeDropdown();
                setIsNavigating(true);
                setTimeout(() => {
                  setSelectedRecord(record);
                  setIsNavigating(false);
                }, 300);
              }
            }}
            onExport={() => {
              const record = records.find((item) => item.id === openDropdownId);
              if (record) {
                setExportingRecord(record);
                setIsExportModalOpen(true);
                closeDropdown();
              }
            }}
            position={dropdownPosition}
          />
        )}

      {exportingRecord && (
        <AuditExportModal
          isOpen={isExportModalOpen}
          onClose={() => {
            setIsExportModalOpen(false);
            setExportingRecord(null);
          }}
          record={exportingRecord}
        />
      )}

      <ESignatureModal
        isOpen={isBulkExportESignOpen}
        onClose={() => setIsBulkExportESignOpen(false)}
        onConfirm={async (data: { reason: string; signatureToken?: string }) => {
          await downloadTableExport('audit-trail', {
            search: debouncedSearchQuery,
            action: actionFilter as any,
            user: userFilter,
            module: moduleFilter,
            eSignatureOnly:
              eSignatureFilter === "All"
                ? undefined
                : eSignatureFilter === "Yes",
            dateFrom,
            dateTo,
            sortBy: sortConfig.key,
            sortDirection: sortConfig.direction,
            reason: data.reason,
            signatureToken: data.signatureToken,
          });

          setIsBulkExportESignOpen(false);
        }}
        actionTitle="Export Audit Trail Records"
        meaningDisplayName="Audit Record Exported"
        meaningCode="AUDIT_RECORD_EXPORTED"
      />

      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={handleClearFilters}
        fields={[
          { id: "moduleFilter", label: tr("Module"), value: moduleFilter, options: MODULE_OPTIONS, onChange: (value: string) => setModuleFilter(value) },
          { id: "actionFilter", label: tr("Action Type"), value: actionFilter, options: actionOptions, onChange: (value: string) => setActionFilter(value) },
          { id: "eSignatureFilter", label: tr("E-Signature"), value: eSignatureFilter, options: [
              { label: "All", value: "All" },
              { label: "Yes", value: "Yes" },
              { label: "No", value: "No" },
            ], onChange: (value: string) => setESignatureFilter(value as "All" | "Yes" | "No") },
          { id: "dateFrom", type: "dateRange", label: tr("Date Range"), from: dateFrom, to: dateTo, onChange: (from, to) => { setDateFrom(from); setDateTo(to); }, placeholder: tr("Select date range") },
          { id: "chosenUser", label: tr("User"), value: userFilter, options: userOptions, loading: isUserOptionsLoading ? tr("Loading users...") : undefined, onChange: (value: string) => setUserFilter(value), visible: !embedded },
        ]}
        onApplied={() => setCurrentPage(1)}
      />
    </div>
  );
};
