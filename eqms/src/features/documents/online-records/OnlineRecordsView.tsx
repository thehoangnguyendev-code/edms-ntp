import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { FileText, MoreVertical, Search } from "lucide-react";
import { IconChecks, IconFilter2, IconInfoCircle, IconPencilMinus } from "@tabler/icons-react";
import { ROUTES } from "@/config/routes";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { FullPageLoading, SectionLoading } from "@/components/ui/loading/Loading";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { FilterDrawer } from "@/components/ui/filter/FilterDrawer";
import { rangeSummary, selectionSummary } from "@/components/ui/filter/filterSummary";
import { ConfiguredDesktopFilters } from "@/components/ui/filter/ConfiguredDesktopFilters";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { onlineRecords as onlineRecordsBreadcrumbs } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { useDebounce } from "@/hooks/useDebounce";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { formatDateTime } from "@/utils/format";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr, trFormat } from "@/i18n";
import { WaitingTabsFrame } from "@/components/ui/tabs/WaitingTabsFrame";
import { onlineRecordApi, onlineRecordError, STATUS_LABEL, type OnlineRecordFilterOptions, type OnlineRecordRow } from "./onlineRecordApi";
import { TableExportButton } from "@/components/ui/table/TableExportButton";

/** The emerald text of a cell that opens something: the record, the document. */
const LINK_CLASS = "text-left font-medium text-emerald-600 hover:text-emerald-700 hover:underline underline-offset-2 focus:outline-none focus-visible:underline";

type SortKey = "recordNo" | "name" | "documentNumber" | "documentType" | "department" | "approver" | "versionNo" | "updatedAt" | "status" | "revisionNumber" | "revisionStatus" | "lastUpdatedBy" | "lastUpdatedOn";

// the list opens on the records that are still used; the others are one choice away
const EMPTY = { status: "", myRole: "", usage: "IN_USE", documentTypeId: "", departmentId: "", approvedFrom: "", approvedTo: "" };
type Filters = typeof EMPTY;

/** The date picker works in DD/MM/YYYY; the server takes an ISO date. */
const toIsoDate = (value: string) => {
  const parts = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : value;
};

/**
 * Every online record the person may see; search, filters, sorting and paging run on the server. The record number or the row opens the record; the row menu offers
 * what the server says this person may do with it.
 */
