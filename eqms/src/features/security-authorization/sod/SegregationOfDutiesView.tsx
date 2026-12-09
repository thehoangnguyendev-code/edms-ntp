import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Search, AlertTriangle, Ban, MoreVertical, X, Check, ChevronUp, ChevronDown } from "lucide-react";
import { IconFilter2, IconPencilMinus, IconTrash } from "@tabler/icons-react";
import { NavigationGuardModal } from "@/components/ui/modal/NavigationGuardModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { useDocumentAdministration } from "@/hooks/useDocumentAdministration";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { FormSection } from "@/components/ui/form/FormSection";
import { Badge } from "@/components/ui/badge/Badge";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast/Toast";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { TabNav } from "@/components/ui/tabs/TabNav";
import type { TabItem } from "@/components/ui/tabs/TabNav";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useDebounce } from "@/hooks/useDebounce";
import { cn } from "@/components/ui/utils";
import { settingsApi } from "@/api/settings";
import { separationRulesApi } from "@/features/security-authorization/api/workflowActionPolicy";
import type { SodConstraintResponse } from "@/api/settings";
import { segregationOfDuties as segregationOfDutiesBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { DocumentWorkflowRulesPanel } from "./DocumentWorkflowRulesPanel";
import { SeparationRulesPanel, separationRuleSentence } from "./SeparationRulesPanel";
import { useSeparationRules } from "./useSeparationRules";
import { ROUTES } from "@/config/routes";
import { formatDateTime } from "@/utils/format";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr, trFormat } from "@/i18n";
import { useTabFromAddress } from "@/hooks/useTabFromAddress";

// ─── Main View ────────────────────────────────────────────────────────────────
// Violation Scanner moved to its own screen: SodViolationReviewView.tsx (sibling to Access
// Review under Security & Authorization) -- keeps its own scan history for GxP self-inspection
// evidence, instead of a panel here with no persistence.

const TYPE_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "System", value: "SYSTEM" },
  { label: "Custom", value: "CUSTOM" },
];
const STATUS_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
];

const BASE_TABS: TabItem[] = [
  { id: "constraints", get label() { return tr("Permission Conflict Rules"); } },
  { id: "document-rules", get label() { return tr("Document Revision Integrity"); } },
];

// The Separation Rules of every other module get one tab each (id "sep:<module key>"), named like the module in the menu.
const SEPARATION_TAB_PREFIX = "sep:";

