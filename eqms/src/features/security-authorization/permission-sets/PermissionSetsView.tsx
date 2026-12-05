import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { downloadTableExport, type TableExportOptions } from '@/api/tableExport';
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Import, Plus, Search, Trash2, X, Check, MoreVertical, ChevronUp, ChevronDown } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DesktopSelectFilters } from '@/components/ui/filter/DesktopSelectFilters';
import { useBranding } from '@/components/branding/BrandLogo';
import { IconFilter2, IconInfoCircle, IconPencilMinus, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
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
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useDebounce } from "@/hooks/useDebounce";
import { useToast } from "@/components/ui/toast/Toast";
import { SectionLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { cn } from "@/components/ui/utils";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { settingsApi } from "@/api/settings";
import type { PermissionSetPayload, PermissionSetResponse } from "@/api/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { PermissionSetCloneModal } from "./PermissionSetCloneModal";
import { PermissionCatalogTab } from "./PermissionCatalogTab";
import { ROUTES } from "@/config/routes";
import { permissionSets as permissionSetsBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { formatDateTime } from "@/utils/format";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { moduleSelectOptions } from "@/utils/moduleDisplay";
import { tr } from "@/i18n";

const STATUS_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
];

const TYPE_OPTIONS: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "System", value: "SYSTEM" },
  { label: "Custom", value: "CUSTOM" },
];

