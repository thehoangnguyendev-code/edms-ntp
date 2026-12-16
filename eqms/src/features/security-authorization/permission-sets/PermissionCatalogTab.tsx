import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import React, { useCallback, useEffect, useState } from "react";
import { Popover } from "@/components/ui/popover";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge/Badge";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useDebounce } from "@/hooks/useDebounce";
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

  const [items, setItems] = useState<PermissionCatalogFlatItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useViewState("PermissionCatalogTab.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [moduleFilter, setModuleFilter] = useViewState("PermissionCatalogTab.module", "");
  const [moduleOptions, setModuleOptions] = useState<ReportSelectFilter["options"]>([{ label: "All", value: "" }]);

  const [groupFilter, setGroupFilter] = useViewState("PermissionCatalogTab.group", "");
  const [groups, setGroups] = useState<string[]>([]);
  const [sortConfig, setSortConfig] = useViewState<{ key: SortKey; direction: "asc" | "desc" }>("PermissionCatalogTab.sortConfig", { key: "code", direction: "asc" });
  const [currentPage, setCurrentPage] = useViewState("PermissionCatalogTab.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("PermissionCatalogTab.itemsPerPage", 10);

  // Module filter options come from the full (unfiltered) catalog once -- cheap, one-time lookup,
  // independent of the paginated table data below.
  useEffect(() => {
    settingsApi.getPermissionCatalog().then((groups) => {
      const modules = new Set<string>();
      groups.forEach((g) => g.permissions.forEach((p) => p.module && modules.add(p.module)));
      setModuleOptions([{ label: "All", value: "" }, ...moduleSelectOptions(Array.from(modules))]);
    }).catch(() => setModuleOptions([{ label: "All", value: "" }]));
  }, []);

  // the groups offered are those of the chosen module; with every module there is nothing to narrow
  useEffect(() => {
    setGroups([]);
    if (!moduleFilter) return;
    let active = true;
    settingsApi.getPermissionGroups(moduleFilter)
      .then((result) => { if (active) setGroups(result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [moduleFilter]);
  const filters: ReportSelectFilter[] = [
    { id: "module", label: tr("Module"), value: moduleFilter, options: moduleOptions, onChange: (value) => { setModuleFilter(value); setGroupFilter(""); } },
    { id: "group", label: tr("Group"), value: groupFilter, options: [{ label: "All", value: "" }, ...groups.map((g) => ({ label: g, value: g }))], disabled: !moduleFilter, onChange: setGroupFilter },
  ];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await settingsApi.getPermissionCatalogPaged({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        module: moduleFilter || undefined,
        group: (moduleFilter && groupFilter) || undefined,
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
  }, [currentPage, itemsPerPage, debouncedSearch, moduleFilter, groupFilter, sortConfig]);

  useEffect(() => { void load(); }, [load]);
  useViewFilterChange(() => { setCurrentPage(1); }, [debouncedSearch, moduleFilter, groupFilter]);

  const handleSort = (key: SortKey) => {
    setSortConfig((prev) => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));
    setCurrentPage(1);
  };

  const hasFilters = !!search || !!moduleFilter || !!groupFilter;
  const clearFilters = () => { setSearch(""); setModuleFilter(""); setGroupFilter(""); setCurrentPage(1); };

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
              <Popover
                title={tr("Lifecycle")}
                triggerAriaLabel={trFormat("+{count} more", { count: p.lifecycleUsages.length - 1 })}
                trigger={<span className="text-2xs">{trFormat("+{count} more", { count: p.lifecycleUsages.length - 1 })}</span>}
                triggerClassName="text-slate-400 hover:text-emerald-600 hover:underline"
                contentClassName="w-[260px]"
                content={
                  <ul className="max-h-[240px] space-y-2 overflow-y-auto">
                    {p.lifecycleUsages.map((usage, i) => <li key={i}>{formatLifecycleUsage(usage)}</li>)}
                  </ul>
                }
              />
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

      <ReportListToolbar
        framed={false}
        flush
        bare
        searchPlaceholder={tr("Search code, name, description...")}
        search={search}
        onSearch={setSearch}
        filters={filters}
        hasActiveFilters={hasFilters}
        onClear={clearFilters}
        customControl={catalogControl}
      >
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
            <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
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

      </ReportListToolbar>
    </div>
  );
};
