import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { downloadTableExport } from '@/services/api/tableExport';
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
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
import {
  FullPageLoading,
  SectionLoading,
} from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { formatDateTime } from "@/utils/format";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { IconFilter2, IconInfoCircle } from "@tabler/icons-react";
import {
  PortalDropdownPosition,
  useDebounce,
  usePortalDropdown,
  useTableDragScroll,
} from "@/hooks";
import { auditTrailApi } from "@/services/api/auditTrail";
import { USER_MANAGEMENT_ROUTES } from "@/features/security-authorization/user-management/constants";
import { AuditTrailDetailView } from "./AuditTrailDetailView";
import { AuditExportModal } from "./components/AuditExportModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import {
  getAuditActionBadgeClass,
  formatAuditModuleLabel,
} from "./utils/actionBadge";
import { getDefaultAuditTrailDateRange } from "./utils/dateRange";
import { AUDIT_ACTION_VERBS } from "./utils/auditActionVerbs";
import { formatWorkflowStatusLabel } from "./utils/statusLabel";
import {
  FilterAccordionItem,
  FilterDrawer,
} from "@/components/ui/filter/FilterDrawer";
import { FilterOptionButton } from "@/components/ui/filter/FilterOptionButton";
import type { AuditTrailRecord } from "./types";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/TablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/constants/search";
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

const hasESignature = (record: AuditTrailRecord) =>
  record.electronicSignatureApplied === true ||
  record.metadata?.electronicSignatureApplied === true ||
  Boolean(
    record.signatureId ||
    record.metadata?.signatureId ||
    record.metadata?.signature_id,
  );

/** The record types of the Reports module, as people read them (the stored value is a machine code). */
const REPORT_MODULE_LABEL: Record<string, string> = {
  REPORT_DEFINITION: "Report Template",
  REPORT_NAME_FORMAT: "Report Name Format",
  REPORT_PROPERTIES: "Report Properties",
  REPORT_APPEARANCE: "Report Appearance",
  REPORT_TEMPLATE_NUMBER_RULE: "Report Properties",
  REPORT_RUN: "Report Run",
  REPORT_ARTIFACT: "Report File",
  REPORT_SCHEDULE: "Report Schedule",
  REPORT_TEMPLATE: "Report Template",
};

const mapModuleLabel = (module: string) => {
  switch (module) {
    case "Document":
      return "Document Control";
    case "Revision":
      return "Document Revision";
    case "Controlled Copy":
      return "Controlled Copy";
    default:
      return REPORT_MODULE_LABEL[module] ?? formatAuditModuleLabel(module);
  }
};

// A real transition: both sides present and actually different. Anything else -- a View,
// a Login, a metadata-only edit, "Obsoleted -> Obsoleted" -- is not a status change and
// must render "-" so an inspector isn't misled. (Backend also stopped emitting these, but
// older rows persist synthetic ones.)
const isRealTransition = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return f !== "" && t !== "" && f.toLowerCase() !== t.toLowerCase();
};

// A blank "from" with a real "to" is a creation (e.g. Controlled Copy REQUEST) -- the record
// simply didn't exist before, which is itself meaningful ("None -> Ready for Distribution"),
// not the same as no status concept applying at all (Login/View, where "to" is blank too).
const isCreation = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return f === "" && t !== "";
};

// Symmetric to isCreation: a real "from" with a blank "to" is a deletion (e.g. Access Profile
// DELETE) -- also meaningful ("Active -> None"), not something to collapse to "-".
const isDeletion = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return f !== "" && t === "";
};

