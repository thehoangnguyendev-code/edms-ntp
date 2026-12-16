import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import { trFormat as __ariaTrFormat } from "@/i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SectionLoading } from "@/components/ui/loading";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { Select } from "@/components/ui/select/Select";
import { useDebounce } from "@/hooks/useDebounce";
import { trainingActivitiesApi, trainingError, type TrainingParticipant } from "@/api/trainingActivities";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";

/** The columns the person can sort by; the server turns the key into its own ORDER BY. */
const SORTABLE = new Set(["code", "name", "department", "state", "result", "read", "sign", "participation"]);

/** Only one authorized group/session page is held in the browser; commands still use the original row IDs. */
/** The filters of the single list of the people of an activity: who took part, who is away, who is still to come; and whether the person is an employee or from outside. */
const ATTENDANCE_OPTIONS = [{ label: "All attendance", value: "" }, { label: "Attended", value: "PRESENT" }, { label: "Absent", value: "ABSENT" }, { label: "Not yet", value: "WAITING" }];
const KIND_OPTIONS = [{ label: "All kinds of person", value: "" }, { label: "Employees", value: "EMPLOYEES" }, { label: "Outside persons", value: "OUTSIDE" }];

export function TrainingParticipantTable({ activityId, sessionId, group: groupOf, title, hideHeading, columns, refreshToken, renderRow, filterable }: {
  activityId: string; sessionId?: string; group: string; title: string; hideHeading?: boolean;
  /** One list for everybody (group ALL) with the filters Attendance and Kind of person beside the search. */
  filterable?: boolean;
  columns: DataTableColumn<TrainingParticipant>[]; refreshToken: unknown;
  /** Draws each person as a line of a list instead of a row of the table (the attendance step of the workspace); the server paging, search and sort are the same. */
  renderRow?: (p: TrainingParticipant, index: number) => ReactNode;
}) {
  const [attendance, setAttendance] = useViewState(`${activityId}:${sessionId ?? "all"}:${groupOf}:TrainingParticipantTable.attendance`, "");
  const [kind, setKind] = useViewState(`${activityId}:${sessionId ?? "all"}:${groupOf}:TrainingParticipantTable.kind`, "");
  // the list with filters asks for one group: the kind of person chosen, or everybody
  const group = filterable && kind ? kind : groupOf;
  const [page, setPage] = useViewState(`${activityId}:${sessionId ?? "all"}:${group}:TrainingParticipantTable.page`, 1);
  const [limit, setLimit] = useViewState(`${activityId}:${sessionId ?? "all"}:${group}:TrainingParticipantTable.limit`, 10);
  const [search, setSearch] = useViewState(`${activityId}:${sessionId ?? "all"}:${group}:TrainingParticipantTable.search`, "");
  const [sort, setSort] = useViewState<{ key?: string; direction: "asc" | "desc" }>(`${activityId}:${sessionId ?? "all"}:${group}:TrainingParticipantTable.sort`, { direction: "asc" });
  const query = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [rows, setRows] = useState<TrainingParticipant[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // The first answer of the server for the current session, group, search, page, size and sort. Until it arrives nothing is drawn for a group that may turn out empty, and a refresh that only
  // follows a change of the activity (refreshToken) keeps the rows on the screen instead of showing the loading state again.
  const [loaded, setLoaded] = useState(false);
  const shownFor = useRef("");
  useViewFilterChange(() => { setPage(1); }, [sessionId, group, query, attendance]);
  useEffect(() => {
    let active = true;
    const key = JSON.stringify([activityId, sessionId, group, query, attendance, page, limit, sort]);
    const sameQuery = shownFor.current === key;
    if (!sameQuery) { setLoaded(false); setLoading(true); }
    setError("");
    trainingActivitiesApi.participantPage(activityId, { sessionId, group, search: query || undefined, attendance: filterable && attendance ? attendance : undefined, page, limit, sortBy: sort.key, sortDirection: sort.key ? sort.direction : undefined })
      .then((result) => {
        if (!active) return;
        shownFor.current = key;
        setRows(result.data); setTotal(result.pagination.total); setPages(Math.max(1, result.pagination.totalPages));
        if (page > Math.max(1, result.pagination.totalPages)) setPage(Math.max(1, result.pagination.totalPages));
      })
      .catch((e) => { if (active) { setRows([]); setError(trainingError(e)); } })
      .finally(() => { if (active) { setLoading(false); setLoaded(true); } });
    return () => { active = false; };
  }, [activityId, sessionId, group, query, attendance, filterable, page, limit, sort, refreshToken]);
  // A group other than the employees is drawn only when it has people (or a search is on): while the first answer is on its way it is not drawn at all, so an empty group never flashes.
  if (!filterable && group !== "EMPLOYEES" && !search && (!loaded || (!loading && !error && total === 0))) return null;
  // a column with the id "actions" is the action column of the table: it stays in view on the right
  const actionColumn = columns.find((column) => column.id === "actions");
  const dataColumns = columns.filter((column) => column.id !== "actions");
  return <section>
    {!hideHeading && <h3 className="mb-3 text-sm font-semibold text-slate-800">{title}{loaded ? ` (${total})` : ""}</h3>}
    {filterable ? <div className="mb-4 grid gap-3 md:grid-cols-3">
      <div className="min-w-0"><span className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm">{tr("Search")}</span>
        <FilterSearchInput aria-label={__ariaTrFormat("Search {v1}", { v1: title })} value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={tr("Name, employee ID or department")} /></div>
      <div className="min-w-0"><Select label={tr("Attendance")} value={attendance} onChange={(v) => { setAttendance(v); setPage(1); }} options={ATTENDANCE_OPTIONS} /></div>
      <div className="min-w-0"><Select label={tr("Kind of person")} value={kind} onChange={(v) => { setKind(v); setPage(1); }} options={KIND_OPTIONS} /></div>
    </div> : <div className="mb-4">
      <FilterSearchInput aria-label={__ariaTrFormat("Search {v1}", { v1: title })} value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={tr("Search name or employee ID…")} />
    </div>}
    {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
    {renderRow ? (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading && !loaded ? <SectionLoading minHeight="160px" /> : rows.length === 0 ? (
          <TableEmptyState title={tr("No Participants")} description={tr("No participant matches this session and search.")} />
        ) : (
          <ul className="divide-y divide-slate-100">{rows.map((p, i) => renderRow(p, (page - 1) * limit + i))}</ul>
        )}
        {total > 0 && <TablePagination currentPage={page} totalPages={pages} totalItems={total} itemsPerPage={limit} onPageChange={setPage} onItemsPerPageChange={(value) => { setLimit(value); setPage(1); }} />}
      </div>
    ) : <DataTable rows={rows} getRowKey={(p) => p.id} isLoading={loading}
      action={actionColumn ? { header: actionColumn.header, cell: actionColumn.cell } : undefined}
      columns={dataColumns.map((column) => column.id === "rowNo" ? { ...column, cell: (_p: TrainingParticipant, i: number) => (page - 1) * limit + i + 1 }
        : SORTABLE.has(column.id) ? { ...column, sort: { direction: sort.key === column.id ? sort.direction : undefined, onSort: () => { setSort((s) => ({ key: column.id, direction: s.key === column.id && s.direction === "asc" ? "desc" : "asc" })); setPage(1); } } }
        : column)}
      emptyState={<TableEmptyState title={tr("No Participants")} description={tr("No participant matches this session and search.")} />}
      pagination={total > 0 ? <TablePagination currentPage={page} totalPages={pages} totalItems={total} itemsPerPage={limit} onPageChange={setPage} onItemsPerPageChange={(value) => { setLimit(value); setPage(1); }} /> : undefined} />}
  </section>;
}
