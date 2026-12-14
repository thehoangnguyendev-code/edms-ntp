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
import { trainingComplianceApi, trainingError, type CompletionPosition, type CompletionState, type MatrixCompletion } from "@/api/trainingActivities";
import { saveBlob } from "@/utils/labels/trainingLabels";
import { CompletionCellDrawer } from "@/features/training-activities/compliance/components/CompletionCellDrawer";
import { tr, trFormat } from "@/i18n";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

/** Names of the six cell states. The server decides the state; these are only the labels (PLAN-TR-001 17.11, D-58 — QA may rename them). */
const STATE_LABEL: Record<CompletionState, string> = {
  NOT_REQUIRED: "Not required", REQUIRED: "Required", IN_PROGRESS: "In Progress", QUALIFIED: "Qualified", UPDATE_NEEDED: "Update needed", DUE: "Training due again",
};
const STATES = Object.keys(STATE_LABEL) as CompletionState[];

const VIEWS: TabItem[] = [{ id: "rows", get label() { return tr("By matrix row"); } }, { id: "people", get label() { return tr("By position"); } }];

/** Every row of the matrix is drawn (the server refuses a larger matrix). */
const ALL_ROWS = 200;

type Pick = { personId: string; rowId: string };

/**
 * Matrix completion (SOP.0003 5.1, 5.3.8): the rows of an effective matrix against its Work Positions, either of a department or of one senior manager, who
 * has a matrix of their own (5.3.1). Every cell is calculated on the server from the personal training records, the open activities and the effective revision.
 */
