import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatGroup } from "@/components/ui/stat-card/StatCard";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { useServerTable } from "@/hooks/useServerTable";
import { useDebounce } from "@/hooks/useDebounce";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { trainingComplianceApi, trainingError, type TrainingComplianceSummary, type TrainingComplianceSummaryPosition } from "@/api/trainingActivities";
import { saveBlob } from "@/utils/labels/trainingLabels";
import { usePrintAction, type RegisterPrint } from "@/features/training-activities/compliance/usePrintAction";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const percent = (value: number | null | undefined) => (value == null ? "—" : `${Math.round(value)}%`);
const BAR = { ok: "bg-emerald-500", due: "bg-amber-500", updateNeeded: "bg-amber-300", missing: "bg-red-500" };

/** Trained, due again and not trained as shares of the requirement lines of one position, drawn from the numbers the server counted. */
function CoverageBar({ position }: { position: TrainingComplianceSummaryPosition }) {
  const total = position.ok + position.due + (position.updateNeeded ?? 0) + position.missing;
  const label = `${tr("Trained")}: ${position.ok}, ${tr("Training due again")}: ${position.due}, ${tr("New revision not trained")}: ${position.updateNeeded ?? 0}, ${tr("Not trained")}: ${position.missing}`;
  return (
    <div role="img" aria-label={label} title={label} className="flex h-1 w-full gap-px overflow-hidden rounded-full bg-slate-100">
      {total > 0 && ([["ok", position.ok], ["due", position.due], ["updateNeeded", position.updateNeeded ?? 0], ["missing", position.missing]] as const).filter(([, n]) => n > 0).map(([key, n]) => (
        <span key={key} className={BAR[key]} style={{ width: `${(n / total) * 100}%` }} />
      ))}
    </div>
  );
}

