import { tr as __ariaTr } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { CompletionHeatmap, CompletionKey } from "@/features/training-activities/compliance/components/CompletionHeatmap";
import { CompletionByRow } from "@/features/training-activities/compliance/components/CompletionByRow";
import { usePrintAction, type RegisterPrint } from "@/features/training-activities/compliance/usePrintAction";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { trainingComplianceApi, trainingError, type CompletionCell, type CompletionColumn, type CompletionPerson, type CompletionPosition, type CompletionState, type MatrixCompletion } from "@/api/trainingActivities";
import { saveBlob } from "@/utils/labels/trainingLabels";
import { CompletionCellDrawer } from "@/features/training-activities/compliance/components/CompletionCellDrawer";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

/** Names of the six cell states. The server decides the state; these are only the labels (PLAN-TR-001 17.11, D-58 — QA may rename them). */
const STATE_LABEL: Record<CompletionState, string> = {
  NOT_REQUIRED: "Not required", REQUIRED: "Required", IN_PROGRESS: "In Progress", QUALIFIED: "Qualified", UPDATE_NEEDED: "Update needed", DUE: "Annual training due",
};
const STATES = Object.keys(STATE_LABEL) as CompletionState[];

const VIEWS: TabItem[] = [{ id: "rows", get label() { return tr("By matrix row"); } }, { id: "people", label: "By person" }];

/** Every row of the matrix is drawn (the server refuses a larger matrix). */
const ALL_ROWS = 200;

/** People are loaded this many at a time as the matrix is scrolled. */
const PEOPLE_PAGE = 15;

type Pick = { person: CompletionPerson; column: CompletionColumn; cell: CompletionCell };

/**
 * Matrix completion of one position (SOP.0003 5.1, 5.3.8): the people who hold the position against the rows of the effective matrix that apply to it.
 * Every cell is calculated on the server from the personal training records, the open activities and the effective revision; nothing here is typed.
 */