export function ComplianceCompletionTab({ departmentId, departmentFilter, registerPrint }: { departmentId: string; departmentFilter: ReportSelectFilter; registerPrint?: RegisterPrint }) {
  const [positions, setPositions] = useState<CompletionPosition[]>([]);
  const [positionId, setPositionId] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  const [seniors, setSeniors] = useState<CompletionPosition[]>([]);
  const [senior, setSenior] = useState(false);
  const [seniorId, setSeniorId] = useState("");
  const request = useRef(0);
  const [result, setResult] = useState<MatrixCompletion>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Pick>();
  const [view, setView] = useState<"rows" | "people">("rows");
  // As the matrix itself does when it is read: only the positions it asks something of, unless the person wants every position that is held.
  const [requiredOnly, setRequiredOnly] = useState(true);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    setPositionId("");
    setResult(undefined);
    trainingComplianceApi.positions(departmentId || undefined).then((l) => { setPositions(l); const first = l.find((x) => x.peopleCount > 0 && x.rowCount > 0) ?? l.find((x) => x.peopleCount > 0) ?? l[0]; if (first) setPositionId(first.id); }).catch((e) => { setPositions([]); setError(trainingError(e)); });
  }, [departmentId]);

  // Nobody without a right to see them gets a senior matrix from the server, and then the choice is not offered.
  useEffect(() => { trainingComplianceApi.positions(undefined, true).then(setSeniors).catch(() => setSeniors([])); }, []);

  const seniorInView = senior ? seniors.find((x) => x.id === seniorId) ?? seniors[0] : undefined;
  const activeId = senior ? seniorInView?.id ?? "" : positionId;
  const activeDepartment = senior ? seniorInView?.departmentId ?? "" : departmentId;
  // A senior matrix is one person's: there is nobody to search for or to filter.
  const activeSearch = senior ? "" : search;
  const activeStatus = senior ? "" : status;
  const activeGaps = !senior && gapsOnly;
  const asked = { departmentId: activeDepartment || undefined, positionId: activeId, search: activeSearch || undefined, status: activeStatus || undefined, gapsOnly: activeGaps };

  const load = useCallback(() => {
    if (!activeId) return;
    const token = ++request.current;
    setLoading(true);
    setError("");
    trainingComplianceApi
      // The people of the server's page are not drawn: the columns are Work Positions.
      .matrixCompletion({ departmentId: activeDepartment || undefined, positionId: activeId, search: activeSearch || undefined, status: activeStatus || undefined, gapsOnly: activeGaps, page: 1, limit: 1, columnPage: 1, columnLimit: ALL_ROWS })
      .then((res) => { if (token === request.current) setResult(res); })
      .catch((e) => { if (token !== request.current) return; setResult(undefined); setError(trainingError(e) === "TRAINING_MATRIX_TOO_LARGE" ? "This matrix or Work Position is too large to show at once. Narrow it with the search." : trainingError(e)); })
      .finally(() => { if (token === request.current) setLoading(false); });
  }, [activeDepartment, activeId, activeSearch, activeStatus, activeGaps]);
  useEffect(() => { const t = setTimeout(load, activeSearch ? 300 : 0); return () => clearTimeout(t); }, [load, activeSearch]);
  // A change made by anyone refreshes the matrix.
  useEntityChanged(["TRAINING"], load, { enabled: Boolean(activeId) });

  const columnsInView = result?.columns ?? [];

  const viewSwitch = (id: string) => <TabNav tabs={VIEWS} activeTab={view} onChange={(next) => setView(next as "rows" | "people")} variant="pill" layoutId={id} ariaLabel={__ariaTr("Matrix completion view")} tabIdPrefix={`${id}-tab`} panelIdPrefix={`${id}-panel`}
    className="h-9 flex-nowrap items-stretch [&>div]:h-full [&>div]:flex-nowrap [&_[role=tab]]:py-0 [&_[aria-selected=false]]:text-slate-600" />;
  const matrixFilter: ReportSelectFilter = { id: "matrix", label: tr("Matrix"), value: senior ? "senior" : "", options: [{ label: tr("Department matrix"), value: "" }, { label: tr("Senior management"), value: "senior" }], onChange: (v) => { setSenior(v === "senior"); setResult(undefined); setError(""); } };
  const filters: ReportSelectFilter[] = senior ? [
    matrixFilter,
    { id: "position", label: tr("Work Position"), value: activeId, options: seniors.map((p) => ({ raw: true, label: p.name, value: p.id })), onChange: (v) => { if (v) setSeniorId(v); } },
  ] : [
    ...(seniors.length > 0 ? [matrixFilter] : []),
    departmentFilter,
    // A Work Position is always chosen: an emptied filter keeps the one in view.
    { id: "position", label: tr("Work Position"), value: positionId, options: positions.map((p) => ({ raw: true, label: `${p.code === "ALL" ? tr("All") : p.name} (${p.peopleCount})`, value: p.id })), onChange: (v) => { if (v) setPositionId(v); } },
    // These two choose people, so they only work in By position. They stay in place in the other view: nothing under the pointer moves when the view is switched.
    { id: "state", label: "State", value: view === "rows" ? "" : status, disabled: view === "rows", options: [{ label: "All", value: "" }, ...STATES.map((s) => ({ label: STATE_LABEL[s], value: s }))], onChange: setStatus },
    { id: "gaps", label: tr("Gap analysis"), value: view === "rows" || !gapsOnly ? "" : "1", disabled: view === "rows", options: [{ label: "Everyone", value: "" }, { label: tr("Only people with a gap"), value: "1" }], onChange: (v) => setGapsOnly(v === "1") },
  ];
  const totals = result?.summary;
  const everyone = !senior && positions.find((p) => p.id === positionId)?.code === "ALL";
  const noRows = Boolean(result) && !loading && columnsInView.length === 0;
  const allPositions = result?.positionColumns ?? [];
  const ticked = allPositions.filter((p) => p.ticked);
  const shownPositions = requiredOnly && ticked.length > 0 ? ticked : allPositions;
  // The view slides in from the side its tab is on.
  const slide = reducedMotion ? 0 : view === "people" ? 24 : -24;
  const print = async () => {
    try {
      const file = await trainingComplianceApi.printCompletion(asked);
      saveBlob(file, file.name);
    } catch (e) {
      setError(trainingError(e));
    }
  };

  // A department with no effective matrix keeps the filters, so that another one can be chosen.
  const noMatrix = Boolean(result) && !result?.hasEffectiveMatrix;
  usePrintAction(registerPrint, Boolean(activeId) && !noMatrix, print);

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <ReportListToolbar
        framed={false}
        flush
        bare
        searchPlaceholder={tr("Search employee…")}
        search={search}
        onSearch={setSearch}
        hideSearch={senior}
        filters={filters}
        hasActiveFilters={hasFilterValue(activeSearch, activeStatus, activeGaps)}
        onClear={() => { setSearch(""); setStatus(""); setGapsOnly(false); }}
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
              ) : result && allPositions.length === 0 && !loading ? (
                <TableEmptyState title={tr("Nothing to show")} description={tr("No person holds this Work Position, or nobody matches the filters.")} />
              ) : (
                <>
                  {ticked.length > 0 && ticked.length < allPositions.length && (
                    <label className="flex justify-end gap-2 text-sm text-slate-700">
                      <Checkbox checked={requiredOnly} onChange={setRequiredOnly} />
                      {tr("Only Work Positions with a requirement")}
                    </label>
                  )}
                  <CompletionHeatmap positions={shownPositions} columns={columnsInView} loading={loading} onPick={(personId, rowId) => setPicked({ personId, rowId })} />
                </>
              )}
              {!noRows && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-medium text-slate-700">
                  <p>
                    {trFormat("{count} rows", { count: columnsInView.length })}
                    {totals ? ` · ${trFormat("{count} people", { count: totals.people })} · ${trFormat("{ready} ready", { ready: totals.ready })} · ${trFormat("{count} with a gap", { count: totals.withGap })}` : ""}
                  </p>
                  <CompletionKey notRequired={view === "people"} vacant={view === "people"} />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>}
      </ReportListToolbar>
      {picked && <CompletionCellDrawer departmentId={activeDepartment} personId={picked.personId} rowId={picked.rowId} onClose={() => setPicked(undefined)} />}
    </div>
  );
}
