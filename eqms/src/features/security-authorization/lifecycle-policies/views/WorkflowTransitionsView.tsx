import { dataText } from "@/components/ui/dataText";
import { optionText } from "@/components/ui/select/Select";
import { browserQuery } from "@/lib/navigation/publicBrowserRouter";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown, ChevronUp, Copy, GitBranch, MoreVertical, Plus, RefreshCw,
  Search, Shield, X,
} from "lucide-react";
import {
  IconFilter2, IconInfoCircle, IconPencilMinus,
  IconPencilPlus,
  IconToggleLeft, IconToggleRight,
} from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import type { PortalDropdownPosition } from "@/hooks/usePortalDropdown";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { useToast } from "@/components/ui/toast/Toast";
import { FullPageLoading, SectionLoading } from "@/components/ui/loading/Loading";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { cn } from "@/components/ui/utils";
import { workflowAuthorization as workflowAuthorizationBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { useDebounce } from "@/hooks/useDebounce";
import { formatDateTime } from "@/utils/format";
import { ROUTES } from "@/config/routes";
import { workflowActionPolicyApi } from "@/features/security-authorization/api/workflowActionPolicy";
import { extractApiError } from "@/features/security-authorization/lifecycle-policies/workflowPolicyUtils";
import type {
  WorkflowActionPolicy,
  WorkflowActionPolicyOptions,
} from "@/features/security-authorization/lifecycle-policies/lifecyclePolicies.types";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";

const VIEW_PERM = "security.workflow_authorization.view";
const MANAGE_PERM = "security.workflow_authorization.manage";

type SortKey = "workflowKey" | "actionCode" | "fromStatus" | "documentTypeName" | "requiredPermissionCode" | "priority" | "active" | "system" | "createdAt" | "updatedAt";

// ── Main view ──────────────────────────────────────────────────────────────
export interface WorkflowTransitionsViewHandle {
  refresh: () => void;
}

/** The server sends the warnings of a policy as codes; ENGINE_DECIDES_ALONE says its resource type has no other check, so it is not a defect of the row. */
const warningCodes = (policy: WorkflowActionPolicy): string[] =>
  ((policy.warnings ?? []) as unknown[]).map((w) => (typeof w === "string" ? w : String((w as { code?: string }).code ?? "")));
const decidesAlone = (policy: WorkflowActionPolicy) => warningCodes(policy).includes("ENGINE_DECIDES_ALONE");
const otherWarnings = (policy: WorkflowActionPolicy) => warningCodes(policy).filter((code) => code !== "ENGINE_DECIDES_ALONE");

export const WorkflowTransitionsView = React.forwardRef<WorkflowTransitionsViewHandle, { embedded?: boolean }>(
  ({ embedded = false }, ref) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { requestSignature, signatureModal } = useSecurityESign();
  const { hasPermissionAlias } = usePermissions();
  const canView = hasPermissionAlias(VIEW_PERM);
  const canManage = hasPermissionAlias(MANAGE_PERM);

  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();

  const [policies, setPolicies] = useState<WorkflowActionPolicy[]>([]);
  const [facetPolicies, setFacetPolicies] = useState<WorkflowActionPolicy[]>([]);
  const [options, setOptions] = useState<WorkflowActionPolicyOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [optionsError, setOptionsError] = useState(false);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useViewState("WorkflowTransitionsView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [workflowFilter, setWorkflowFilter] = useViewState("WorkflowTransitionsView.workflowFilter", "ALL");
  const [actionFilter, setActionFilter] = useViewState("WorkflowTransitionsView.actionFilter", "ALL");
  const [statusFilter, setStatusFilter] = useViewState("WorkflowTransitionsView.statusFilter", "ALL");
  const [docTypeFilter, setDocTypeFilter] = useViewState("WorkflowTransitionsView.docTypeFilter", "ALL");
  const [activeFilter, setActiveFilter] = useViewState("WorkflowTransitionsView.activeFilter", "ALL");
  const [systemFilter, setSystemFilter] = useViewState("WorkflowTransitionsView.systemFilter", "ALL");
  const [createdFrom, setCreatedFrom] = useViewState("WorkflowTransitionsView.createdFrom", "");
  const [createdTo, setCreatedTo] = useViewState("WorkflowTransitionsView.createdTo", "");
  const [updatedFrom, setUpdatedFrom] = useViewState("WorkflowTransitionsView.updatedFrom", "");
  const [updatedTo, setUpdatedTo] = useViewState("WorkflowTransitionsView.updatedTo", "");
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["active"]));
  const [sortKey, setSortKey] = useViewState<SortKey>("WorkflowTransitionsView.sortKey", "actionCode");
  const [sortDir, setSortDir] = useViewState<"asc" | "desc">("WorkflowTransitionsView.sortDir", "asc");
  const [currentPage, setCurrentPage] = useViewState("WorkflowTransitionsView.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("WorkflowTransitionsView.itemsPerPage", 10);


  // Alert modals
  const [activateTarget, setActivateTarget] = useState<WorkflowActionPolicy | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<WorkflowActionPolicy | null>(null);
  const [resetTarget, setResetTarget] = useState<WorkflowActionPolicy | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadOptions = useCallback(async () => {
    if (!canView) return;
    try {
      const [optionsRes, facetsRes] = await Promise.allSettled([
        workflowActionPolicyApi.getOptions(),
        workflowActionPolicyApi.listPolicies(),
      ]);
      if (optionsRes.status === "fulfilled") {
        setOptions(optionsRes.value);
        setOptionsError(false);
      } else {
        setOptionsError(true);
      }
      if (facetsRes.status === "fulfilled") setFacetPolicies(facetsRes.value);
    } catch {
      setOptionsError(true);
    }
  }, [canView]);

  const loadData = useCallback(async () => {
    if (!canView) { setLoading(false); return; }
    setLoading(true);
    try {
      const res = await workflowActionPolicyApi.listPoliciesPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        workflow: workflowFilter !== "ALL" ? workflowFilter : undefined,
        action: actionFilter !== "ALL" ? actionFilter : undefined,
        fromStatus: statusFilter !== "ALL" ? statusFilter : undefined,
        documentType: docTypeFilter !== "ALL" ? docTypeFilter : undefined,
        active: activeFilter !== "ALL" ? activeFilter : undefined,
        type: systemFilter !== "ALL" ? systemFilter : undefined,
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
      showToast({ type: "error", title: tr("Load Failed"), message: "Failed to load policies." });
    } finally {
      setLoading(false);
    }
  }, [canView, currentPage, itemsPerPage, debouncedSearch, workflowFilter, actionFilter, statusFilter, docTypeFilter, activeFilter, systemFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, showToast]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => { void loadData(); }, [loadData]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setCurrentPage(1);
  };

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const workflowFilterOptions: SelectOption[] = useMemo(() => [
    { label: "All", value: "ALL" },
    ...[...new Set(facetPolicies.map((p) => p.workflowKey))].sort().map((w) => ({
      label: facetPolicies.find((p) => p.workflowKey === w)?.workflowLabel ?? w,
      value: w,
    })),
  ], [facetPolicies]);

  const actionOptions: SelectOption[] = useMemo(() => [
    { label: "All", value: "ALL" },
    ...[...new Set(facetPolicies.map((p) => p.actionCode))].sort().map((a) => ({
      label: statusText(facetPolicies.find((p) => p.actionCode === a)?.actionLabel, a),
      value: a,
    })),
  ], [facetPolicies, getCatalogLanguage()]);

  const fromStatusOptions: SelectOption[] = useMemo(() => [
    { label: "All", value: "ALL" },
    ...[...new Set(facetPolicies.map((p) => p.fromStatus))].sort().map((s) => ({
      label: statusText(facetPolicies.find((p) => p.fromStatus === s)?.fromStatusLabel, s),
      value: s,
    })),
  ], [facetPolicies, getCatalogLanguage()]);

  const docTypeOptions: SelectOption[] = useMemo(() => [
    { label: "All", value: "ALL" },
    { label: tr("Global only"), value: "GLOBAL" },
    ...(options?.documentTypes ?? []).map((d) => ({ raw: true, label: d.name, value: d.id })),
  ], [options, getCatalogLanguage()]);

  const paginated = policies;

  const hasFilters = !!search || workflowFilter !== "ALL" || actionFilter !== "ALL" || statusFilter !== "ALL" || docTypeFilter !== "ALL" || activeFilter !== "ALL" || systemFilter !== "ALL" || !!createdFrom || !!createdTo || !!updatedFrom || !!updatedTo;
  const clearFilters = () => {
    setSearch(""); setWorkflowFilter("ALL"); setActionFilter("ALL"); setStatusFilter("ALL");
    setDocTypeFilter("ALL"); setActiveFilter("ALL"); setSystemFilter("ALL");
    setCreatedFrom(""); setCreatedTo(""); setUpdatedFrom(""); setUpdatedTo("");
    setCurrentPage(1);
  };

  // Handlers
  const handleActivate = async () => {
    if (!activateTarget) return;
    const sig = await requestSignature("Activate Workflow Policy", "Workflow Authorization Change");
    if (!sig) return;
    setActionLoading(true);
    try {
      await workflowActionPolicyApi.activatePolicy(activateTarget.id, sig);
      showToast({ type: "success", title: "Activated", message: "Policy activated." });
      void loadData();
    } catch (err) {
      showToast({ type: "error", title: "Failed", message: extractApiError(err).message });
    } finally {
      setActionLoading(false);
      setActivateTarget(null);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    const sig = await requestSignature("Deactivate Workflow Policy", "Workflow Authorization Change");
    if (!sig) return;
    setActionLoading(true);
    try {
      await workflowActionPolicyApi.deactivatePolicy(deactivateTarget.id, sig);
      showToast({ type: "success", title: tr("Deactivated"), message: "Policy deactivated." });
      void loadData();
    } catch (err) {
      showToast({ type: "error", title: "Failed", message: extractApiError(err).message });
    } finally {
      setActionLoading(false);
      setDeactivateTarget(null);
    }
  };

  const handleReset = async () => {
    if (!resetTarget) return;
    const sig = await requestSignature("Reset Policy to System Default", "Workflow Authorization Change");
    if (!sig) return;
    setActionLoading(true);
    try {
      await workflowActionPolicyApi.resetToDefault(resetTarget.id, sig);
      showToast({ type: "success", title: "Reset", message: tr("Policy reset to system default.") });
      void loadData();
    } catch (err) {
      showToast({ type: "error", title: "Failed", message: extractApiError(err).message });
    } finally {
      setActionLoading(false);
      setResetTarget(null);
    }
  };

  // ── Forbidden state ────────────────────────────────────────────────────────
  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <Shield className="h-12 w-12 text-slate-300" />
        <p className="text-lg font-semibold">{tr("Access Denied")}</p>
        <p className="text-sm">{tr("You do not have permission to view Workflow Authorization policies.")}</p>
      </div>
    );
  }

  const isInitialLoading = loading && policies.length === 0;
  const isTableLoading = loading && policies.length > 0;
  useImperativeHandle(
    ref,
    () => ({
      refresh: () => void loadData(),
    }),
    [loadData],
  );
  const pageActions = (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => navigate(ROUTES.SECURITY.WORKFLOW_ROLE_CATALOG)}
        className="whitespace-nowrap gap-2"
      >
        <GitBranch className="h-4 w-4" />
        {tr("Workflow Roles")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => navigate(ROUTES.SECURITY.POLICY_RESOLVER)}
        className="whitespace-nowrap gap-2"
      >
        <Shield className="h-4 w-4" />
        {tr("Engine Diagnostics")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void loadData()}
        className="whitespace-nowrap gap-2"
        disabled={loading}
      >
        <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        {tr("Refresh")}
      </Button>
      {canManage && (
        <Button
          size="sm"
          onClick={() => navigate(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/new`)}
          className="whitespace-nowrap gap-2"
        >
          <Plus className="h-4 w-4" />
          {tr("New Policy")}
        </Button>
      )}
    </>
  );

  type PolicyRow = (typeof paginated)[number];
  const policyColumns: DataTableColumn<PolicyRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: "w-10", cell: (_policy, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    {
      id: "workflowKey",
      header: "Workflow",
      label: "Workflow",
      sort: { direction: sortKey === "workflowKey" ? sortDir : undefined, onSort: () => handleSort("workflowKey") },
      cell: (policy) => (
        <Badge color={policy.workflowKey === "CONTROLLED_COPY" ? "purple" : "blue"} size="sm">
          {policy.workflowLabel ?? policy.workflowKey}
        </Badge>
      ),
    },
    {
      id: "actionCode",
      header: "Action",
      label: "Action",
      sort: { direction: sortKey === "actionCode" ? sortDir : undefined, onSort: () => handleSort("actionCode") },
      cell: (policy) => (
        <div className="flex flex-col items-start gap-1">
          <div>
            <div className="font-semibold text-slate-900">{statusText(policy.actionLabel, policy.actionCode)}</div>
            <div className="text-2xs text-slate-400">{policy.actionCode}</div>
          </div>
          {otherWarnings(policy).length > 0 && <Badge color="amber" size="sm">{tr("Warning")}</Badge>}
        </div>
      ),
    },
    { id: "fromStatus", header: tr("From Status"), label: tr("From Status"), sort: { direction: sortKey === "fromStatus" ? sortDir : undefined, onSort: () => handleSort("fromStatus") }, cell: (policy) => statusText(policy.fromStatusLabel, policy.fromStatus) },
    {
      id: "documentTypeName",
      header: tr("Document Type"),
      label: tr("Document Type"),
      sort: { direction: sortKey === "documentTypeName" ? sortDir : undefined, onSort: () => handleSort("documentTypeName") },
      cell: (policy) =>
        policy.documentTypeName ? <Badge color="purple" size="sm">{dataText(policy.documentTypeName)}</Badge> : <span className="text-slate-400 italic">{tr("Global")}</span>,
    },
    { id: "requiredPermissionCode", header: tr("Permission"), label: tr("Permission"), sort: { direction: sortKey === "requiredPermissionCode" ? sortDir : undefined, onSort: () => handleSort("requiredPermissionCode") }, cell: (policy) => policy.requiredPermissionCode },
    { id: "priority", header: "Priority", label: "Priority", sort: { direction: sortKey === "priority" ? sortDir : undefined, onSort: () => handleSort("priority") }, cell: (policy) => policy.priority },
    {
      id: "active",
      header: "Active",
      label: "Active",
      sort: { direction: sortKey === "active" ? sortDir : undefined, onSort: () => handleSort("active") },
      cell: (policy) => <Badge color={flagColor(policy.active)} size="sm">{policy.active ? "Active" : "Inactive"}</Badge>,
    },
    {
      id: "system",
      header: "Type",
      label: "Type",
      sort: { direction: sortKey === "system" ? sortDir : undefined, onSort: () => handleSort("system") },
      cell: (policy) => <Badge color={policy.system ? "blue" : "slate"} size="sm">{policy.system ? "System" : "Custom"}</Badge>,
    },
    { id: "createdAt", header: tr("Created Date"), label: tr("Created Date"), sort: { direction: sortKey === "createdAt" ? sortDir : undefined, onSort: () => handleSort("createdAt") }, cell: (policy) => (policy.createdAt ? formatDateTime(policy.createdAt) : "—") },
    { id: "updatedAt", header: tr("Last Updated"), label: tr("Last Updated"), sort: { direction: sortKey === "updatedAt" ? sortDir : undefined, onSort: () => handleSort("updatedAt") }, cell: (policy) => (policy.updatedAt ? formatDateTime(policy.updatedAt) : "—") },
    {
      id: "actors",
      header: "Actors",
      label: "Actors",
      cell: (policy) =>
        policy.actors.length === 0 ? (
          <span className="text-slate-400 italic">{tr("none")}</span>
        ) : (
          <ul className="space-y-1 text-left">
            {policy.actors.map((a, index) => (
              <li key={`${a.actorType}-${a.actorCode ?? ""}-${index}`} className="text-slate-600 whitespace-nowrap">
                {(a.actorTypeLabel ?? a.actorType) + (a.actorCode ? ` (${a.actorCode})` : "")}
              </li>
            ))}
          </ul>
        ),
    },
    {
      id: "relations",
      header: tr("Relations (New)"),
      label: tr("Relations (New)"),
      cell: (policy) =>
        (policy.relations ?? []).length === 0 ? (
          <span className="text-amber-600 italic text-xs sm:text-sm">{tr("none")}</span>
        ) : (
          <ul className="space-y-1 text-left">
            {(policy.relations ?? []).map((r) => (
              <li key={r.relationCode} className={r.forbidden ? "font-mono text-rose-700 whitespace-nowrap" : "font-mono text-slate-600 whitespace-nowrap"}>
                {r.forbidden ? trFormat("not {role}", { role: r.relationCode }) : r.relationCode}
              </li>
            ))}
          </ul>
        ),
    },
  ];
  const policyAction: DataTableAction<PolicyRow> = {
    header: "Action",
    cell: (policy) => {
      const navigateTo = (path: string) => navigate(path, { state: { from: `${window.location.pathname}${browserQuery()}` } });
      return (
        <>
          <button
            ref={getRef(policy.id)}
            onClick={(e) => toggle(policy.id, e)}
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label={tr("More actions")}
          >
            <MoreVertical className="h-3.5 w-3.5 text-slate-600" />
          </button>
          <PortalDropdownMenu isOpen={openId === policy.id} onClose={close} position={position}>
            <div className="py-1">
              <DropdownMenuItem
                icon={<IconInfoCircle className="h-4 w-4" />}
                onClick={() => { navigateTo(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/${policy.id}`); close(); }}
              >
                {tr("View Details")}
              </DropdownMenuItem>
              {canManage && (
                <>
                  <DropdownMenuItem
                    icon={<IconPencilMinus className="h-4 w-4" />}
                    onClick={() => { navigateTo(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/${policy.id}/edit`); close(); }}
                  >
                    {tr("Edit Transition")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    icon={<IconPencilPlus className="h-4 w-4" />}
                    onClick={() => { navigateTo(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/${policy.id}/edit?mode=override`); close(); }}
                  >
                    {tr("Create Override")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    icon={<Copy className="h-4 w-4" />}
                    onClick={() => { navigateTo(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/${policy.id}/duplicate`); close(); }}
                  >
                    {tr("Duplicate")}
                  </DropdownMenuItem>
                  {!policy.active ? (
                    <DropdownMenuItem
                      icon={<IconToggleRight className="h-4 w-4 text-slate-400" />}
                      onClick={() => { setActivateTarget(policy); close(); }}
                    >
                      {tr("Activate")}
                    </DropdownMenuItem>
                  ) : (
                    policy.deactivatable !== false && (
                      <DropdownMenuItem
                        icon={<IconToggleLeft className="h-4 w-4 text-slate-400" />}
                        onClick={() => { setDeactivateTarget(policy); close(); }}
                      >
                        {tr("Deactivate")}
                      </DropdownMenuItem>
                    )
                  )}
                  {policy.system && policy.resettable && (
                    <DropdownMenuItem
                      icon={<RefreshCw className="h-4 w-4" />}
                      onClick={() => { setResetTarget(policy); close(); }}
                    >
                      {tr("Reset Default")}
                    </DropdownMenuItem>
                  )}
                </>
              )}
            </div>
          </PortalDropdownMenu>
        </>
      );
    },
  };
  const { layout: policyLayout, control: policyControl } = useCustomColumnLayout("workflow-authorization.transitions", policyColumns, policyAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      {isInitialLoading && <FullPageLoading text="Loading workflow authorization policies..." />}

      {!embedded && (
        <PageHeader
          title={tr("Transition Policies")}
          breadcrumbItems={workflowAuthorizationBreadcrumb(navigate, "Transition Policies")}
          actions={pageActions}
        />
      )}

      {optionsError && (
        <WarningBanner variant="warning">
          {tr("Unable to load workflow authorization options. Some dropdowns may be empty. Please refresh or contact system administrator.")}
        </WarningBanner>
      )}

      <div className="w-full overflow-hidden flex flex-col">
        <div className="flex-1 flex flex-col">

          {/* Mobile filters */}
          <div className="flex md:hidden flex-col gap-1.5 w-full mb-4">
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={tr("Search policies...")}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  className="block w-full pl-10 pr-9 h-10 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm placeholder:text-slate-400"
                />
                {search && (
                  <button onClick={() => { setSearch(""); setCurrentPage(1); }} className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
                <IconFilter2 className="h-4 w-4" />{tr("Filters")}
              </Button>
            </div>
          </div>

          {/* Desktop filters */}
<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{policyControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={search}
      onChange={(e) => {
        setSearch(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search policies...")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "workflowFilter",
      label: "Workflow",
      value: String(workflowFilter),
      options: workflowFilterOptions,
      onChange: (v) => {
        setWorkflowFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "actionFilter",
      label: "Action",
      value: String(actionFilter),
      options: actionOptions,
      onChange: (v) => {
        setActionFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "statusFilter",
      label: tr("From Status"),
      value: String(statusFilter),
      options: fromStatusOptions,
      onChange: (v) => {
        setStatusFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "docTypeFilter",
      label: tr("Document Type"),
      value: String(docTypeFilter),
      options: docTypeOptions,
      onChange: (v) => {
        setDocTypeFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "activeFilter",
      label: "Active",
      value: String(activeFilter),
      options: [
        { label: "All", value: "ALL" },
        { label: "Active", value: "ACTIVE" },
        { label: "Inactive", value: "INACTIVE" },
      ],
      onChange: (v) => {
        setActiveFilter(String(v));
        setCurrentPage(1);
      },
    },
    {
      id: "systemFilter",
      label: "Type",
      value: String(systemFilter),
      options: [
        { label: "All", value: "ALL" },
        { label: "System", value: "SYSTEM" },
        { label: "Custom", value: "CUSTOM" },
      ],
      onChange: (v) => {
        setSystemFilter(String(v));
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
      onFromChange: (value) => {
        setCreatedFrom(value);
        setCurrentPage(1);
      },
      onToChange: (value) => {
        setCreatedTo(value);
        setCurrentPage(1);
      },
    },
    {
      id: "updatedFrom",
      label: tr("Last Updated Range"),
      from: updatedFrom,
      to: updatedTo,
      onFromChange: (value) => {
        setUpdatedFrom(value);
        setCurrentPage(1);
      },
      onToChange: (value) => {
        setUpdatedTo(value);
        setCurrentPage(1);
      },
    },
  ]}
>
<div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5">
            <div>
              <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={tr("Search policies...")}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  className="block w-full pl-10 pr-3 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm placeholder:text-slate-400"
                />
              </div>
            </div>
            <Select label={tr("Workflow")} value={workflowFilter} onChange={(v) => { setWorkflowFilter(String(v)); setCurrentPage(1); }} options={workflowFilterOptions} />
            <Select label={tr("Action")} value={actionFilter} onChange={(v) => { setActionFilter(String(v)); setCurrentPage(1); }} options={actionOptions} />
            <Select label={tr("From Status")} value={statusFilter} onChange={(v) => { setStatusFilter(String(v)); setCurrentPage(1); }} options={fromStatusOptions} />
            <Select label={tr("Document Type")} value={docTypeFilter} onChange={(v) => { setDocTypeFilter(String(v)); setCurrentPage(1); }} options={docTypeOptions} />
            <Select
              label={tr("Active")}
              value={activeFilter}
              onChange={(v) => { setActiveFilter(String(v)); setCurrentPage(1); }}
              options={[
                { label: "All", value: "ALL" },
                { label: "Active", value: "ACTIVE" },
                { label: "Inactive", value: "INACTIVE" },
              ]}
            />
            <Select
              label={tr("Type")}
              value={systemFilter}
              onChange={(v) => { setSystemFilter(String(v)); setCurrentPage(1); }}
              options={[
                { label: "All", value: "ALL" },
                { label: "System", value: "SYSTEM" },
                { label: "Custom", value: "CUSTOM" },
              ]}
            />
            <DateRangePicker
              label={tr("Created Date Range")}
              startDate={createdFrom}
              endDate={createdTo}
              onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }}
              onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }}
              placeholder={tr("Select created date range")}
              autoApply
            />
            <DateRangePicker
              label={tr("Last Updated Range")}
              startDate={updatedFrom}
              endDate={updatedTo}
              onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }}
              onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }}
              placeholder={tr("Select last updated range")}
              autoApply
            />
            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
              {policyControl}
            </div>
          </div>
</ConfiguredDesktopFilters>

          {/* Table */}
          <div className="flex-1 flex flex-col relative">
            {isTableLoading && (
            <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                <SectionLoading text="Loading..." minHeight="150px" />
              </div>
            )}

            <DataTable
              rows={paginated}
              getRowKey={(policy) => policy.id}
              columns={policyLayout.columns}
              columnLayout={policyLayout}
              action={policyAction}
              scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
              scrollProps={dragEvents}
              isDragging={isDragging}
              emptyState={
                <TableEmptyState
                  title={tr("No Workflow Authorization Policies Found")}
                  description={
                    hasFilters
                      ? tr("No policies match your filters. Try adjusting your search criteria.")
                      : tr("No policies found. Use 'New Policy' to create a custom policy, or check backend seed data.")
                  }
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

      {/* Filter Drawer (mobile) */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem label={tr("Created Date Range")} isExpanded={expandedSections.has("createdDate")} onToggle={() => toggleSection("createdDate")}>
          <div className="pt-1 pb-4">
            <DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply />
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Last Updated Range")} isExpanded={expandedSections.has("updatedDate")} onToggle={() => toggleSection("updatedDate")}>
          <div className="pt-1 pb-4">
            <DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply />
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Workflow")} isExpanded={expandedSections.has("workflow")} onToggle={() => toggleSection("workflow")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {workflowFilterOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => { setWorkflowFilter(String(opt.value)); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  workflowFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {workflowFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Action")} isExpanded={expandedSections.has("action")} onToggle={() => toggleSection("action")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {actionOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => { setActionFilter(String(opt.value)); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  actionFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {actionFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("From Status")} isExpanded={expandedSections.has("fromStatus")} onToggle={() => toggleSection("fromStatus")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {fromStatusOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => { setStatusFilter(String(opt.value)); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  statusFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Document Type")} isExpanded={expandedSections.has("docType")} onToggle={() => toggleSection("docType")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {docTypeOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => { setDocTypeFilter(String(opt.value)); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  docTypeFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {docTypeFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Active")} isExpanded={expandedSections.has("active")} onToggle={() => toggleSection("active")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "ALL" }, { label: "Active", value: "ACTIVE" }, { label: "Inactive", value: "INACTIVE" }].map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setActiveFilter(opt.value); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  activeFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {activeFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Type")} isExpanded={expandedSections.has("type")} onToggle={() => toggleSection("type")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "ALL" }, { label: "System", value: "SYSTEM" }, { label: "Custom", value: "CUSTOM" }].map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setSystemFilter(opt.value); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  systemFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {systemFilter === opt.value && <span className="text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
      </FilterDrawer>


      {/* Activate confirm */}
      <AlertModal
        isOpen={Boolean(activateTarget)}
        onClose={() => setActivateTarget(null)}
        onConfirm={() => void handleActivate()}
        type="info"
        title={tr("Activate Policy")}
        description={`Activate policy for "${activateTarget?.actionLabel ?? activateTarget?.actionCode}"?`}
        confirmText="Activate"
        cancelText="Cancel"
        showCancel
        isLoading={actionLoading}
      />

      {/* Deactivate confirm */}
      <AlertModal
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => void handleDeactivate()}
        type="warning"
        title={tr("Deactivate Policy")}
        description={`${deactivateTarget && decidesAlone(deactivateTarget) ? "This policy is the only decision about who may do this action (the old checks in the service were removed). With it inactive nobody can do the action from this state, whatever their permissions." : "Deactivating this policy may cause the action to be denied when no other active policy matches."}\n\nAre you sure you want to deactivate "${deactivateTarget?.actionLabel ?? deactivateTarget?.actionCode}"?`}
        confirmText={tr("Deactivate")}
        cancelText="Cancel"
        showCancel
        isLoading={actionLoading}
      />

      {/* Reset confirm */}
      <AlertModal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        onConfirm={() => void handleReset()}
        type="warning"
        title={tr("Reset to System Default")}
        description={`This will restore the system default permission, actors, priority, active flag, description, and global document type scope for "${resetTarget?.actionLabel ?? resetTarget?.actionCode}".`}
        confirmText="Reset"
        cancelText="Cancel"
        showCancel
        isLoading={actionLoading}
      />
      {signatureModal}
    </div>
  );
  },
);

// ── Row component ──────────────────────────────────────────────────────────