export const OnlineRecordsView: React.FC = () => {
  const { navigateTo } = useNavigateWithLoading();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const [rows, setRows] = useState<OnlineRecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<OnlineRecordFilterOptions>({ documentTypes: [], departments: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useViewState("OnlineRecordsView.search", "");
  const debounced = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [stored, setFilters] = useViewState<Filters>("OnlineRecordsView.filters", EMPTY);
  // a list opened before the usage filter existed has no value for it: that is the default, not "All"
  const filters = useMemo(() => ({ ...EMPTY, ...stored }), [stored]);
  const [page, setPage] = useViewState("OnlineRecordsView.page", 1);
  const [limit, setLimit] = useViewState("OnlineRecordsView.limit", 10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sort, setSort] = useViewState<{ key: SortKey; direction: "asc" | "desc" }>("OnlineRecordsView.sort", { key: "recordNo", direction: "desc" });
  const [drawer, setDrawer] = useState(false);
  const waiting = useWaitingForMe("online-records", () => setPage(1));
  const set = (key: keyof Filters) => (value: string) => setFilters((all) => ({ ...all, [key]: value }));

  // the record may have moved on in the tab of the editor
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);

  useEffect(() => {
    let active = true;
    onlineRecordApi.filterOptions().then((data) => active && setOptions(data)).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // what the list is narrowed and sorted by, for the table and for its export
  const listFilters = () => ({
    search: debounced || undefined,
    status: filters.status || undefined, myRole: filters.myRole || undefined, // an update on a record that is no longer used can still wait for a signature: the usage filter does not narrow what waits
    usage: waiting.on ? undefined : filters.usage || undefined, ...waiting.params,
    documentTypeId: filters.documentTypeId || undefined, departmentId: filters.departmentId || undefined,
    approvedFrom: filters.approvedFrom ? toIsoDate(filters.approvedFrom) : undefined,
    approvedTo: filters.approvedTo ? toIsoDate(filters.approvedTo) : undefined,
    sortBy: sort.key, sortDirection: sort.direction,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    onlineRecordApi
      .list({
        page, limit, ...listFilters(),
      })
      .then((result) => {
        if (!active) return;
        setRows(result.data);
        setTotal(result.pagination.total);
        setTotalPages(result.pagination.totalPages);
      })
      .catch((e) => active && setError(onlineRecordError(e)))
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setHasLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [page, limit, debounced, filters, sort, reloadKey, waiting.on, waiting.params]);

  useViewFilterChange(() => setPage(1), [debounced, filters]);

  const sortable = (key: SortKey) => ({
    direction: sort.key === key ? sort.direction : undefined,
    onSort: () => {
      setSort((prev) => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));
      setPage(1);
    },
  });

  const open = (r: OnlineRecordRow) => navigateTo(ROUTES.DOCUMENTS.ONLINE_RECORD(r.id));
  const link = (label: string, onClick: () => void, ariaLabel: string) => (
    <button type="button" className={LINK_CLASS} aria-label={ariaLabel} onClick={(event) => { event.stopPropagation(); onClick(); }}>{label}</button>
  );

  const columns: DataTableColumn<OnlineRecordRow>[] = [
    { id: "no", header: tr("No."), label: tr("No."), locked: true, headerClassName: TABLE_STYLES.headerCell35, cellClassName: TABLE_STYLES.cell30, cell: (_, index) => (page - 1) * limit + index + 1 },
    { id: "recordNo", header: tr("Record Number"), label: tr("Record Number"), sort: sortable("recordNo"), cellClassName: TABLE_STYLES.cell27, cell: (r) => link(r.recordNo, () => open(r), trFormat("Open record {number}", { number: r.recordNo })) },
    { id: "name", header: tr("Record Name"), label: tr("Record Name"), sort: sortable("name"), cellClassName: "whitespace-nowrap text-slate-800", cell: (r) => r.name },
    { id: "status", header: tr("Status"), label: tr("Status"), sort: sortable("status"), cellClassName: "whitespace-nowrap", cell: (r) => <Badge size="sm" color={statusColor(r.status)}>{tr(STATUS_LABEL[r.status])}</Badge> },
    // whether the Effective revision is still the one the record was made from
    { id: "revisionStatus", header: tr("Revision Status"), label: tr("Revision Status"), sort: sortable("revisionStatus"), cellClassName: "whitespace-nowrap", cell: (r) => (r.stopped
      ? <Badge size="sm" color={statusColor("SUPERSEDED")}>{tr("No longer used")}</Badge>
      : <Badge size="sm" color={statusColor("EFFECTIVE")}>{tr("In use")}</Badge>) },
    { id: "documentNumber", header: tr("Document Number"), label: tr("Document Number"), sort: sortable("documentNumber"), cellClassName: "whitespace-nowrap", cell: (r) => link(r.documentNumber, () => navigateTo(ROUTES.DOCUMENTS.DETAIL(r.documentId)), trFormat("Open document {number}", { number: r.documentNumber })) },
    { id: "documentName", header: tr("Document Name"), label: tr("Document Name"), cellClassName: "whitespace-nowrap text-slate-600", cell: (r) => r.documentName },
    { id: "revisionNumber", header: tr("Revision Number"), label: tr("Revision Number"), sort: sortable("revisionNumber"), cellClassName: "whitespace-nowrap text-slate-700",
      // a record that is no longer used names the revision now in effect, and the number opens that document
      cell: (r) => (r.stopped && r.revisionNumber
        ? (
          <span>
            {r.recordRevisionNumber ?? "-"}
            <span className="ml-1 text-xs text-amber-700">{tr("Current")}: </span>
            {link(r.revisionNumber, () => navigateTo(ROUTES.DOCUMENTS.DETAIL(r.documentId)), trFormat("Open document {number}", { number: r.documentNumber }))}
          </span>
        )
        : <>{r.revisionNumber ?? r.recordRevisionNumber ?? "-"}</>) },
    { id: "documentType", header: tr("Document Type"), label: tr("Document Type"), sort: sortable("documentType"), cellClassName: "whitespace-nowrap text-slate-700", cell: (r) => r.documentType ?? "-" },
    { id: "department", header: tr("Department"), label: tr("Department"), sort: sortable("department"), cellClassName: "whitespace-nowrap text-slate-700", cell: (r) => r.department ?? "-" },
    { id: "approver", header: tr("Approver"), label: tr("Approver"), sort: sortable("approver"), cellClassName: "whitespace-nowrap text-slate-700", cell: (r) => r.approverName ?? "-" },
    { id: "versionNo", header: tr("Content Version"), label: tr("Content Version"), sort: sortable("versionNo"), cellClassName: "text-slate-700", cell: (r) => r.versionNo ?? "-" },
    { id: "updatedAt", header: tr("Last Approved"), label: tr("Last Approved"), sort: sortable("updatedAt"), cellClassName: "whitespace-nowrap text-slate-600", cell: (r) => (r.updatedAt ? formatDateTime(r.updatedAt) : "-") },
    { id: "lastUpdatedBy", header: tr("Last Updated By"), label: tr("Last Updated By"), sort: sortable("lastUpdatedBy"), cellClassName: "whitespace-nowrap text-slate-700", cell: (r) => r.lastUpdatedBy ?? "-" },
    { id: "lastUpdatedOn", header: tr("Last Updated On"), label: tr("Last Updated On"), sort: sortable("lastUpdatedOn"), cellClassName: "whitespace-nowrap text-slate-600", cell: (r) => (r.lastUpdatedOn ? formatDateTime(r.lastUpdatedOn) : "-") },
  ];

  const item = (icon: React.ReactNode, label: string, onClick: () => void) => (
    <DropdownMenuItem icon={icon} onClick={() => { close(); onClick(); }}>{tr(label)}</DropdownMenuItem>
  );
  const action: DataTableAction<OnlineRecordRow> = {
    header: tr("Action"),
    cell: (r) => (
      <div onClick={(e) => e.stopPropagation()}>
        <button ref={getRef(r.id)} onClick={(e) => toggle(r.id, e)} className="inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-slate-100 sm:h-8 sm:w-8" aria-label={tr("More actions")}>
          <MoreVertical className="h-3.5 w-3.5 text-slate-600 sm:h-4 sm:w-4" />
        </button>
        <PortalDropdownMenu isOpen={openId === r.id} onClose={close} position={position}>
          <div className="py-1">
            {item(<IconInfoCircle className="h-4 w-4" />, "View Details", () => open(r))}
            {(r.canOpen || r.canContinue || r.canDecide) && item(<IconPencilMinus className="h-4 w-4" />, "Process", () => navigateTo(ROUTES.DOCUMENTS.ONLINE_RECORD_WORK(r.id)))}
            {item(<FileText className="h-4 w-4" />, "View Document", () => navigateTo(ROUTES.DOCUMENTS.DETAIL(r.documentId)))}
          </div>
        </PortalDropdownMenu>
      </div>
    ),
  };
  const { layout, control } = useCustomColumnLayout("documents.onlineRecords", columns, action);

  const all: SelectOption = { value: "", label: tr("All") };
  // names typed by people are shown as stored
  const named = (list: { id: string; name: string }[]) => [all, ...list.map((o) => ({ value: o.id, label: o.name, raw: true }))];
  const selects: { id: keyof Filters; label: string; options: SelectOption[] }[] = [
    { id: "status", label: tr("Status"), options: [all, ...(["APPROVED", "EDITING", "PENDING_APPROVAL"] as const).map((code) => ({ value: code, label: tr(STATUS_LABEL[code]) }))] },
    { id: "usage", label: tr("Usage"), options: [all, { value: "IN_USE", label: tr("In use") }, { value: "STOPPED", label: tr("No longer used") }] },
    { id: "myRole", label: tr("My Role"), options: [all, { value: "UPDATE", label: "I update" }, { value: "APPROVE", label: "I approve" }] },
    { id: "documentTypeId", label: tr("Document Type"), options: named(options.documentTypes) },
    { id: "departmentId", label: tr("Department"), options: named(options.departments) },
  ];
  const select = (s: (typeof selects)[number]) => <Select label={s.label} value={filters[s.id]} options={s.options} onChange={(value) => set(s.id)(String(value))} />;
  const dateRange = (
    <DateRangePicker label={tr("Last Approved Date Range")} startDate={filters.approvedFrom} endDate={filters.approvedTo} onStartDateChange={set("approvedFrom")} onEndDateChange={set("approvedTo")} placeholder={tr("Select date range")} />
  );
  const clear = () => {
    setSearch("");
    setFilters(EMPTY);
    setPage(1);
  };
  const searchInput = <FilterSearchInput aria-label={tr("Search records")} placeholder={tr("Record or document number, name...")} value={search} onChange={setSearch} />;

  return (
    <div className="flex h-full flex-col gap-4 md:gap-6">
      {loading && !hasLoaded && <FullPageLoading text={tr("Loading records...")} />}
      <PageHeader title={tr("Online Records")} breadcrumbItems={onlineRecordsBreadcrumbs(navigateTo)} actions={<TableExportButton dataset="online-records" title={tr("Online Records")} totalRecords={total} params={listFilters()} />} />
      <WaitingTabsFrame waiting={waiting} allLabel={tr("All Online Records")} ariaLabel={tr("Online Records")} idPrefix="online-records">
        <div className="flex flex-1 flex-col p-4 md:p-5">
          <div className="mb-4 flex w-full items-center gap-2 md:hidden">
            <div className="flex-1">{searchInput}</div>
            <Button variant="outline" onClick={() => setDrawer(true)} className="h-10 gap-2 whitespace-nowrap"><IconFilter2 className="h-4 w-4" />{tr("Filters")}</Button>
          </div>
          <ConfiguredDesktopFilters
            search={searchInput}
            trailing={control}
            filters={[waiting.assignedFilter, ...selects.map((s) => ({ id: s.id, label: s.label, value: filters[s.id], options: s.options, onChange: set(s.id) }))]}
            dates={[{ id: "approved", label: tr("Last Approved Date Range"), from: filters.approvedFrom, to: filters.approvedTo, onFromChange: set("approvedFrom"), onToChange: set("approvedTo") }]}
          >
            <div className="hidden items-end gap-4 pb-4 md:grid md:grid-cols-2 md:pb-5 lg:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium capitalize text-slate-700 sm:text-sm">{tr("Search")}</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transform text-slate-400" />
                  <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Record or document number, name...")}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                </div>
              </div>
              <div><Select label={waiting.assignedFilter.label} value={waiting.assignedFilter.value} options={waiting.assignedFilter.options} disabled={waiting.assignedFilter.disabled} onChange={(value) => waiting.assignedFilter.onChange(String(value))} /></div>
              {selects.map((s) => <div key={s.id}>{select(s)}</div>)}
              <div>{dateRange}</div>
              <div className="filter-actions flex items-end gap-2">
                <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clear} disabled={!hasFilterValue(search, ...Object.entries(filters).map(([key, value]) => (key === "usage" && value === EMPTY.usage ? "" : value)))} />
                {control}
              </div>
            </div>
          </ConfiguredDesktopFilters>
          <FilterDrawer
            isOpen={drawer}
            onClose={() => setDrawer(false)}
            onClear={clear}
            onApplied={() => setPage(1)}
            fields={[
              { id: waiting.assignedFilter.id, label: waiting.assignedFilter.label, value: waiting.assignedFilter.value, options: waiting.assignedFilter.options, disabled: waiting.assignedFilter.disabled, onChange: waiting.assignedFilter.onChange },
              ...selects.map((s) => ({ id: s.id, label: s.label, value: filters[s.id], options: s.options, onChange: (value: string) => set(s.id)(value) })),
              { id: "approved", type: "dateRange", label: tr("Last Approved Date Range"), from: filters.approvedFrom, to: filters.approvedTo, onChange: (from, to) => { set("approvedFrom")(from); set("approvedTo")(to); } },
            ]}
          />
          <div className="relative flex flex-1 flex-col">
            {loading && hasLoaded && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-white/40 backdrop-blur-[4px]"><SectionLoading text={tr("Searching...")} minHeight="150px" /></div>
            )}
            <DataTable
              rows={rows}
              getRowKey={(r) => r.id}
              columns={layout.columns}
              columnLayout={layout}
              action={action}
              isLoading={loading}
              onRowClick={open}
              emptyState={<TableEmptyState title={error ? tr("Unable to load records") : tr("No Records Found")} description={error || tr("A record appears here after it is created from an Effective document that is used online.")} />}
              pagination={total > 0 ? (
                <div className="border-t border-slate-200">
                  <TablePagination currentPage={page} totalPages={totalPages} totalItems={total} itemsPerPage={limit} isLoading={loading} onPageChange={setPage} onItemsPerPageChange={setLimit} itemsPerPageOptions={[10, 20, 50]} />
                </div>
              ) : undefined}
            />
          </div>
        </div>
      </WaitingTabsFrame>
    </div>
  );
};
