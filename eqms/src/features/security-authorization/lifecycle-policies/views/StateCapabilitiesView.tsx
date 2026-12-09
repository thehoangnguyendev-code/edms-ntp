import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Search, MoreVertical, Shield, X, Check, ChevronUp, ChevronDown } from "lucide-react";
import { IconFilter2, IconPencilMinus, IconTrash } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast/Toast";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useDebounce } from "@/hooks/useDebounce";
import { cn } from "@/components/ui/utils";
import { formatDateTime } from "@/utils/format";
import { lifecycleStatePolicyApi, type LifecycleStatePolicy, type LifecycleStatePolicyOptions } from "@/features/security-authorization/api/lifecycleStatePolicy";
import { workflowAuthorization as workflowAuthorizationBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { ROUTES } from "@/config/routes";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { readableCode, statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const BASE_PATH = `${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/state-policies`;

const TYPE_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "System", value: "SYSTEM" },
  { label: "Custom", value: "CUSTOM" },
];
const ACTIVE_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
];

export const StateCapabilitiesView: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canView = hasPermissionAlias("security.workflow_authorization.view");
  const canManage = hasPermissionAlias("security.workflow_authorization.manage");
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { requestSignature, signatureModal } = useSecurityESign();

  const [policies, setPolicies] = useState<LifecycleStatePolicy[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<LifecycleStatePolicy | null>(null);

  // Server-side query state.
  const [search, setSearch] = useViewState("StateCapabilitiesView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [capabilityFilter, setCapabilityFilter] = useViewState("StateCapabilitiesView.capabilityFilter", "ALL");
  const [scopeFilter, setScopeFilter] = useViewState("StateCapabilitiesView.scopeFilter", "ALL");
  const [typeFilter, setTypeFilter] = useViewState("StateCapabilitiesView.typeFilter", "ALL");
  const [activeFilter, setActiveFilter] = useViewState("StateCapabilitiesView.activeFilter", "ALL");
  const [createdFrom, setCreatedFrom] = useViewState("StateCapabilitiesView.createdFrom", "");
  const [createdTo, setCreatedTo] = useViewState("StateCapabilitiesView.createdTo", "");
  const [updatedFrom, setUpdatedFrom] = useViewState("StateCapabilitiesView.updatedFrom", "");
  const [updatedTo, setUpdatedTo] = useViewState("StateCapabilitiesView.updatedTo", "");
  const [sortKey, setSortKey] = useViewState("StateCapabilitiesView.sortKey", "capability");
  const [sortDir, setSortDir] = useViewState<"asc" | "desc">("StateCapabilitiesView.sortDir", "asc");
  const [currentPage, setCurrentPage] = useViewState("StateCapabilitiesView.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("StateCapabilitiesView.itemsPerPage", 10);

  const [options, setOptions] = useState<LifecycleStatePolicyOptions | null>(null);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["capability"]));

  const load = useCallback(async () => {
    if (!canView) {
      setPolicies([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await lifecycleStatePolicyApi.listPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        capability: capabilityFilter !== "ALL" ? capabilityFilter : undefined,
        actorScope: scopeFilter !== "ALL" ? scopeFilter : undefined,
        type: typeFilter !== "ALL" ? typeFilter : undefined,
        active: activeFilter !== "ALL" ? activeFilter : undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        updatedFrom: updatedFrom || undefined,
        updatedTo: updatedTo || undefined,
        sortBy: sortKey,
        sortDir,
      });
      setPolicies(res.data ?? []);
      setTotalItems(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.totalPages ?? 1);
    } catch {
      showToast({ type: "error", message: tr("Failed to load state policies") });
    } finally {
      setLoading(false);
    }
  }, [canView, currentPage, itemsPerPage, debouncedSearch, capabilityFilter, scopeFilter, typeFilter, activeFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, showToast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!canView) return;
    lifecycleStatePolicyApi.getOptions().then(setOptions).catch(() => setOptions(null));
  }, [canView]);

  const capabilityOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...(options?.capabilities ?? []).map((c) => ({ label: readableCode(c), value: c })),
  ];
  const scopeOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...(options?.actorScopes ?? []).map((s) => ({ label: readableCode(s), value: s })),
  ];

  const hasFilters = !!search || capabilityFilter !== "ALL" || scopeFilter !== "ALL" || typeFilter !== "ALL" || activeFilter !== "ALL" || !!createdFrom || !!createdTo || !!updatedFrom || !!updatedTo;
  const clearFilters = () => {
    setSearch("");
    setCapabilityFilter("ALL");
    setScopeFilter("ALL");
    setTypeFilter("ALL");
    setActiveFilter("ALL");
    setCreatedFrom(""); setCreatedTo(""); setUpdatedFrom(""); setUpdatedTo("");
    setCurrentPage(1);
  };

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setCurrentPage(1);
  };

  const toggleSection = (id: string) => setExpandedSections((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const sig = await requestSignature("Delete Lifecycle State Policy", "Workflow Authorization Change");
    if (!sig) return;
    try {
      await lifecycleStatePolicyApi.remove(deleteTarget.id, sig);
      showToast({ type: "success", message: "State policy deleted" });
      setDeleteTarget(null);
      void load();
    } catch (e: any) {
      showToast({ type: "error", message: e?.response?.data?.message ?? "Delete failed" });
    }
  };

  const filterOptionClass = (isActive: boolean) =>
    cn(
      "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
      isActive
        ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm shadow-emerald-100/50"
        : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
    );

  const sortableTh = (key: string, label: string) => (
    <TableMarkup.HeaderCell
      key={key}
      onClick={() => handleSort(key)}
      className={TABLE_STYLES.headerCell38}
    >
      <div className="flex items-center gap-2">
        <span>{label}</span>
        <div className="flex flex-col text-slate-400 flex-shrink-0 group-hover:text-slate-500">
          <ChevronUp className={cn("h-3 w-3 -mb-1", sortKey === key && sortDir === "asc" ? "text-emerald-600" : "")} />
          <ChevronDown className={cn("h-3 w-3", sortKey === key && sortDir === "desc" ? "text-emerald-600" : "")} />
        </div>
      </div>
    </TableMarkup.HeaderCell>
  );

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <Shield className="h-12 w-12 text-slate-300" />
        <p className="text-lg font-semibold">{tr("Access Denied")}</p>
        <p className="text-sm">{tr("You do not have permission to view Workflow Authorization policies.")}</p>
      </div>
    );
  }

  const pageActions = canManage ? (
    <Button size="sm" className="whitespace-nowrap gap-2" onClick={() => navigate(`${BASE_PATH}/new`)}>
      <Plus className="h-4 w-4" />
      {tr("New State Policy")}
    </Button>
  ) : undefined;

  type StateRow = (typeof policies)[number];
  const stateColumns: DataTableColumn<StateRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: "w-10", cell: (_p, idx) => (currentPage - 1) * itemsPerPage + idx + 1 },
    {
      id: "capability",
      header: tr("Capability"),
      label: tr("Capability"),
      sort: { direction: sortKey === "capability" ? sortDir : undefined, onSort: () => handleSort("capability") },
      cell: (p) => (
        <>
          <span className="font-medium text-slate-800">{tr(readableCode(p.capabilityCode))}</span>
          {!p.active && <Badge color={statusColor("INACTIVE")} size="xs" className="ml-2">{tr("Inactive")}</Badge>}
        </>
      ),
    },
    {
      id: "status",
      header: "Status",
      label: "Status",
      sort: { direction: sortKey === "status" ? sortDir : undefined, onSort: () => handleSort("status") },
      cell: (p) => (p.statusCode ? statusText(p.statusLabel, p.statusCode) : <span className="text-slate-400 italic">{tr("Any status")}</span>),
    },
    {
      id: "documentType",
      header: tr("Document Type"),
      label: tr("Document Type"),
      cell: (p) => p.documentTypeName ?? <span className="text-slate-400 italic">{tr("All types")}</span>,
    },
    {
      id: "actorScope",
      header: tr("Actor Scope"),
      label: tr("Actor Scope"),
      sort: { direction: sortKey === "actorScope" ? sortDir : undefined, onSort: () => handleSort("actorScope") },
      cell: (p) => <Badge color={p.actorScope === "ANY" ? "blue" : "emerald"} size="sm">{tr(readableCode(p.actorScope))}</Badge>,
    },
    {
      id: "requiredPermission",
      header: tr("Required Permission"),
      label: tr("Required Permission"),
      cell: (p) =>
        p.requiredPermissionCode ? <span className="text-slate-600">{p.requiredPermissionCode}</span> : <span className="text-slate-400 italic">{tr("None")}</span>,
    },
    { id: "priority", header: "Priority", label: "Priority", sort: { direction: sortKey === "priority" ? sortDir : undefined, onSort: () => handleSort("priority") }, cell: (p) => p.priority },
    {
      id: "type",
      header: "Type",
      label: "Type",
      sort: { direction: sortKey === "type" ? sortDir : undefined, onSort: () => handleSort("type") },
      cell: (p) => <Badge color={p.system ? "blue" : "slate"} size="sm">{p.system ? "System" : "Custom"}</Badge>,
    },
    { id: "createdAt", header: tr("Created Date"), label: tr("Created Date"), sort: { direction: sortKey === "createdAt" ? sortDir : undefined, onSort: () => handleSort("createdAt") }, cell: (p) => formatDateTime(p.createdAt) },
    { id: "updatedAt", header: tr("Last Updated"), label: tr("Last Updated"), sort: { direction: sortKey === "updatedAt" ? sortDir : undefined, onSort: () => handleSort("updatedAt") }, cell: (p) => formatDateTime(p.updatedAt) },
  ];
  const stateAction: DataTableAction<StateRow> = {
    header: "Action",
    cell: (p) => (
      <>
        <button
          ref={getRef(p.id)}
          onClick={(e) => toggle(p.id, e)}
          className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors"
          aria-label={tr("More actions")}
        >
          <MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
        </button>
        <PortalDropdownMenu isOpen={openId === p.id} onClose={close} position={position}>
          <div className="py-1">
            {canManage && (
              <>
                <DropdownMenuItem
                  icon={<IconPencilMinus className="h-4 w-4" />}
                  onClick={() => { navigate(`${BASE_PATH}/${p.id}/edit`); close(); }}
                >
                  {tr("Edit Capability")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<IconTrash className="h-4 w-4" />}
                  onClick={() => { setDeleteTarget(p); close(); }}
                  disabled={p.system}
                >
                  {tr("Delete Capability")}
                </DropdownMenuItem>
              </>
            )}
          </div>
        </PortalDropdownMenu>
      </>
    ),
  };
  const { layout: stateLayout, control: stateControl } = useCustomColumnLayout("workflow-authorization.state-capabilities", stateColumns, stateAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      {!embedded && (
        <PageHeader
          title={tr("State Capabilities")}
          breadcrumbItems={workflowAuthorizationBreadcrumb(navigate, "State Capabilities")}
          actions={pageActions}
        />
      )}

      <WarningBanner variant="info">
        {tr("State policies control who can")} <b>{tr("view, preview, or download")}</b> {tr("a revision at each lifecycle status — separate from workflow action policies which control transitions (submit/review/approve). System policies enforce strict participant visibility and can be deactivated but not deleted.")}
        <b> {tr("Document Control only:")}</b> {tr("these rules apply to revisions. Training, Reports and the other modules have no state capabilities — who can act there is set in Transition Policies and who sees records on the Access Profile.")}
      </WarningBanner>

      <div className="w-full overflow-hidden flex flex-col">
        <div className="flex-1 flex flex-col">

          {/* Mobile: search + filter drawer */}
          <div className="flex md:hidden items-center gap-2 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                placeholder={tr("Search state policies…")}
                className="w-full pl-9 pr-8 h-10 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
              />
              {search && (
                <button onClick={() => { setSearch(""); setCurrentPage(1); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
              <IconFilter2 className="h-4 w-4" />
              {tr("Filters")}
            </Button>
          </div>

          {/* Desktop filters */}
<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{stateControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={search}
      onChange={(e) => {
        setSearch(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search state policies…")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "capabilityFilter",
      label: tr("Capability"),
      value: String(capabilityFilter),
      options: capabilityOptions,
      onChange: (v) => {
        setCapabilityFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "scopeFilter",
      label: tr("Actor Scope"),
      value: String(scopeFilter),
      options: scopeOptions,
      onChange: (v) => {
        setScopeFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "typeFilter",
      label: "Type",
      value: String(typeFilter),
      options: TYPE_OPTIONS,
      onChange: (v) => {
        setTypeFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "activeFilter",
      label: "Status",
      value: String(activeFilter),
      options: ACTIVE_OPTIONS,
      onChange: (v) => {
        setActiveFilter(String(v));
        setCurrentPage(1);
      },
    },
  ]}
  dates={[
    {
      id: "createdFrom",
      label: tr("Created Date Range"),
      from: createdFrom,
      to: createdTo,
      onFromChange: (v) => {
        setCreatedFrom(v);
        setCurrentPage(1);
      },
      onToChange: (v) => {
        setCreatedTo(v);
        setCurrentPage(1);
      },
    },
    {
      id: "updatedFrom",
      label: tr("Last Updated Range"),
      from: updatedFrom,
      to: updatedTo,
      onFromChange: (v) => {
        setUpdatedFrom(v);
        setCurrentPage(1);
      },
      onToChange: (v) => {
        setUpdatedTo(v);
        setCurrentPage(1);
      },
    },
  ]}
>
<div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5">
            <div className="w-full">
              <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  placeholder={tr("Search state policies…")}
                  className="w-full pl-9 pr-3 h-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
                />
              </div>
            </div>
            <Select label={tr("Capability")} value={capabilityFilter} onChange={(v) => { setCapabilityFilter(String(v)); setCurrentPage(1); }} options={capabilityOptions} />
            <Select label={tr("Actor Scope")} value={scopeFilter} onChange={(v) => { setScopeFilter(String(v)); setCurrentPage(1); }} options={scopeOptions} />
            <Select label={tr("Type")} value={typeFilter} onChange={(v) => { setTypeFilter(String(v)); setCurrentPage(1); }} options={TYPE_OPTIONS} />
            <Select label={tr("Status")} value={activeFilter} onChange={(v) => { setActiveFilter(String(v)); setCurrentPage(1); }} options={ACTIVE_OPTIONS} />
            <DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(v) => { setCreatedFrom(v); setCurrentPage(1); }} onEndDateChange={(v) => { setCreatedTo(v); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply />
            <DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(v) => { setUpdatedFrom(v); setCurrentPage(1); }} onEndDateChange={(v) => { setUpdatedTo(v); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply />
            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
              {stateControl}
            </div>
          </div>
</ConfiguredDesktopFilters>

          <div className="flex-1 flex flex-col relative">
            {loading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                <SectionLoading minHeight="150px" />
              </div>
            )}
            <DataTable
              rows={policies}
              getRowKey={(p) => p.id}
              columns={stateLayout.columns}
              columnLayout={stateLayout}
              action={stateAction}
              scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
              scrollProps={dragEvents}
              isDragging={isDragging}
              rowClassName={(p) => (p.active ? "" : "opacity-50")}
              emptyState={
                <TableEmptyState
                  title={tr("No State Policies")}
                  description={hasFilters ? tr("Try adjusting your search or filters.") : "No lifecycle state policies have been defined yet."}
                />
              }
              pagination={
                totalItems > 0 ? (
                  <div className="border-t border-slate-200">
                    <TablePagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      totalItems={totalItems}
                      itemsPerPage={itemsPerPage}
                      isLoading={loading}
                      onPageChange={setCurrentPage}
                      onItemsPerPageChange={(v) => { setItemsPerPage(v); setCurrentPage(1); }}
                      itemsPerPageOptions={[10, 20, 50]}
                    />
                  </div>
                ) : undefined
              }
            />
          </div>
        </div>
      </div>

      {/* Mobile filter drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem label={tr("Capability")} isExpanded={expandedSections.has("capability")} onToggle={() => toggleSection("capability")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {capabilityOptions.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setCapabilityFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(capabilityFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {capabilityFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Actor Scope")} isExpanded={expandedSections.has("scope")} onToggle={() => toggleSection("scope")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {scopeOptions.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setScopeFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(scopeFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {scopeFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Type")} isExpanded={expandedSections.has("type")} onToggle={() => toggleSection("type")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {TYPE_OPTIONS.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setTypeFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(typeFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {typeFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Status")} isExpanded={expandedSections.has("status")} onToggle={() => toggleSection("status")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {ACTIVE_OPTIONS.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setActiveFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(activeFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {activeFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
      </FilterDrawer>

      <AlertModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        type="warning"
        title={tr("Delete State Policy")}
        description={
          deleteTarget
            ? `Are you sure you want to delete the "${deleteTarget.capabilityCode}" policy for ${deleteTarget.statusCode ?? "any status"}? This action cannot be undone.`
            : ""
        }
        confirmText="Delete"
        cancelText="Cancel"
        showCancel
      />

      {signatureModal}
    </div>
  );
};