const buildStatusChange = (record: AuditTrailRecord) => {
  const statusChange = record.changes?.find(
    (c) =>
      c.field?.toLowerCase() === "status" || c.field?.toLowerCase() === "state",
  );
  if (statusChange) {
    if (isRealTransition(statusChange.oldValue, statusChange.newValue)) {
      return `${formatWorkflowStatusLabel(statusChange.oldValue)} → ${formatWorkflowStatusLabel(statusChange.newValue)}`;
    }
    if (isCreation(statusChange.oldValue, statusChange.newValue)) {
      return `None → ${formatWorkflowStatusLabel(statusChange.newValue)}`;
    }
    if (isDeletion(statusChange.oldValue, statusChange.newValue)) {
      return `${formatWorkflowStatusLabel(statusChange.oldValue)} → None`;
    }
  }
  const oldStatus =
    record.metadata?.oldStatus ||
    record.metadata?.old_status ||
    record.metadata?.fromStatus;
  const newStatus =
    record.metadata?.newStatus ||
    record.metadata?.new_status ||
    record.metadata?.toStatus;
  if (isRealTransition(oldStatus as string, newStatus as string)) {
    return `${formatWorkflowStatusLabel(oldStatus)} → ${formatWorkflowStatusLabel(newStatus)}`;
  }
  if (isCreation(oldStatus as string, newStatus as string)) {
    return `None → ${formatWorkflowStatusLabel(newStatus as string)}`;
  }
  if (isDeletion(oldStatus as string, newStatus as string)) {
    return `${formatWorkflowStatusLabel(oldStatus as string)} → None`;
  }
  return "-";
};

const formatProgressDuration = (seconds?: number | null) => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "-";
  }
  if (seconds < 60) {
    return `${seconds.toFixed(seconds < 10 ? 2 : 1)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}m ${remainingSeconds.toString().padStart(2, "0")}s`;
};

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
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["action", "user", "signature", "date"]),
  );

  useLayoutEffect(() => {
    if (embedded) return;
    const defaults = getDefaultAuditTrailDateRange();
    setSearchQuery(searchParams.get("search") ?? "");
    setActionFilter(searchParams.get("action") ?? "All");
    setUserFilter(searchParams.get("user") ?? "");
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
  }, [searchParams]);

  useEffect(() => {
    if (embedded || searchQuery !== debouncedSearchQuery) return;
    const params = new URLSearchParams();
    if (debouncedSearchQuery.trim()) params.set("search", debouncedSearchQuery.trim());
    if (actionFilter !== "All") params.set("action", actionFilter);
    if (userFilter) params.set("user", userFilter);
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
    if (params.toString() !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [searchQuery, debouncedSearchQuery, actionFilter, userFilter, entityFilter, eSignatureFilter, dateFrom, dateTo, currentPage, itemsPerPage, sortConfig, searchParams, setSearchParams]);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };

  const handleClearFilters = () => {
    setSearchQuery("");
    setActionFilter("All");
    setUserFilter("");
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
    entityFilter,
    eSignatureFilter,
    dateFrom,
    dateTo,
    currentPage,
    itemsPerPage,
    sortConfig,
  ]);

  // The Action filter lists the small vocabulary of verbs of the Action column, not the hundreds of action codes.
  const actionOptions = ACTION_OPTIONS;

  const isTableLoading = isLoading && records.length > 0;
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
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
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
      id: "actionFilter",
      label: tr("Action Type"),
      value: String(actionFilter),
      options: actionOptions,
      onChange: (value) => setActionFilter(String(value)),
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
      onChange: (value) => setESignatureFilter(value as "All" | "Yes" | "No"),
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

            <div className="flex items-end">
              <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={handleClearFilters}  disabled={!hasFilterValue(searchQuery, actionFilter, chosenUser, entityFilter, eSignatureFilter, dateFrom === defaultDateRange.startDate ? "" : dateFrom, dateTo === defaultDateRange.endDate ? "" : dateTo)} />
            </div>
          </div>