export const PermissionSetsView: React.FC = () => {
  const { compactDesktopFilters = false } = useBranding();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useViewState<"sets" | "catalog">("PermissionSetsView.activeTab", "sets");
  const { showToast } = useToast();
  const { requestSignature, signatureModal } = useSecurityESign();
  const { hasPermissionAlias } = usePermissions();
  const canViewPermissionSets = hasPermissionAlias("security.permission_sets.view");
  const canManagePermissionSets = hasPermissionAlias("security.permission_sets.update");
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();

  const [sets, setSets] = useState<PermissionSetResponse[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<PermissionSetResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PermissionSetResponse | null>(null);

  // Server-side query state — every change triggers a refetch.
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") ?? "ALL");
  const [typeFilter, setTypeFilter] = useState(() => searchParams.get("type") ?? "ALL");
  const [moduleFilter, setModuleFilter] = useState(() => searchParams.get("module") ?? "ALL");
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get("category") ?? "ALL");
  const [createdFrom, setCreatedFrom] = useState(() => searchParams.get("createdFrom") ?? "");
  const [createdTo, setCreatedTo] = useState(() => searchParams.get("createdTo") ?? "");
  const [updatedFrom, setUpdatedFrom] = useState(() => searchParams.get("updatedFrom") ?? "");
  const [updatedTo, setUpdatedTo] = useState(() => searchParams.get("updatedTo") ?? "");
  const [sortKey, setSortKey] = useState<string>(() => searchParams.get("sortBy") ?? "name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">(() => (searchParams.get("sortDir") === "desc" ? "desc" : "asc"));
  const [currentPage, setCurrentPage] = useState(() => Math.max(1, Number(searchParams.get("page")) || 1));
  const [itemsPerPage, setItemsPerPage] = useState(() => Math.max(1, Number(searchParams.get("limit")) || 10));

  React.useLayoutEffect(() => {
    setSearch(searchParams.get("search") ?? "");
    setStatusFilter(searchParams.get("status") ?? "ALL");
    setTypeFilter(searchParams.get("type") ?? "ALL");
    setModuleFilter(searchParams.get("module") ?? "ALL");
    setCategoryFilter(searchParams.get("category") ?? "ALL");
    setCreatedFrom(searchParams.get("createdFrom") ?? "");
    setCreatedTo(searchParams.get("createdTo") ?? "");
    setUpdatedFrom(searchParams.get("updatedFrom") ?? "");
    setUpdatedTo(searchParams.get("updatedTo") ?? "");
    setSortKey(searchParams.get("sortBy") ?? "name");
    setSortDir(searchParams.get("sortDir") === "desc" ? "desc" : "asc");
    setCurrentPage(Math.max(1, Number(searchParams.get("page")) || 1));
    setItemsPerPage(Math.max(1, Number(searchParams.get("limit")) || 10));
  }, [searchParams]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (typeFilter !== "ALL") params.set("type", typeFilter);
    if (moduleFilter !== "ALL") params.set("module", moduleFilter);
    if (categoryFilter !== "ALL") params.set("category", categoryFilter);
    if (createdFrom) params.set("createdFrom", createdFrom);
    if (createdTo) params.set("createdTo", createdTo);
    if (updatedFrom) params.set("updatedFrom", updatedFrom);
    if (updatedTo) params.set("updatedTo", updatedTo);
    if (sortKey !== "name") params.set("sortBy", sortKey);
    if (sortDir !== "asc") params.set("sortDir", sortDir);
    if (currentPage > 1) params.set("page", String(currentPage));
    if (itemsPerPage !== 10) params.set("limit", String(itemsPerPage));
    if (params.toString() !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [search, debouncedSearch, statusFilter, typeFilter, moduleFilter, categoryFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, currentPage, itemsPerPage, searchParams, setSearchParams]);

  // Dropdown values come from the server.
  const [listOptions, setListOptions] = useState<Record<string, string[]>>({});

  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["status"]));
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setCurrentPage(1);
  };

  const load = useCallback(async () => {
    if (!canViewPermissionSets) {
      setSets([]);
      setLoading(false);
      setInitialLoaded(true);
      return;
    }
    setLoading(true);
    try {
      const res = await settingsApi.listPermissionSetsPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        type: typeFilter !== "ALL" ? typeFilter : undefined,
        module: moduleFilter !== "ALL" ? moduleFilter : undefined,
        category: categoryFilter !== "ALL" ? categoryFilter : undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        updatedFrom: updatedFrom || undefined,
        updatedTo: updatedTo || undefined,
        sortBy: sortKey,
        sortDir,
      });
      setSets(res.data ?? []);
      setTotalItems(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.totalPages ?? 1);
    } catch {
      showToast({ type: "error", message: tr("Failed to load permission sets") });
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [canViewPermissionSets, currentPage, itemsPerPage, debouncedSearch, statusFilter, typeFilter, moduleFilter, categoryFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, showToast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!canViewPermissionSets) return;
    settingsApi.getPermissionSetListOptions()
      .then(setListOptions)
      .catch(() => setListOptions({}));
  }, [canViewPermissionSets]);

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moduleOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...moduleSelectOptions(listOptions.modules ?? []),
  ];
  const categoryOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...(listOptions.categories ?? []).map((c) => ({ label: c, value: c })),
  ];

  const hasFilters = !!search || statusFilter !== "ALL" || typeFilter !== "ALL" || moduleFilter !== "ALL" || categoryFilter !== "ALL"
    || !!createdFrom || !!createdTo || !!updatedFrom || !!updatedTo;

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setTypeFilter("ALL");
    setModuleFilter("ALL");
    setCategoryFilter("ALL");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCurrentPage(1);
  };

  const handleDelete = async (ps: PermissionSetResponse) => {
    if (ps.system) {
      showToast({ type: "error", message: tr("System permission sets cannot be deleted") });
      return;
    }
    const sig = await requestSignature(`Delete Permission Set "${ps.name}"`, "Permission Set Change");
    if (!sig) return;
    try {
      await settingsApi.deletePermissionSet(ps.id, sig);
      showToast({ type: "success", message: "Permission set deleted" });
      setDeleteTarget(null);
      void load();
    } catch (error: any) {
      showToast({ type: "error", message: error?.response?.data?.message ?? "Delete failed" });
    }
  };

  const handleDeactivate = async (ps: PermissionSetResponse) => {
    const sig = await requestSignature(`${ps.active ? tr("Deactivate") : "Activate"} Permission Set "${ps.name}"`, "Permission Set Change");
    if (!sig) return;
    try {
      await settingsApi.updatePermissionSet(ps.id, {
        name: ps.name,
        description: ps.description ?? undefined,
        active: !ps.active,
        permissionCodes: ps.permissionCodes,
      }, sig);
      showToast({ type: "success", message: `Permission set ${ps.active ? "deactivated" : "activated"}` });
      void load();
    } catch {
      showToast({ type: "error", message: tr("Failed to update status") });
    }
  };

  const [isExportOpen, setIsExportOpen] = useState(false);
  const handleExport = async (options: TableExportOptions) => {
    try {
      await downloadTableExport('permission-sets', {
        search: debouncedSearch || undefined, status: statusFilter === 'ALL' ? undefined : statusFilter,
        type: typeFilter === 'ALL' ? undefined : typeFilter, module: moduleFilter === 'ALL' ? undefined : moduleFilter,
        category: categoryFilter === 'ALL' ? undefined : categoryFilter,
        createdFrom: createdFrom || undefined, createdTo: createdTo || undefined,
        updatedFrom: updatedFrom || undefined, updatedTo: updatedTo || undefined,
        sortBy: sortKey, sortDir,
      }, options);
    } catch {
      showToast({ type: "error", message: tr("Export failed") });
    }
  };

  const handleImportClick = () => importInputRef.current?.click();

  const handleActionMenuToggle = (id: string, event: React.MouseEvent<HTMLButtonElement>) => {
    toggle(id, event);
  };

  const handleImport = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Array<Partial<PermissionSetPayload> & { active?: boolean }>;
      if (!Array.isArray(parsed)) throw new Error("Import file must contain an array");
      for (const item of parsed) {
        if (!item?.name) continue;
        await settingsApi.createPermissionSet({
          name: String(item.name),
          code: item.code || undefined,
          description: item.description || undefined,
          active: item.active ?? true,
          permissionCodes: Array.isArray(item.permissionCodes) ? item.permissionCodes : [],
        });
      }
      showToast({ type: "success", message: "Permission sets imported" });
      void load();
    } catch (error: any) {
      showToast({ type: "error", message: error?.message ?? "Import failed" });
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const getOptionClassName = (isActive: boolean) =>
    cn(
      "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
      isActive
        ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm shadow-emerald-100/50"
        : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-200"
    );

  const isInitialLoading = loading && !initialLoaded;
  const isTableLoading = loading && initialLoaded;

  type SetRow = (typeof sets)[number];
  const setColumns: DataTableColumn<SetRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell33, cell: (_ps, index) => (currentPage - 1) * itemsPerPage + index + 1 },
    {
      id: "name",
      header: "Name",
      label: "Name",
      sort: { direction: sortKey === "name" ? sortDir : undefined, onSort: () => handleSort("name") },
      cell: (ps) => (
        <>
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <span>{ps.name}</span>
            {ps.testData && <Badge color="amber" size="xs">{tr("Test")}</Badge>}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">{ps.code}</div>
        </>
      ),
    },
    { id: "description", header: "Description", label: "Description", cell: (ps) => <p className="line-clamp-2">{ps.description || "—"}</p> },
    { id: "moduleCount", header: "Modules", label: "Modules", sort: { direction: sortKey === "moduleCount" ? sortDir : undefined, onSort: () => handleSort("moduleCount") }, cell: (ps) => ps.modules?.length ?? 0 },
    { id: "permissionCount", header: "Permissions", label: "Permissions", sort: { direction: sortKey === "permissionCount" ? sortDir : undefined, onSort: () => handleSort("permissionCount") }, cell: (ps) => ps.permissionCount },
    { id: "category", header: "Category", label: "Category", cell: (ps) => ps.category ?? "—" },
    { id: "status", header: "Status", label: "Status", sort: { direction: sortKey === "status" ? sortDir : undefined, onSort: () => handleSort("status") }, cell: (ps) => <Badge color={flagColor(ps.active)} size="sm">{ps.active ? "Active" : "Inactive"}</Badge> },
    { id: "type", header: "Type", label: "Type", sort: { direction: sortKey === "type" ? sortDir : undefined, onSort: () => handleSort("type") }, cell: (ps) => <Badge color={ps.system ? "blue" : "slate"} size="sm">{ps.system ? "System" : "Custom"}</Badge> },
    { id: "createdAt", header: tr("Created Date"), label: tr("Created Date"), sort: { direction: sortKey === "createdAt" ? sortDir : undefined, onSort: () => handleSort("createdAt") }, cell: (ps) => formatDateTime(ps.createdAt) },
    { id: "updatedAt", header: tr("Last Updated"), label: tr("Last Updated"), sort: { direction: sortKey === "updatedAt" ? sortDir : undefined, onSort: () => handleSort("updatedAt") }, cell: (ps) => formatDateTime(ps.updatedAt) },
  ];
  const setAction: DataTableAction<SetRow> = {
    header: "Action",
    cell: (ps) => {
      const capabilities = ps.capabilities;
      const can = (action: string) => Boolean(capabilities?.actions?.[action]?.allowed);
      const reason = (action: string) => capabilities?.actions?.[action]?.reason || "Action is not currently allowed";
      const loaded = Boolean(capabilities);
      return (
        <>
          <button
            ref={getRef(ps.id)}
            onClick={(e) => handleActionMenuToggle(ps.id, e)}
            className="inline-flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label={tr("More actions")}
          >
            <MoreVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
          </button>
          <PortalDropdownMenu isOpen={openId === ps.id} onClose={close} position={position}>
            <div className="py-1">
              <DropdownMenuItem icon={<IconInfoCircle className="h-4 w-4" />} onClick={() => { navigate(`${ROUTES.SECURITY.PERMISSION_SETS}/${ps.id}`); close(); }}>
                {tr("View Detail")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon={<IconPencilMinus className="h-4 w-4" />}
                disabled={!loaded || !can("edit")}
                title={loaded && !can("edit") ? reason("edit") : undefined}
                onClick={() => { navigate(`${ROUTES.SECURITY.PERMISSION_SETS}/${ps.id}/edit`); close(); }}
              >
                {tr("Edit Shared Permission")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon={<Copy className="h-4 w-4" />}
                disabled={!loaded || !can("clone")}
                title={loaded && !can("clone") ? reason("clone") : undefined}
                onClick={() => { setCloneTarget(ps); close(); }}
              >
                {tr("Clone")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon={ps.active ? <IconToggleLeft className="h-4 w-4" /> : <IconToggleRight className="h-4 w-4" />}
                disabled={!loaded || !can("toggleStatus")}
                title={loaded && !can("toggleStatus") ? reason("toggleStatus") : undefined}
                onClick={() => { void handleDeactivate(ps); close(); }}
              >
                {ps.active ? tr("Deactivate") : "Activate"}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon={<Trash2 className="h-4 w-4" />}
                disabled={!loaded || !can("delete")}
                title={loaded && !can("delete") ? reason("delete") : undefined}
                onClick={() => { setDeleteTarget(ps); close(); }}
              >
                {tr("Delete")}
              </DropdownMenuItem>
            </div>
          </PortalDropdownMenu>
        </>
      );
    },
  };
  const { layout: setLayout, control: setControl } = useCustomColumnLayout("permission-sets.list", setColumns, setAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      {isInitialLoading && <FullPageLoading text="Loading permission sets..." />}

      <TableExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        dataset="permission-sets"
        title={tr("Permission Sets")}
        totalRecords={totalItems}
        onExport={handleExport}
      />

      <PageHeader
        title={tr("Shared Permission Sets")}
        breadcrumbItems={permissionSetsBreadcrumb()}
        actions={
          activeTab === "sets" ? (
            <>
              {canManagePermissionSets && (
                <Button variant="outline" size="sm" onClick={handleImportClick} className="whitespace-nowrap gap-2">
                  <Import className="h-4 w-4" />
                  {tr("Import")}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setIsExportOpen(true)} className="whitespace-nowrap gap-2">
                <Download className="h-4 w-4" />
                {tr("Export")}
              </Button>
              {canManagePermissionSets && (
                <Button size="sm" onClick={() => navigate(`${ROUTES.SECURITY.PERMISSION_SETS}/new`)} className="whitespace-nowrap gap-2">
                  <Plus className="h-4 w-4" />
                  {tr("New Shared Permission Set")}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <input
        ref={importInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => void handleImport(e.target.files?.[0] ?? null)}
      />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden">
        <TabNav
          tabs={[{ id: "sets", label: tr("Permission Sets") }, { id: "catalog", label: tr("Browse Catalog") }] satisfies TabItem[]}
          activeTab={activeTab}
          onChange={(tab) => setActiveTab(tab as "sets" | "catalog")}
          variant="underline"
        />
        <div className="p-4 md:p-5 flex flex-col">
          {activeTab === "catalog" && <PermissionCatalogTab />}
          {activeTab === "sets" && (
            <>
      {!canViewPermissionSets ? (
        <TableEmptyState title={tr("Permission denied")} description={tr("You do not have permission to view permission sets.")} />
      ) : (
        <div className="flex-1 flex flex-col">

          {/* Mobile: search + filter button */}
          <div className="flex md:hidden flex-col gap-1.5 w-full mb-4">
            <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tr("Search")}</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={tr("Search permission sets...")}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  className="block w-full pl-10 pr-9 h-10 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
                />
                {search && (
                  <button onClick={() => { setSearch(""); setCurrentPage(1); }} className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400">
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

          {/* Desktop: labeled filter grid */}
          {compactDesktopFilters && <DesktopSelectFilters
            search={<input aria-label={tr("Search permission sets")} value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} placeholder={tr("Search by name, description or code...")} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />}
            filters={[
              { id: 'status', label: 'Status', value: statusFilter, defaultValue: 'ALL', options: STATUS_OPTIONS, onChange: setStatusFilter },
              { id: 'type', label: 'Type', value: typeFilter, defaultValue: 'ALL', options: TYPE_OPTIONS, onChange: setTypeFilter },
              { id: 'module', label: 'Module', value: moduleFilter, defaultValue: 'ALL', options: moduleOptions, onChange: setModuleFilter },
              { id: 'category', label: 'Category', value: categoryFilter, defaultValue: 'ALL', options: categoryOptions, onChange: setCategoryFilter },
            ]}
            dates={[
              { id: 'created', label: tr('Created Date Range'), from: createdFrom, to: createdTo, onFromChange: setCreatedFrom, onToChange: setCreatedTo },
              { id: 'updated', label: tr('Last Updated Range'), from: updatedFrom, to: updatedTo, onFromChange: setUpdatedFrom, onToChange: setUpdatedTo },
            ]} onApplied={() => setCurrentPage(1)} />}
          <div className={cn("hidden md:grid md:grid-cols-3 gap-4 items-end pb-4 md:pb-5", compactDesktopFilters && "md:!hidden")}>
            <div className="w-full">
              <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={tr("Search by name, description or code...")}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  className="block w-full pl-10 pr-3 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
                />
              </div>
            </div>
            <div className="w-full">
              <Select label={tr("Status")} value={statusFilter} onChange={(v) => { setStatusFilter(String(v)); setCurrentPage(1); }} options={STATUS_OPTIONS} placeholder={tr("Select status")} />
            </div>
            <div className="w-full">
              <Select label={tr("Type")} value={typeFilter} onChange={(v) => { setTypeFilter(String(v)); setCurrentPage(1); }} options={TYPE_OPTIONS} placeholder={tr("Select type")} />
            </div>
            <div className="w-full">
              <Select label={tr("Module")} value={moduleFilter} onChange={(v) => { setModuleFilter(String(v)); setCurrentPage(1); }} options={moduleOptions} placeholder={tr("Select module")} searchPlaceholder={tr("Search module...")} />
            </div>
            <div className="w-full">
              <Select label={tr("Category")} value={categoryFilter} onChange={(v) => { setCategoryFilter(String(v)); setCurrentPage(1); }} options={categoryOptions} placeholder={tr("Select category")} />
            </div>
            <div className="w-full">
              <DateRangePicker
                label={tr("Created Date Range")}
                startDate={createdFrom}
                endDate={createdTo}
                onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }}
                onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }}
                placeholder={tr("Select created date range")}
                autoApply
              />
            </div>
            <div className="w-full">
              <DateRangePicker
                label={tr("Last Updated Range")}
                startDate={updatedFrom}
                endDate={updatedTo}
                onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }}
                onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }}
                placeholder={tr("Select last updated range")}
                autoApply
              />
            </div>
            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
              {setControl}
            </div>
          </div>

          {/* Table */}
          <div className="flex-1 flex flex-col relative">
            {isTableLoading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center transition-all duration-300 rounded-xl">
                <SectionLoading text="Searching..." minHeight="150px" />
              </div>
            )}

            <DataTable
              rows={sets}
              getRowKey={(ps) => ps.id}
              columns={setLayout.columns}
              columnLayout={setLayout}
              action={setAction}
              scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
              scrollProps={dragEvents}
              isDragging={isDragging}
              onRowClick={(ps) => navigate(`${ROUTES.SECURITY.PERMISSION_SETS}/${ps.id}`)}
              emptyState={
                <TableEmptyState
                  title={tr("No Shared Permission Sets Found")}
                  description={tr("We couldn't find any shared permission sets matching your filters. Try adjusting your search criteria.")}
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
                      isLoading={isTableLoading}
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
      )}

      {/* Mobile filter drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem label={tr("Status")} isExpanded={expandedSections.has("status")} onToggle={() => toggleSection("status")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {STATUS_OPTIONS.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setStatusFilter(String(opt.value)); setCurrentPage(1); }} className={getOptionClassName(statusFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem label={tr("Type")} isExpanded={expandedSections.has("type")} onToggle={() => toggleSection("type")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {TYPE_OPTIONS.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setTypeFilter(String(opt.value)); setCurrentPage(1); }} className={getOptionClassName(typeFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {typeFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem label={tr("Module")} isExpanded={expandedSections.has("module")} onToggle={() => toggleSection("module")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {moduleOptions.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setModuleFilter(String(opt.value)); setCurrentPage(1); }} className={getOptionClassName(moduleFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {moduleFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem label={tr("Category")} isExpanded={expandedSections.has("category")} onToggle={() => toggleSection("category")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {categoryOptions.map((opt) => (
              <button key={String(opt.value)} onClick={() => { setCategoryFilter(String(opt.value)); setCurrentPage(1); }} className={getOptionClassName(categoryFilter === opt.value)}>
                <span className="text-xs">{optionText(opt)}</span>
                {categoryFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem label={tr("Created Date Range")} isExpanded={expandedSections.has("created")} onToggle={() => toggleSection("created")}>
          <div className="pt-2 pb-4">
            <DateRangePicker
              label={tr("Created Date Range")}
              startDate={createdFrom}
              endDate={createdTo}
              onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }}
              onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }}
              placeholder={tr("Select created date range")}
              autoApply
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem label={tr("Last Updated Range")} isExpanded={expandedSections.has("updated")} onToggle={() => toggleSection("updated")}>
          <div className="pt-2 pb-4">
            <DateRangePicker
              label={tr("Last Updated Range")}
              startDate={updatedFrom}
              endDate={updatedTo}
              onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }}
              onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }}
              placeholder={tr("Select last updated range")}
              autoApply
            />
          </div>
        </FilterAccordionItem>
      </FilterDrawer>

      {cloneTarget && (
        <PermissionSetCloneModal
          isOpen
          source={cloneTarget}
          onClose={() => setCloneTarget(null)}
          onCloned={() => { setCloneTarget(null); void load(); }}
        />
      )}

      <AlertModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget)}
        type="warning"
        title={tr("Delete Permission Set")}
        description={deleteTarget ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.` : ""}
        confirmText="Delete"
        cancelText="Cancel"
        showCancel
      />
      {signatureModal}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
