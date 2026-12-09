import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import React, { useCallback, useEffect, useState } from "react";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge/Badge";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useDebounce } from "@/hooks/useDebounce";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { cn } from "@/components/ui/utils";
import { settingsApi, type PermissionCatalogFlatItem, type PermissionLifecycleUsage } from "@/api/settings";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { moduleDisplayName, moduleSelectOptions } from "@/utils/moduleDisplay";
import { statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr, trFormat } from "@/i18n";

type SortKey = "code" | "name" | "module" | "groupName";

const TABLE_COLS: { id: SortKey | "no" | "audit" | "lifecycle" | "description"; label: string; sortable: boolean }[] = [
  { id: "no", label: "No.", sortable: false },
  { id: "code", label: "Code", sortable: true },
  { id: "name", label: "Name", sortable: true },
  { id: "module", label: "Module", sortable: true },
  { id: "groupName", label: "Group", sortable: true },
  { id: "audit", label: "Audit", sortable: false },
  { id: "lifecycle", label: "Lifecycle", sortable: false },
  { id: "description", label: "Description", sortable: false },
];

const formatLifecycleState = (u: PermissionLifecycleUsage) =>
  `${u.objectTypeLabel} · ${u.fromStatus ? statusText(u.fromStatusLabel, u.fromStatus) : "Any state"}`;
// Includes the action -- two entries can share the same object type + status (e.g. distributing a
// single Controlled Copy vs. a Controlled Copy Batch both apply "Ready for Distribution"), so the
// action is what tells them apart and must be visible wherever more than one entry is listed together.
const formatLifecycleUsage = (u: PermissionLifecycleUsage) =>
  `${formatLifecycleState(u)} (${u.actionLabel})`;

const thBase =
  "sticky top-0 z-20 bg-slate-50 py-3 px-4 text-left text-2xs md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b-2 border-slate-200 whitespace-nowrap transition-colors group";

/**
 * Server-driven browse of the seeded permission catalog: search/module filter/sort/pagination
 * all resolved by the backend (GET /security/permissions/catalog/paged), matching the pattern
 * used by the other list screens in this feature (PermissionSetsView).
 * No permission creation here -- new permissions require a migration + code review.
 */