</ConfiguredDesktopFilters>

          {entityFilter && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 sm:text-sm">
              <span>{tr("History of this object only")}{entityFilter.code ? <>: <span className="font-semibold">{entityFilter.code}</span></> : null}</span>
              <button type="button" onClick={() => { setEntityFilter(null); setCurrentPage(1); }} className="ml-auto font-semibold text-emerald-700 hover:underline">
                {tr("Show all records")}
              </button>
            </div>
          )}

          <div className="relative flex flex-1 flex-col">
            {isTableLoading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-white/40 backdrop-blur-[4px] transition-all duration-300">
                <SectionLoading text="Searching..." minHeight="150px" />
              </div>
            )}

            <div className="relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-300">
              <div
                ref={scrollerRef}
                className={cn(
                  "overflow-x-auto",
                  isDragging ? "cursor-grabbing select-none" : "cursor-grab",
                )}
                {...dragEvents}
              >
                {!isLoading && records.length === 0 ? (
                  <div className="py-12 text-center">
                    <TableEmptyState
                      title={tr("No Audit Records Found")}
                      description={tr("We couldn't find any audit records matching your filters. Try adjusting your search criteria.")}
                    />
                  </div>
                ) : (
                  <TableMarkup.Root className="w-full min-w-[1760px]">
                    <TableMarkup.Head className="sticky top-0 z-30">
                      <TableMarkup.Row>
                        <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell40}>
                          {tr("No.")}
                        </TableMarkup.HeaderCell>
                        {[
                          { label: "Timestamp", key: "timestamp" },
                          { label: "User", key: "user" },
                          { label: tr("Employee ID") },
                          { label: "Module", key: "module" },
                          { label: tr("Object Type") },
                          { label: tr("Object Code"), key: "entityId" },
                          { label: "Action", key: "action" },
                          { label: tr("Status Change") },
                          { label: tr("E-Signature") },
                          { label: tr("Progress Duration") },
                          { label: tr("IP Address") },
                          { label: tr("Device / Browser") },
                        ].map(({ label, key }) => (
                          <TableMarkup.HeaderCell
                            key={label}
                            onClick={
                              key
                                ? () => handleSort(key as typeof sortConfig.key)
                                : undefined
                            }
                            className={cn(
                              "sticky top-0 z-20 whitespace-nowrap border-b-2 border-slate-200 bg-slate-50 px-4 py-3 text-left text-2xs font-bold uppercase tracking-wider text-slate-500 md:text-xs",
                              key &&
                                "cursor-pointer transition-colors hover:bg-slate-100 hover:text-slate-700 group",
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="truncate">{label}</span>
                              {key && (
                                <div className="flex flex-shrink-0 flex-col text-slate-500 transition-colors group-hover:text-slate-700">
                                  <ChevronUp
                                    className={cn(
                                      "-mb-1 h-3 w-3",
                                      sortConfig.key === key &&
                                        sortConfig.direction === "asc" &&
                                        "text-emerald-600",
                                    )}
                                  />
                                  <ChevronDown
                                    className={cn(
                                      "h-3 w-3",
                                      sortConfig.key === key &&
                                        sortConfig.direction === "desc" &&
                                        "text-emerald-600",
                                    )}
                                  />
                                </div>
                              )}
                            </div>
                          </TableMarkup.HeaderCell>
                        ))}
                        <TableMarkup.HeaderCell className="sticky right-0 top-0 z-30 whitespace-nowrap border-b-2 border-slate-200 bg-slate-50 px-4 py-3 text-center text-2xs md:text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.05)] before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-slate-200">
                          {tr("Action")}
                        </TableMarkup.HeaderCell>
                      </TableMarkup.Row>
                    </TableMarkup.Head>

                    <TableMarkup.Body className="divide-y divide-slate-200 bg-white">
                      {records.map((record, index) => {
                        const user = record.user;
                        const fullName =
                          user?.fullName || record.fullName || "-";
                        const employeeId = user?.employeeCode || "-";
                        const profileId = user?.id || "";
                        const action =
                          (record.metadata?.actionLabel as string | undefined) ||
                          record.action ||
                          "-";
                        const signature = hasESignature(record) ? "Yes" : "No";
                        const device = record.device || "-";

                        const moduleLabel =
                          (record.metadata?.menuModule as string | undefined) ||
                          mapModuleLabel(record.module);
                        // Object Type, Object Code and Action as the server words them (AuditObjectCatalog, AuditActionVerb); the detail screen has the full record.
                        const objectType =
                          (record.metadata?.objectTypeLabel as string | undefined) ||
                          mapModuleLabel(record.module) ||
                          "-";
                        const objectCode =
                          (record.metadata?.objectCodeLabel as string | null | undefined) || "-";
                        const statusChange = buildStatusChange(record);

                        return (
                          <TableMarkup.Row
                            key={record.id}
                            className="group transition-colors hover:bg-slate-50/80"
                          >
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-center text-xs font-medium text-slate-700 sm:text-sm">
                              {(currentPage - 1) * itemsPerPage + index + 1}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {formatDateTime(record.timestamp) || "-"}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {fullName}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs sm:text-sm">
                              {profileId && user?.employeeCode ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      USER_MANAGEMENT_ROUTES.PROFILE(profileId),
                                    )
                                  }
                                  className="font-medium text-emerald-600 transition-colors hover:text-emerald-700"
                                >
                                  {employeeId}
                                </button>
                              ) : (
                                <span className="text-slate-500">
                                  {employeeId}
                                </span>
                              )}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {moduleLabel}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {objectType}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              <div
                                className="max-w-[200px] truncate"
                                title={objectCode}
                              >
                                {objectCode}
                              </div>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium",
                                  getAuditActionBadgeClass(action),
                                )}
                              >
                                {action}
                              </span>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {statusChange}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              <div className="flex flex-col gap-1 items-start">
                                <Badge
                                  color={flagColor(signature === "Yes")}
                                  size="sm"
                                >
                                  {signature}
                                </Badge>
                                {/* {record.signatureId && (
                                  <span
                                    className="text-xs font-medium text-slate-600 whitespace-nowrap"
                                    title={`Full UUID: ${record.signatureId}`}
                                  >
                                    {formatSignatureId(record.signatureId)}
                                  </span>
                                )} */}
                              </div>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              {formatProgressDuration(
                                record.progressDurationSeconds,
                              )}
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              <div
                                className="max-w-[220px] truncate"
                                title={record.ipAddress || "-"}
                              >
                                {record.ipAddress || "-"}
                              </div>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs text-slate-700 sm:text-sm">
                              <div
                                className="max-w-[260px] truncate"
                                title={device}
                              >
                                {device}
                              </div>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell
                              onClick={(e) => e.stopPropagation()}
                              className="sticky right-0 z-30 whitespace-nowrap bg-white px-4 py-3 text-center text-xs shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.05)] before:absolute before:bottom-0 before:left-0 before:top-0 before:w-[1px] before:bg-slate-200 group-hover:bg-slate-50 sm:text-sm"
                            >
                              <button
                                ref={getRef(record.id)}
                                onClick={(e) =>
                                  handleDropdownToggle(record.id, e)
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-slate-100 sm:h-8 sm:w-8"
                                aria-label={tr("More actions")}
                              >
                                <MoreVertical className="h-3.5 w-3.5 text-slate-600 sm:h-4 sm:w-4" />
                              </button>
                            </TableMarkup.Cell>
                          </TableMarkup.Row>
                        );
                      })}
                    </TableMarkup.Body>
                  </TableMarkup.Root>
                )}
              </div>

              {totalItems > 0 && (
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
              )}
            </div>
          </div>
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
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem
          label={tr("Action Type")}
          isExpanded={expandedSections.has("action")}
          onToggle={() => toggleSection("action")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4 max-h-60 overflow-y-auto pr-1">
            {actionOptions.map((opt) => (
              <FilterOptionButton
                key={opt.value}
                label={opt.label}
                isSelected={actionFilter === opt.value}
                onClick={() => {
                  setActionFilter(opt.value);
                  setCurrentPage(1);
                }}
              />
            ))}
          </div>
        </FilterAccordionItem>

        {!embedded && <FilterAccordionItem
          label={tr("User")}
          isExpanded={expandedSections.has("user")}
          onToggle={() => toggleSection("user")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4 max-h-60 overflow-y-auto pr-1">
            {isUserOptionsLoading ? (
              <div className="text-xs text-slate-500 py-2">
                {tr("Loading users...")}
              </div>
            ) : (
              userOptions.map((opt) => (
                <FilterOptionButton
                  key={opt.value}
                  label={opt.label}
                  isSelected={userFilter === opt.value}
                  onClick={() => {
                    setUserFilter(opt.value);
                    setCurrentPage(1);
                  }}
                />
              ))
            )}
          </div>
        </FilterAccordionItem>}

        <FilterAccordionItem
          label={tr("E-Signature")}
          isExpanded={expandedSections.has("signature")}
          onToggle={() => toggleSection("signature")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[
              { label: "All", value: "All" },
              { label: "Yes", value: "Yes" },
              { label: "No", value: "No" },
            ].map((opt) => (
              <FilterOptionButton
                key={opt.value}
                label={opt.label}
                isSelected={eSignatureFilter === opt.value}
                onClick={() => {
                  setESignatureFilter(opt.value as "All" | "Yes" | "No");
                  setCurrentPage(1);
                }}
              />
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Date Range")}
          isExpanded={expandedSections.has("date")}
          onToggle={() => toggleSection("date")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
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
        </FilterAccordionItem>
      </FilterDrawer>
    </div>
  );
};