export const SegregationOfDutiesView: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canViewSod = hasPermissionAlias("security.sod.view");
  const canManageSod = hasPermissionAlias("security.sod.manage");
  const canManageDocumentWorkflowRules = hasPermissionAlias("security.sod.manage");
  // The Separation Rules switch policies, which Workflow Authorization owns: its manage permission decides.
  const canManageSeparationRules = hasPermissionAlias("security.workflow_authorization.manage");
  const [separationModules, setSeparationModules] = useState<TabItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    separationRulesApi
      .list()
      .then((all) => {
        if (cancelled) return;
        const names = new Map<string, string>();
        all.forEach((r) => names.set(r.moduleKey, r.moduleLabel));
        setSeparationModules([...names].map(([key, label]) => ({ id: `${SEPARATION_TAB_PREFIX}${key}`, label })).sort((a, b) => a.label.localeCompare(b.label)));
      })
      .catch(() => undefined); // no permission to see them: the tabs simply do not appear
    return () => {
      cancelled = true;
    };
  }, []);
  const SOD_TABS: TabItem[] = [...BASE_TABS, ...separationModules];
  const [activeTab, setActiveTab] = useViewState<string>("SegregationOfDutiesView.activeTab", "constraints");
  useTabFromAddress(["constraints", "document-rules"], setActiveTab);
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { requestSignature, signatureModal } = useSecurityESign();

  // Document Workflow Rules tab — state lifted here so Edit/Cancel/Reset/Save
  // Changes render in the shared PageHeader (same row as every other screen's
  // primary actions) instead of inside the tab panel itself.
  const [isEditingDocRules, setIsEditingDocRules] = useState(false);
  const {
    isLoading: isDocRulesLoading,
    isDirty: isDocRulesDirty,
    setIsDirty: setIsDocRulesDirty,
    sodRules: docWorkflowRules,
    setSodRules: setDocWorkflowRules,
    sodRuleDefinitions: docWorkflowRuleDefinitions,
    resetAdministration,
    saveAdministration,
  } = useDocumentAdministration();
  const [showDocRulesResetModal, setShowDocRulesResetModal] = useState(false);

  // Separation Rules tab of one module: same Edit / Cancel / Reset / Save as Document Revision Integrity, one reason and one signature for all the ticks.
  const isSeparationTab = activeTab.startsWith(SEPARATION_TAB_PREFIX);
  const separationModuleKey = isSeparationTab ? activeTab.slice(SEPARATION_TAB_PREFIX.length) : null;
  const separationModuleLabel = SOD_TABS.find((tab) => tab.id === activeTab)?.label ?? "";
  const separation = useSeparationRules(separationModuleKey);
  const [isEditingSeparation, setIsEditingSeparation] = useState(false);
  const [showSeparationResetModal, setShowSeparationResetModal] = useState(false);
  const [showSeparationESignModal, setShowSeparationESignModal] = useState(false);
  useEffect(() => setIsEditingSeparation(false), [activeTab]);
  const handleCancelSeparationEdit = () => {
    if (separation.isDirty) setShowSeparationResetModal(true);
    else setIsEditingSeparation(false);
  };
  const handleSeparationReset = () => {
    separation.reset();
    setShowSeparationResetModal(false);
    setIsEditingSeparation(false);
  };
  const handleSeparationSave = async (data: { reason: string; signatureToken: string }) => {
    try {
      await separation.save(data.reason, data.signatureToken);
      setShowSeparationESignModal(false);
      setIsEditingSeparation(false);
      showToast({ type: "success", message: trFormat("{module} separation rules updated.", { module: tr(separationModuleLabel) }) });
    } catch (error: any) {
      showToast({ type: "error", message: error?.response?.data?.error?.message ?? error?.response?.data?.message ?? tr("Unable to update the separation rules.") });
    }
  };
  const separationSignatureChanges = separation.changed.map((rule) => ({
    action: `${separationRuleSentence(rule)} (${rule.workflowLabel})`,
    oldValue: rule.enabled ? "Rule on" : "Rule off",
    newValue: separation.draft[rule.id] ? "Rule on" : "Rule off",
    category: "metadata" as const,
  }));
  const [showDocRulesESignModal, setShowDocRulesESignModal] = useState(false);
  const handleCancelDocRulesEdit = () => {
    if (isDocRulesDirty) setShowDocRulesResetModal(true);
    else setIsEditingDocRules(false);
  };
  const handleDocRulesReset = () => {
    resetAdministration();
    setShowDocRulesResetModal(false);
    setIsEditingDocRules(false);
  };
  const handleDocRulesSave = async (data: { reason: string; signatureToken: string }) => {
    try {
      await saveAdministration(data.reason, data.signatureToken);
      setShowDocRulesESignModal(false);
      setIsEditingDocRules(false);
      showToast({ type: "success", message: tr("Document revision integrity rules updated.") });
    } catch (error: any) {
      showToast({ type: "error", message: error?.response?.data?.message ?? "Unable to update revision integrity rules." });
    }
  };
  const docRulesSignatureChanges = docWorkflowRuleDefinitions.map((rule) => ({
    action: rule.label,
    oldValue: "Previous Configuration",
    newValue: docWorkflowRules[rule.code] ? "Enabled" : "Disabled",
    category: "metadata" as const,
  }));

  const [constraints, setConstraints] = useState<SodConstraintResponse[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<SodConstraintResponse | null>(null);

  // Server-side query state.
  const [search, setSearch] = useViewState("SegregationOfDutiesView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [severityFilter, setSeverityFilter] = useViewState("SegregationOfDutiesView.severityFilter", "ALL");
  const [typeFilter, setTypeFilter] = useViewState("SegregationOfDutiesView.typeFilter", "ALL");
  const [statusFilter, setStatusFilter] = useViewState("SegregationOfDutiesView.statusFilter", "ALL");
  const [createdFrom, setCreatedFrom] = useViewState("SegregationOfDutiesView.createdFrom", "");
  const [createdTo, setCreatedTo] = useViewState("SegregationOfDutiesView.createdTo", "");
  const [updatedFrom, setUpdatedFrom] = useViewState("SegregationOfDutiesView.updatedFrom", "");
  const [updatedTo, setUpdatedTo] = useViewState("SegregationOfDutiesView.updatedTo", "");
  const [sortKey, setSortKey] = useViewState("SegregationOfDutiesView.sortKey", "name");
  const [sortDir, setSortDir] = useViewState<"asc" | "desc">("SegregationOfDutiesView.sortDir", "asc");
  const [currentPage, setCurrentPage] = useViewState("SegregationOfDutiesView.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("SegregationOfDutiesView.itemsPerPage", 10);

  // Severity options from the server.
  const [severities, setSeverities] = useState<string[]>([]);

  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["severity"]));

  const load = useCallback(async () => {
    if (!canViewSod) {
      setConstraints([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await settingsApi.listSodConstraintsPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        severity: severityFilter !== "ALL" ? severityFilter : undefined,
        type: typeFilter !== "ALL" ? typeFilter : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        updatedFrom: updatedFrom || undefined,
        updatedTo: updatedTo || undefined,
        sortBy: sortKey,
        sortDir,
      });
      setConstraints(res.data ?? []);
      setTotalItems(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.totalPages ?? 1);
    } catch {
      showToast({ type: "error", message: tr("Failed to load SoD constraints") });
    } finally {
      setLoading(false);
    }
  }, [canViewSod, currentPage, itemsPerPage, debouncedSearch, severityFilter, typeFilter, statusFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, showToast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!canViewSod) return;
    settingsApi.getSodListOptions()
      .then((o) => setSeverities(o.severities ?? []))
      .catch(() => setSeverities([]));
  }, [canViewSod]);

  const severityOptions: SelectOption[] = [
    { label: tr("All"), value: "ALL" },
    ...severities.map((sv) => ({ label: tr(sv === "WARN" ? "Warn" : sv === "BLOCK" ? "Block" : sv), value: sv })),
  ];

  const hasFilters = !!search || severityFilter !== "ALL" || typeFilter !== "ALL" || statusFilter !== "ALL" || !!createdFrom || !!createdTo || !!updatedFrom || !!updatedTo;
  const clearFilters = () => {
    setSearch("");
    setSeverityFilter("ALL");
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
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
    const sig = await requestSignature(`Delete SoD Constraint "${deleteTarget.name}"`, "SoD Rule Change");
    if (!sig) return;
    try {
      await settingsApi.deleteSodConstraint(deleteTarget.id, sig);
      showToast({ type: "success", message: "Constraint deleted" });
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
      <div className="flex w-full items-center justify-between gap-2">
        <span className="truncate">{label}</span>
        <div className="flex flex-col text-slate-400 flex-shrink-0 group-hover:text-slate-500">
          <ChevronUp className={cn("h-3 w-3 -mb-1", sortKey === key && sortDir === "asc" ? "text-emerald-600" : "")} />
          <ChevronDown className={cn("h-3 w-3", sortKey === key && sortDir === "desc" ? "text-emerald-600" : "")} />
        </div>
      </div>
    </TableMarkup.HeaderCell>
  );

  type SodRow = (typeof constraints)[number];
  const sodColumns: DataTableColumn<SodRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell33, cell: (_c, idx) => (currentPage - 1) * itemsPerPage + idx + 1 },
    {
      id: "name",
      header: tr("Constraint"),
      label: tr("Constraint"),
      sort: { direction: sortKey === "name" ? sortDir : undefined, onSort: () => handleSort("name") },
      cell: (c) => (
        <>
                <div className="font-medium text-slate-800">{tr(c.name)}</div>
          {c.regulationRef && <div className="text-xs text-slate-400 mt-0.5">{c.regulationRef}</div>}
        </>
      ),
    },
    {
      id: "permissionCodeA",
      header: tr("Permission A"),
      label: tr("Permission A"),
      sort: { direction: sortKey === "permissionCodeA" ? sortDir : undefined, onSort: () => handleSort("permissionCodeA") },
      cell: (c) => (
        <>
                <div className="font-medium text-slate-800">{tr(c.permissionNameA)}</div>
          <div className="text-2xs text-slate-400 mt-0.5 font-mono">{c.permissionCodeA}</div>
        </>
      ),
    },
    {
      id: "permissionCodeB",
      header: tr("Permission B"),
      label: tr("Permission B"),
      sort: { direction: sortKey === "permissionCodeB" ? sortDir : undefined, onSort: () => handleSort("permissionCodeB") },
      cell: (c) => (
        <>
                <div className="font-medium text-slate-800">{tr(c.permissionNameB)}</div>
          <div className="text-2xs text-slate-400 mt-0.5 font-mono">{c.permissionCodeB}</div>
        </>
      ),
    },
    {
      id: "severity",
      header: "Severity",
      label: "Severity",
      sort: { direction: sortKey === "severity" ? sortDir : undefined, onSort: () => handleSort("severity") },
      cell: (c) => (
        <div className="flex items-center gap-1.5">
          <Badge
            semantic={c.severity === "BLOCK" ? "danger" : "warning"}
            size="sm"
            icon={c.severity === "BLOCK" ? <Ban className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          >
                  {tr(c.severity === "BLOCK" ? "Blocking" : "Warning")}
          </Badge>
          {c.system && <Badge color="blue" size="xs">{tr("System")}</Badge>}
          {c.locked && <Badge color="red" size="xs">{tr("Locked")}</Badge>}
        </div>
      ),
    },
    { id: "updatedAt", header: tr("Last Updated"), label: tr("Last Updated"), sort: { direction: sortKey === "updatedAt" ? sortDir : undefined, onSort: () => handleSort("updatedAt") }, cellClassName: "text-slate-600", cell: (c) => formatDateTime(c.updatedAt) },
  ];
  const sodAction: DataTableAction<SodRow> = {
    header: "Action",
    cell: (c) => (
      <>
        <button
          ref={getRef(c.id)}
          onClick={(e) => toggle(c.id, e)}
          className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors"
          aria-label={tr("More actions")}
        >
          <MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
        </button>
        <PortalDropdownMenu isOpen={openId === c.id} onClose={close} position={position}>
          <div className="py-1">
            {canManageSod && (
              <>
                <DropdownMenuItem
                  icon={<IconPencilMinus className="h-4 w-4" />}
                  onClick={() => { navigate(`${ROUTES.SECURITY.SOD}/${c.id}/edit`); close(); }}
                >
                  {tr("Edit")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<IconTrash className="h-4 w-4" />}
                  onClick={() => { setDeleteTarget(c); close(); }}
                  disabled={c.system}
                >
                  {tr("Delete")}
                </DropdownMenuItem>
              </>
            )}
          </div>
        </PortalDropdownMenu>
      </>
    ),
  };
  const { layout: sodLayout, control: sodControl } = useCustomColumnLayout("sod.constraints", sodColumns, sodAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      <PageHeader
        title={tr("Segregation of Duties")}
        breadcrumbItems={segregationOfDutiesBreadcrumb(
          navigate,
          SOD_TABS.find((tab) => tab.id === activeTab)?.label,
        )}
        actions={
          activeTab === "constraints" ? (
            canManageSod ? (
              <Button size="sm" className="whitespace-nowrap gap-2" onClick={() => navigate(`${ROUTES.SECURITY.SOD}/new`)}>
                <Plus className="h-4 w-4" />
                {tr("New Constraint")}
              </Button>
            ) : undefined
          ) : isSeparationTab ? (
            !isEditingSeparation ? (
              <Button
                size="sm"
                className="whitespace-nowrap gap-2"
                onClick={() => canManageSeparationRules && setIsEditingSeparation(true)}
                disabled={!canManageSeparationRules || separation.isLoading || separation.rules.length === 0}
              >
                <IconPencilMinus className="h-4 w-4" />
                {trFormat("Edit {module} Rules", { module: tr(separationModuleLabel) })}
              </Button>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={handleCancelSeparationEdit}>
                  {tr("Cancel")}
                </Button>
                <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setShowSeparationResetModal(true)} disabled={!separation.isDirty}>
                  {tr("Reset")}
                </Button>
                <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setShowSeparationESignModal(true)} disabled={!separation.isDirty}>
                  {tr("Save")}
                </Button>
              </div>
            )
          ) : !isEditingDocRules ? (
            <Button
              size="sm"
              className="whitespace-nowrap gap-2"
              onClick={() => canManageDocumentWorkflowRules && setIsEditingDocRules(true)}
              disabled={!canManageDocumentWorkflowRules}
            >
              <IconPencilMinus className="h-4 w-4" />
              {tr("Edit Revision Integrity Rules")}
            </Button>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={handleCancelDocRulesEdit}>
                {tr("Cancel")}
              </Button>
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => setShowDocRulesResetModal(true)}
                disabled={!isDocRulesDirty}
              >
                {tr("Reset")}
              </Button>
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() => setShowDocRulesESignModal(true)}
                disabled={!isDocRulesDirty}
              >
                {tr("Save")}
              </Button>
            </div>
          )
        }
      />

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex-1 flex flex-col">
        <TabNav
          tabs={SOD_TABS}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id)}
          variant="underline"
        />

        <div className="p-4 md:p-5 flex-1 flex flex-col">
      {isSeparationTab ? (
        <SeparationRulesPanel
          moduleLabel={separationModuleLabel}
          isLoading={separation.isLoading}
          failed={separation.failed}
          isEditing={isEditingSeparation}
          canManage={canManageSeparationRules}
          rules={separation.rules}
          draft={separation.draft}
          onToggle={separation.toggle}
        />
      ) : activeTab === "document-rules" ? (
        <DocumentWorkflowRulesPanel
          isLoading={isDocRulesLoading}
          isEditing={isEditingDocRules}
          canManage={canManageDocumentWorkflowRules}
          sodRules={docWorkflowRules}
          setSodRules={setDocWorkflowRules}
          sodRuleDefinitions={docWorkflowRuleDefinitions}
          setIsDirty={setIsDocRulesDirty}
        />
      ) : !canViewSod ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-sm">
          <TableEmptyState title={tr("Permission denied")} description={tr("You do not have permission to view segregation-of-duties constraints.")} />
        </div>
      ) : (
        <div className="flex flex-col gap-4 md:gap-6">
          <div className="w-full flex-1 flex flex-col">

              {/* Mobile: search + filter drawer */}
              <div className="flex md:hidden items-center gap-2 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                    placeholder={tr("Search constraints…")}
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
  trailing={<div className="hidden md:block">{sodControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={search}
      onChange={(e) => {
        setSearch(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search constraints…")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "severityFilter",
      label: "Severity",
      value: String(severityFilter),
      options: severityOptions,
      onChange: (v) => {
        setSeverityFilter(String(v));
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
      id: "statusFilter",
      label: "Status",
      value: String(statusFilter),
      options: STATUS_OPTIONS,
      onChange: (v) => {
        setStatusFilter(String(v));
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
                <div className="w-full">
                  <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                    <input
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                      placeholder={tr("Search constraints…")}
                      className="w-full pl-9 pr-3 h-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
                    />
                  </div>
                </div>
                <Select label={tr("Severity")} value={severityFilter} onChange={(v) => { setSeverityFilter(String(v)); setCurrentPage(1); }} options={severityOptions} />
                <Select label={tr("Type")} value={typeFilter} onChange={(v) => { setTypeFilter(String(v)); setCurrentPage(1); }} options={TYPE_OPTIONS} />
                <Select label={tr("Status")} value={statusFilter} onChange={(v) => { setStatusFilter(String(v)); setCurrentPage(1); }} options={STATUS_OPTIONS} />
                <DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply />
                <DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply />
                <div className="filter-actions flex items-end gap-2">
                  <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
                  {sodControl}
                </div>
              </div>
</ConfiguredDesktopFilters>

              <div className="flex-1 flex flex-col relative">
                {loading && (
                  <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                    <SectionLoading minHeight="150px" />
                  </div>
                )}
                <div className="flex flex-col flex-1">
              <DataTable
                rows={constraints}
                getRowKey={(c) => c.id}
                columns={sodLayout.columns}
                columnLayout={sodLayout}
                action={sodAction}
                scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
                scrollProps={dragEvents}
                isDragging={isDragging}
                rowClassName={(c) => (c.active ? "" : "opacity-50")}
                emptyState={
                  <TableEmptyState
                    title={tr("No SoD Constraints")}
                    description={hasFilters ? tr("Try adjusting your search or filters.") : tr("No Segregation of Duties constraints have been defined yet.")}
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
        </div>
      )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem label={tr("Created Date Range")} isExpanded={expandedSections.has("createdDate")} onToggle={() => toggleSection("createdDate")}>
          <div className="pt-1 pb-4"><DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply /></div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Last Updated Range")} isExpanded={expandedSections.has("updatedDate")} onToggle={() => toggleSection("updatedDate")}>
          <div className="pt-1 pb-4"><DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply /></div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Severity")} isExpanded={expandedSections.has("severity")} onToggle={() => toggleSection("severity")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {severityOptions.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setSeverityFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(severityFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {severityFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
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
            {STATUS_OPTIONS.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setStatusFilter(String(opt.value)); setCurrentPage(1); }} className={filterOptionClass(statusFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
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
        title={tr("Delete SoD Constraint")}
        description={deleteTarget ? trFormat('Are you sure you want to delete "{name}"? This action cannot be undone.', { name: tr(deleteTarget.name) }) : ""}
        confirmText="Delete"
        cancelText="Cancel"
        showCancel
      />

      <NavigationGuardModal
        isOpen={showDocRulesResetModal}
        onClose={() => setShowDocRulesResetModal(false)}
        onConfirm={handleDocRulesReset}
        mode="discard"
        currentPageTitle="Document Revision Integrity Rules"
        title={tr("Discard Unsaved Changes?")}
        primaryActionLabel="Discard changes"
        secondaryActionLabel={tr("Keep editing")}
        description={
          <div className="text-sm text-slate-600">
            {tr("All unsaved changes to document revision integrity rules will be lost.")}
          </div>
        }
      />

      <NavigationGuardModal
        isOpen={showSeparationResetModal}
        onClose={() => setShowSeparationResetModal(false)}
        onConfirm={handleSeparationReset}
        mode="discard"
        currentPageTitle={trFormat("{module} Separation Rules", { module: tr(separationModuleLabel) })}
        title={tr("Discard Unsaved Changes?")}
        primaryActionLabel="Discard changes"
        secondaryActionLabel={tr("Keep editing")}
        description={<div className="text-sm text-slate-600">{tr("All unsaved changes to these separation rules will be lost.")}</div>}
      />

      <ESignatureModal
        isOpen={showSeparationESignModal}
        onClose={() => setShowSeparationESignModal(false)}
        onConfirm={handleSeparationSave}
        actionTitle={trFormat("Update {module} Separation Rules", { module: tr(separationModuleLabel) })}
        changes={separationSignatureChanges}
      />

      <ESignatureModal
        isOpen={showDocRulesESignModal}
        onClose={() => setShowDocRulesESignModal(false)}
        onConfirm={handleDocRulesSave}
        actionTitle="Update Document Revision Integrity Rules"
        changes={docRulesSignatureChanges}
      />

      {signatureModal}
    </div>
  );
};