/** The numbers of one department at a glance, then every Work Position side by side, the lowest first. Everything is computed by the server from the effective matrix, the positions and the records. */
export function ComplianceSummaryTab({ departmentId, everyDepartment = false, departmentFilter, registerPrint }: {
  departmentId: string;
  everyDepartment?: boolean;
  departmentFilter: ReportSelectFilter;
  registerPrint?: RegisterPrint;
}) {
  const [summary, setSummary] = useState<TrainingComplianceSummary>();
  const [counting, setCounting] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);
  const fetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingComplianceApi.summaryPositions(params), []);
  const extra = useMemo(() => ({ departmentId: departmentId || undefined }), [departmentId]);
  const table = useServerTable<TrainingComplianceSummaryPosition>({ persistKey: "training.compliance.positions", liveTypes: ["TRAINING"], fetcher, defaultSortBy: "percentTrained", extraParams: extra, initialItemsPerPage: 10, syncToUrl: false });
  // The figures follow the search of the table, so they are read again when it, or the department, changes.
  const search = useDebounce(table.searchQuery, SEARCH_DEBOUNCE_MS);

  const count = useCallback((quietly = false) => {
    const token = ++request.current;
    if (!quietly) { setCounting(true); setError(""); }
    trainingComplianceApi.summary(departmentId || undefined, search || undefined)
      .then((next) => { if (token === request.current) setSummary(next); })
      .catch((e) => { if (token === request.current && !quietly) { setSummary(undefined); setError(trainingError(e)); } })
      .finally(() => { if (token === request.current) setCounting(false); });
  }, [departmentId, search]);
  useEffect(() => { count(); }, [count]);
  // A change made by anyone refreshes the figures in place.
  useEntityChanged(["TRAINING"], () => count(true));

  const print = async () => {
    try {
      const file = await trainingComplianceApi.printSummary({ departmentId: departmentId || undefined });
      saveBlob(file, file.name);
    } catch (e) {
      setError(trainingError(e));
    }
  };
  // The figures and the table are shown together: the answer that comes first waits for the other. The table keeps its old rows meanwhile (DataTable does that
  // while it is loading), so the figures and the page count keep their old values too.
  const busy = table.isLoading || table.isFetching || counting;
  const settled = useRef({ summary, totalItems: table.totalItems, totalPages: table.totalPages });
  if (!busy) settled.current = { summary, totalItems: table.totalItems, totalPages: table.totalPages };
  const shown = settled.current;
  usePrintAction(registerPrint, Boolean(shown.summary?.hasEffectiveMatrix), print);
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const columns: DataTableColumn<TrainingComplianceSummaryPosition>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, cell: (_p, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    ...(everyDepartment ? [{ id: "department", sort: sorted("departmentName"), header: tr("Department"), label: tr("Department"), cellClassName: "min-w-44 whitespace-normal", cell: (p: TrainingComplianceSummaryPosition) => p.departmentName }] : []),
    { id: "name", sort: sorted("name"), header: tr("Work Position"), label: tr("Work Position"), cellClassName: "min-w-56 whitespace-normal font-medium text-slate-900", cell: (p) => p.name },
    { id: "people", sort: sorted("people"), header: "People", label: "People", headerClassName: "text-right", cellClassName: "text-right tabular-nums", cell: (p) => p.people },
    { id: "coverage", header: "Coverage", label: "Coverage", cellClassName: "min-w-48", cell: (p) => <CoverageBar position={p} /> },
    { id: "missing", sort: sorted("missing"), header: tr("Not trained"), label: tr("Not trained"), headerClassName: "text-right", cellClassName: (p) => `text-right tabular-nums ${p.missing > 0 ? "text-red-700" : ""}`, cell: (p) => p.missing },
    { id: "updateNeeded", sort: sorted("updateNeeded"), header: tr("New revision"), label: tr("New revision"), headerClassName: "text-right", cellClassName: "text-right tabular-nums", cell: (p) => p.updateNeeded ?? 0 },
    { id: "due", sort: sorted("due"), header: "Due", label: "Due", headerClassName: "text-right", cellClassName: "text-right tabular-nums", cell: (p) => p.due },
    { id: "met", sort: sorted("percentTrained"), header: "Met", label: "Met", headerClassName: "text-right", cellClassName: (p) => `text-right font-semibold tabular-nums ${(p.percentTrained ?? 100) < 60 ? "text-red-700" : "text-slate-900"}`, cell: (p) => percent(p.percentTrained) },
  ];
  // The two sets of columns keep their own layout: a layout is built when its key is first read, so a column added later to the same key would not appear.
  const { layout, control } = useCustomColumnLayout(everyDepartment ? "training.compliance.positions.all" : "training.compliance.positions", columns);

  // The cards stay while the figures are read: a figure never read is empty and shows as loading.
  const noMatrix = Boolean(shown.summary) && !shown.summary?.hasEffectiveMatrix;
  const figure = (value: number | string | undefined) => (shown.summary ? value ?? 0 : "");

  return (
    <div className="space-y-4 md:space-y-5">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!noMatrix && !error && (
        <>
          <StatGroup
            label={tr("Figures of the department")}
            loading={busy}
            items={[
              { value: figure(percent(shown.summary?.percentTrained)), label: shown.summary ? trFormat("requirements met · {ok} / {required}", { ok: shown.summary.ok, required: shown.summary.required }) : tr("requirements met"), tone: "success" },
              { value: figure(shown.summary?.missing), label: tr("not trained"), tone: (shown.summary?.missing ?? 0) > 0 ? "danger" : "neutral" },
              { value: figure(shown.summary?.updateNeeded), label: tr("new revision not trained"), tone: (shown.summary?.updateNeeded ?? 0) > 0 ? "warning" : "neutral" },
              { value: figure(shown.summary?.due), label: tr("training due again"), tone: (shown.summary?.due ?? 0) > 0 ? "warning" : "neutral" },
              { value: figure(shown.summary?.overdueActivities), label: tr("overdue trainings"), tone: (shown.summary?.overdueActivities ?? 0) > 0 ? "danger" : "neutral" },
            ]}
          />
          <StatGroup
            size="sm"
            label={tr("Also needs attention")}
            loading={busy}
            items={[
              { label: tr("Without a Work Position"), value: figure(shown.summary?.peopleWithoutPosition) },
              { label: tr("Department not in the dictionary"), value: figure(shown.summary?.peopleWithoutDepartment) },
              { label: tr("Suspended (not counted)"), value: figure(shown.summary?.suspendedPeople) },
              { label: tr("Open reviews"), value: figure(shown.summary?.openReviews) },
              { label: tr("Beyond SOP window"), value: figure(shown.summary?.linesBeyondSopWindow) },
              { label: tr("Due in 14 days"), value: figure(shown.summary?.dueSoonActivities) },
              { label: tr("New employees"), value: figure(shown.summary?.newEmployees) },
            ]}
          />
        </>
      )}
      <section className="space-y-2">
        <h3 className="text-2xs font-semibold uppercase tracking-wide text-slate-600 md:text-xs">{tr("Work Positions")}</h3>
        <ReportListToolbar
          framed={false}
          flush
          bare
          searchPlaceholder={tr("Search Work Positions…")}
          search={table.searchQuery}
          onSearch={(v) => { table.setSearchQuery(v); table.setCurrentPage(1); }}
          filters={[{ ...departmentFilter, onChange: (id) => { table.setCurrentPage(1); departmentFilter.onChange(id); } }]}
          hasActiveFilters={hasFilterValue(table.searchQuery)}
          onClear={() => { table.setSearchQuery(""); table.setCurrentPage(1); }}
          customControl={control}
        >
          {noMatrix ? (
            <WarningBanner variant="warning">{everyDepartment ? tr("No department has an effective training matrix yet.") : tr("This department has no effective training matrix, so there is nothing to measure yet.")}</WarningBanner>
          ) : (
            <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
              <DataTable
                rows={table.items}
                columns={columns}
                columnLayout={layout}
                isLoading={busy}
                getRowKey={(p) => `${p.departmentName ?? ""}:${p.id}`}
                emptyState={<TableEmptyState title={tr("Nothing to show")} description={table.searchQuery ? tr("No Work Position matches the search.") : tr("The effective matrix has no Work Position yet.")} />}
                pagination={shown.totalItems > 0 ? (
                  <TablePagination currentPage={table.currentPage} totalPages={shown.totalPages} totalItems={shown.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} />
                ) : undefined}
              />
            </div>
          )}
        </ReportListToolbar>
      </section>
    </div>
  );
}