export const PermissionCatalogTab: React.FC = () => {
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { openId: openLifecycleId, position: lifecyclePosition, getRef: getLifecycleRef, toggle: toggleLifecycle, close: closeLifecycle } = usePortalDropdown();

  const [items, setItems] = useState<PermissionCatalogFlatItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useViewState("PermissionCatalogTab.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [moduleFilter, setModuleFilter] = useViewState("PermissionCatalogTab.moduleFilter", "ALL");
  const [moduleOptions, setModuleOptions] = useState<SelectOption[]>([{ label: "All", value: "ALL" }]);

  const [sortConfig, setSortConfig] = useViewState<{ key: SortKey; direction: "asc" | "desc" }>("PermissionCatalogTab.sortConfig", { key: "code", direction: "asc" });
  const [currentPage, setCurrentPage] = useViewState("PermissionCatalogTab.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("PermissionCatalogTab.itemsPerPage", 10);

  // Module filter options come from the full (unfiltered) catalog once -- cheap, one-time lookup,
  // independent of the paginated table data below.
  useEffect(() => {
    settingsApi.getPermissionCatalog().then((groups) => {
      const modules = new Set<string>();
      groups.forEach((g) => g.permissions.forEach((p) => p.module && modules.add(p.module)));
      setModuleOptions([{ label: "All", value: "ALL" }, ...moduleSelectOptions(Array.from(modules))]);
    }).catch(() => setModuleOptions([{ label: "All", value: "ALL" }]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await settingsApi.getPermissionCatalogPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        module: moduleFilter !== "ALL" ? moduleFilter : undefined,
        sortBy: sortConfig.key,
        sortDir: sortConfig.direction,
      });
      setItems(result.data);
      setTotalItems(result.pagination.total);
      setTotalPages(result.pagination.totalPages || 1);
    } catch {
      setError("Failed to load permission catalog.");
    } finally {
      setLoading(false);
    }
  }, [currentPage, itemsPerPage, debouncedSearch, moduleFilter, sortConfig]);

  useEffect(() => { void load(); }, [load]);
  useViewFilterChange(() => { setCurrentPage(1); }, [debouncedSearch, moduleFilter]);

  const handleSort = (key: SortKey) => {
    setSortConfig((prev) => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));
    setCurrentPage(1);
  };

  const hasFilters = !!search || moduleFilter !== "ALL";
  const clearFilters = () => { setSearch(""); setModuleFilter("ALL"); setCurrentPage(1); };

  const isInitialLoading = loading && items.length === 0;
  const isTableLoading = loading && items.length > 0;

  type CatalogRow = (typeof items)[number];
  const catalogColumns: DataTableColumn<CatalogRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: "w-14 text-center", cellClassName: "text-center text-slate-500", cell: (_p, idx) => (currentPage - 1) * itemsPerPage + idx + 1 },
    { id: "code", header: "Code", label: "Code", sort: { direction: sortConfig.key === "code" ? sortConfig.direction : undefined, onSort: () => handleSort("code") }, cellClassName: "font-medium text-slate-800", cell: (p) => p.code },
    { id: "name", header: "Name", label: "Name", sort: { direction: sortConfig.key === "name" ? sortConfig.direction : undefined, onSort: () => handleSort("name") }, cell: (p) => tr(p.name) },
    { id: "module", header: "Module", label: "Module", sort: { direction: sortConfig.key === "module" ? sortConfig.direction : undefined, onSort: () => handleSort("module") }, cell: (p) => <Badge semantic="info" size="sm">{tr(moduleDisplayName(p.module))}</Badge> },
    { id: "groupName", header: "Group", label: "Group", sort: { direction: sortConfig.key === "groupName" ? sortConfig.direction : undefined, onSort: () => handleSort("groupName") }, cell: (p) => (p.groupName ? tr(p.groupName) : p.groupName) },
    {
      id: "audit",
      header: "Audit",
      label: "Audit",
      cell: (p) => (p.requiresAudit ? <Badge semantic="warning" size="sm">{tr("Audited")}</Badge> : <span className="text-sm text-slate-300">—</span>),
    },
    {
      id: "lifecycle",
      header: "Lifecycle",
      label: "Lifecycle",
      cell: (p) =>
        p.lifecycleUsages && p.lifecycleUsages.length > 0 ? (
          <span className="inline-flex items-center gap-1">
            <Badge semantic="info" size="sm" title={formatLifecycleUsage(p.lifecycleUsages[0])}>
              {formatLifecycleState(p.lifecycleUsages[0])}
            </Badge>
            {p.lifecycleUsages.length > 1 && (
              <button
                ref={getLifecycleRef(p.code)}
                type="button"
                onClick={(e) => toggleLifecycle(p.code, e, { menuHeight: Math.min(40 + p.lifecycleUsages!.length * 24, 280), menuWidth: 260 })}
                className="text-2xs text-slate-400 hover:text-emerald-600 hover:underline transition-colors"
              >
                {trFormat("+{count} more", { count: p.lifecycleUsages.length - 1 })}
              </button>
            )}
          </span>
        ) : (
          <span className="text-sm text-slate-300">—</span>
        ),
    },
    { id: "description", header: "Description", label: "Description", cell: (p) => (p.description ? tr(p.description) : "—") },
  ];
  const { layout: catalogLayout, control: catalogControl } = useCustomColumnLayout("permission-sets.catalog", catalogColumns);

  return (
    <div className="flex flex-col flex-1">
      <p className="text-xs sm:text-sm text-slate-500 max-w-3xl mb-4 md:mb-5">
        {tr("Seed-managed catalog — every permission grants exactly one action type. New permissions require a migration and code review; there is no \"create permission\" action here.")}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5">
        <div className="w-full">
          <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block transition-colors capitalize">{tr("Search")}</label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none transition-colors">
              <Search className="h-4 w-4 text-slate-400 transition-colors" />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Search code, name, description...")}
              className="block w-full pl-10 pr-10 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-all placeholder:text-slate-400"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <Select label={tr("Module")} value={moduleFilter} onChange={setModuleFilter} options={moduleOptions} />
        <div className="filter-actions flex items-end gap-2">
          <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
          {catalogControl}
        </div>
      </div>

      <div className="flex-1 flex flex-col relative">
        {isInitialLoading ? (
          <div className="py-12"><SectionLoading minHeight="150px" /></div>
        ) : (
          <>
            {isTableLoading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                <SectionLoading text="Searching..." minHeight="150px" />
              </div>
            )}
            <div className="flex flex-col flex-1">
              <DataTable
                rows={items}
                getRowKey={(p) => p.code}
                columns={catalogLayout.columns}
                columnLayout={catalogLayout}
                scrollerRef={scrollerRef as React.RefObject<HTMLDivElement>}
                scrollProps={dragEvents}
                isDragging={isDragging}
                emptyState={
                  error ? (
                    <TableEmptyState title={tr("Failed to Load")} description={error} />
                  ) : (
                    <TableEmptyState
                      title={tr("No Permissions Found")}
                      description={hasFilters ? tr("Try adjusting your search or filters.") : "No permissions match this filter."}
                    />
                  )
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
                        onItemsPerPageChange={(n) => { setItemsPerPage(n); setCurrentPage(1); }}
                        itemsPerPageOptions={[10, 20, 50]}
                      />
                    </div>
                  ) : undefined
                }
              />
            </div>
          </>
        )}
      </div>

      <PortalDropdownMenu isOpen={!!openLifecycleId} onClose={closeLifecycle} position={lifecyclePosition}>
        <div className="max-h-[280px] w-[260px] overflow-y-auto py-1.5">
          {(items.find((p) => p.code === openLifecycleId)?.lifecycleUsages ?? []).map((usage: PermissionLifecycleUsage, i: number) => (
            <div key={i} className="px-3 py-1.5 text-xs text-slate-600">
              {formatLifecycleUsage(usage)}
            </div>
          ))}
        </div>
      </PortalDropdownMenu>
    </div>
  );
};