export function ComplianceCompletionTab({ departmentId, departmentFilter, registerPrint }: { departmentId: string; departmentFilter: ReportSelectFilter; registerPrint?: RegisterPrint }) {
  const [positions, setPositions] = useState<CompletionPosition[]>([]);
  const [positionId, setPositionId] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [people, setPeople] = useState<CompletionPerson[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(0);
  const [result, setResult] = useState<MatrixCompletion>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Pick>();
  const [view, setView] = useState<"rows" | "people">("rows");
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    setPositionId("");
    setResult(undefined);
    trainingComplianceApi.positions(departmentId || undefined).then((l) => { setPositions(l); const first = l.find((x) => x.peopleCount > 0 && x.rowCount > 0) ?? l.find((x) => x.peopleCount > 0) ?? l[0]; if (first) setPositionId(first.id); }).catch((e) => { setPositions([]); setError(trainingError(e)); });
  }, [departmentId]);

  const load = useCallback((target: number) => {
    if (!positionId) return;
    const token = ++request.current;
    if (target === 1) setLoading(true); else setLoadingMore(true);
    setError("");
    trainingComplianceApi
      .matrixCompletion({ departmentId: departmentId || undefined, positionId, search: search || undefined, status: status || undefined, gapsOnly, page: target, limit: PEOPLE_PAGE, columnPage: 1, columnLimit: ALL_ROWS })
      .then((res) => {
        if (token !== request.current) return;
        setResult(res);
        setPage(target);
        setPeople((old) => {
          if (target === 1) return res.data;
          const have = new Set(old.map((p) => p.personId));
          return [...old, ...res.data.filter((p) => !have.has(p.personId))];
        });
      })
      .catch((e) => { if (token !== request.current) return; if (target === 1) { setResult(undefined); setPeople([]); } setError(trainingError(e) === "TRAINING_MATRIX_TOO_LARGE" ? "This matrix or Work Position is too large to show at once. Narrow it with the search." : trainingError(e)); })
      .finally(() => { if (token === request.current) { setLoading(false); setLoadingMore(false); } });
  }, [departmentId, positionId, search, status, gapsOnly]);
  // Any change of what is asked for starts again from the first page.
  useEffect(() => { const t = setTimeout(() => load(1), search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);
  // A change made by anyone refreshes the first page of the grid; a grid that was scrolled for more people is left as it is.
  useEntityChanged(["TRAINING"], () => { if (page === 1) load(1); }, { enabled: Boolean(positionId) });
  const loadMore = useCallback(() => {
    if (loading || loadingMore || !result || page >= result.pagination.totalPages) return;
    load(page + 1);
  }, [loading, loadingMore, result, page, load]);

  const columnsInView = result?.columns ?? [];

  const choosePosition = (id: string) => { setPositionId(id); setPage(1); };
  const viewSwitch = (id: string) => <TabNav tabs={VIEWS} activeTab={view} onChange={(next) => setView(next as "rows" | "people")} variant="pill" layoutId={id} ariaLabel={__ariaTr("Matrix completion view")} tabIdPrefix={`${id}-tab`} panelIdPrefix={`${id}-panel`}
    className="h-9 flex-nowrap items-stretch [&>div]:h-full [&>div]:flex-nowrap [&_[role=tab]]:py-0 [&_[aria-selected=false]]:text-slate-600" />;
  const filters: ReportSelectFilter[] = [
    departmentFilter,
    // A Work Position is always chosen: an emptied filter keeps the one in view.
    { id: "position", label: tr("Work Position"), value: positionId, options: positions.map((p) => ({ raw: true, label: `${p.code === "ALL" ? tr("All") : p.name} (${p.peopleCount})`, value: p.id })), onChange: (v) => { if (v) choosePosition(v); } },
    // These two choose people, so they only work in By person. They stay in place in the other view: nothing under the pointer moves when the view is switched.
    { id: "state", label: "State", value: view === "rows" ? "" : status, disabled: view === "rows", options: [{ label: "All", value: "" }, ...STATES.map((s) => ({ label: STATE_LABEL[s], value: s }))], onChange: (v) => { setStatus(v); setPage(1); } },
    { id: "gaps", label: tr("Gap analysis"), value: view === "rows" || !gapsOnly ? "" : "1", disabled: view === "rows", options: [{ label: "Everyone", value: "" }, { label: tr("Only people with a gap"), value: "1" }], onChange: (v) => { setGapsOnly(v === "1"); setPage(1); } },
  ];
  const totals = result?.summary;
  const everyone = positions.find((p) => p.id === positionId)?.code === "ALL";
  const noRows = Boolean(result) && !loading && columnsInView.length === 0;
  // The view slides in from the side its tab is on.
  const slide = reducedMotion ? 0 : view === "people" ? 24 : -24;
  const print = async () => {
    try {
      const file = await trainingComplianceApi.printCompletion({ departmentId: departmentId || undefined, positionId, search: search || undefined, status: status || undefined, gapsOnly });
      saveBlob(file, file.name);
    } catch (e) {
      setError(trainingError(e));
    }
  };

  // A department with no effective matrix keeps the filters, so that another one can be chosen.
  const noMatrix = Boolean(result) && !result?.hasEffectiveMatrix;
  usePrintAction(registerPrint, Boolean(positionId) && !noMatrix, print);

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <ReportListToolbar
        framed={false}
        flush
        bare
        searchPlaceholder={tr("Search employee…")}
        search={search}
        onSearch={(v) => { setSearch(v); setPage(1); }}
        filters={filters}
        hasActiveFilters={hasFilterValue(search, status, gapsOnly)}
        onClear={() => { setSearch(""); setStatus(""); setGapsOnly(false); setPage(1); }}
        customControl={<div className="min-w-60">{viewSwitch("completion-view")}</div>}
      >
        {noMatrix ? <WarningBanner variant="warning">{tr("This department has no effective training matrix, so there is nothing to measure yet.")}</WarningBanner> : <div className="space-y-3">
          {/* The toolbar keeps its extra control for wider screens; on a phone the view switch stands above the matrix. */}
          <div className="md:hidden">{viewSwitch("completion-view-phone")}</div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={view} className="space-y-3" initial={{ opacity: 0, x: slide }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}>
              {noRows ? (
                <TableEmptyState title={tr("Nothing to show")} description={everyone ? tr("The effective matrix has no row.") : tr("This Work Position has no row in the effective matrix.")} />
              ) : view === "rows" ? (
                <CompletionByRow columns={columnsInView} summary={totals} loading={loading} />
              ) : result && people.length === 0 && !loading ? (
                <TableEmptyState title={tr("Nothing to show")} description={tr("No person holds this Work Position, or nobody matches the filters.")} />
              ) : (
                <CompletionHeatmap people={people} columns={columnsInView} loading={loading} loadingMore={loadingMore} onNearEnd={loadMore} onPick={(person, column, cell) => setPicked({ person, column, cell })} />
              )}
              {!noRows && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-medium text-slate-700">
                  <p>
                    {trFormat("{count} rows", { count: columnsInView.length })}
                    {totals ? ` · ${trFormat("{count} people", { count: totals.people })} · ${trFormat("{ready} ready", { ready: totals.ready })} · ${trFormat("{count} with a gap", { count: totals.withGap })}` : ""}
                    {view === "people" && result && people.length < result.pagination.total ? ` · ${trFormat("{loaded} of {total} people loaded", { loaded: people.length, total: result.pagination.total })}${tr("; more load as you scroll")}` : ""}
                  </p>
                  <CompletionKey notRequired={view === "people"} />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>}
      </ReportListToolbar>
      {picked && <CompletionCellDrawer departmentId={departmentId} personId={picked.person.personId} rowId={picked.column.rowId} onClose={() => setPicked(undefined)} />}
    </div>
  );
}
