import { trFormat as __ariaTrFormat } from "@/i18n";
import { useCallback, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useServerTable } from "@/features/settings/shared/hooks/useServerTable";
import { trainingFollowUpApi, type TrainingImpactPosition } from "@/services/api/trainingActivities";
import { tr } from "@/i18n";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

/**
 * The Work Positions of the department that the assessment of a document can name, as a table: a search box above (name or code), sortable headers, paging and drag-to-scroll, all
 * answered by the server. The choice is kept across pages and searches: only the ids are held here, and the header box selects or clears every row that matches the search, on all the pages.
 */
export function ImpactPositionsTable({ lineId, selected, onChange }: { lineId: string; selected: string[]; onChange: (ids: string[]) => void }) {
  const drag = useTableDragScroll();
  const fetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingFollowUpApi.impactPositions(lineId, params), [lineId]);
  const table = useServerTable<TrainingImpactPosition>({ fetcher, defaultSortBy: "name", initialItemsPerPage: 10, syncToUrl: false });
  // Only the very first load shows the loading block; after that the rows stay (dimmed) while the next page, search or sort is fetched, so the modal does not jump.
  const loadedOnce = useRef(false);
  if (!table.isLoading) loadedOnce.current = true;
  const refreshing = table.isLoading && loadedOnce.current;
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });
  const chosen = new Set(selected);
  const shown = table.items.map((p) => p.id);
  // The header box acts on every Work Position that matches the search, not only on the page shown: their ids are read from the server (100 at a time) when the box is ticked.
  const [matching, setMatching] = useState<{ search: string; ids: string[] }>();
  const [selectingAll, setSelectingAll] = useState(false);
  const known = matching && matching.search === table.searchQuery ? matching.ids : undefined;
  const allSelected = known ? known.length > 0 && known.every((id) => chosen.has(id)) : table.totalItems > 0 && table.totalItems === shown.length && shown.every((id) => chosen.has(id));
  const toggle = (id: string, on: boolean) => onChange(on ? [...selected, id] : selected.filter((x) => x !== id));
  const toggleAll = async () => {
    if (selectingAll) return;
    setSelectingAll(true);
    try {
      let ids = known;
      if (!ids) {
        ids = [];
        for (let page = 1, pages = 1; page <= pages; page++) {
          const result = await trainingFollowUpApi.impactPositions(lineId, { search: table.searchQuery || undefined, page, limit: 100, sortBy: "name", sortDirection: "asc" });
          ids.push(...result.data.map((p) => p.id));
          pages = result.pagination.totalPages;
        }
        setMatching({ search: table.searchQuery, ids });
      }
      const all = new Set(ids);
      onChange(allSelected ? selected.filter((id) => !all.has(id)) : [...selected, ...ids.filter((id) => !chosen.has(id))]);
    } finally {
      setSelectingAll(false);
    }
  };

  // The rows of a page, a search or a sort fade in one after another; the rows already shown while the next ones are fetched are not touched.
  const tableBox = useRef<HTMLDivElement>(null);
  const rowsKey = table.items.map((p) => p.id).join("|");
  useGSAP(() => {
    if (!rowsKey || refreshing || prefersReducedMotion()) return;
    const rows = tableBox.current?.querySelectorAll<HTMLElement>("tbody tr");
    if (!rows || rows.length === 0) return;
    gsap.fromTo(rows, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.32, stagger: 0.045, ease: "power2.out", clearProps: "opacity,transform" });
  }, { scope: tableBox, dependencies: [rowsKey, refreshing] });

  // On a phone the rows sit closer: less padding, and the checkbox has no 40px touch box of its own (the whole row is still easy to hit).
  const tight = "!py-1.5 md:!py-3";
  const tightHead = "!py-1.5 md:!py-3";
  const columns: DataTableColumn<TrainingImpactPosition>[] = [
    { id: "rowNo", header: "No.", locked: true, headerClassName: tightHead, cellClassName: tight, cell: (_p, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "name", header: tr("Work Position"), sort: sorted("name"), headerClassName: tightHead, cellClassName: tight, cell: (p) => <span className="font-medium text-slate-900">{p.name}</span> },
    { id: "code", header: "Code", sort: sorted("code"), headerClassName: tightHead, cellClassName: tight, cell: (p) => p.code || "—" },
    { id: "inMatrix", header: tr("In The Matrix"), sort: sorted("inMatrix"), headerClassName: tightHead, cellClassName: tight, cell: (p) => (p.inMatrix ? <Badge color="emerald">{tr("Yes")}</Badge> : <Badge color="slate">{tr("No")}</Badge>) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-56 flex-1">
          <FilterSearchInput aria-label={tr("Search Work Positions")} value={table.searchQuery} onChange={(value) => { table.setSearchQuery(value); table.setCurrentPage(1); }} placeholder={tr("Search name or code…")} />
        </div>
        <span className="text-xs text-slate-600" role="status">{selected.length} {tr("selected")}</span>
        {selected.length > 0 && <Button size="sm" variant="outline-emerald" onClick={() => onChange([])}>{tr("Clear Selection")}</Button>}
      </div>
      <div ref={tableBox} className={refreshing ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"} aria-busy={refreshing}>
      <DataTable
        rows={table.items} getRowKey={(p) => p.id} isLoading={table.isLoading && !refreshing}
        columns={columns}
        selection={{
          visible: true,
          cellClassName: tight,
          headerClassName: tightHead,
          header: <Checkbox className="min-h-0" checked={allSelected} disabled={selectingAll} onChange={() => void toggleAll()} aria-label={tr("Select all the Work Positions")} />,
          cell: (p) => <Checkbox className="min-h-0" checked={chosen.has(p.id)} onChange={(on) => toggle(p.id, Boolean(on))} aria-label={__ariaTrFormat("Select {v1}", { v1: p.name })} />,
        }}
        emptyState={<TableEmptyState title={table.searchQuery ? "No Work Position matches" : tr("No Work Position")} description={table.searchQuery ? tr("Change the search.") : "The department has no Work Position."} />}
        scrollerRef={drag.scrollerRef} scrollProps={drag.dragEvents} isDragging={drag.isDragging}
        pagination={table.totalItems > 0 ? <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} itemsPerPageOptions={[10]} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} /> : undefined}
      />
      </div>
    </div>
  );
}
