import { Popover } from "@/components/ui/popover";
import { trFormat as __ariaTrFormat } from "@/i18n";
import { TrainingPersonName } from "@/components/training/TrainingPersonName";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePersistedState } from "@/hooks/usePersistedState";
import { fetchAllPages, useAllMatching } from "@/hooks/useAllMatching";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormModal } from "@/components/ui/modal/FormModal";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { Info } from "lucide-react";
import { hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { usePrintAction, type RegisterPrint } from "@/features/training-activities/compliance/usePrintAction";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { useTableRequest } from "@/hooks/useTableRequest";
import { useServerTable } from "@/hooks/useServerTable";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { trainingActivitiesApi, trainingComplianceApi, trainingError, type TrainingGap, type TrainingGapTrainings, type TrainingPlannedSession } from "@/api/trainingActivities";
import { day, localized, saveBlob } from "@/utils/labels/trainingLabels";
import { tr, trFormat } from "@/i18n";
import { statusColors } from "@/components/ui/badge/statusColors";
import type { BadgeColor } from "@/components/ui/badge/Badge";
import { StatGroup } from "@/components/ui/stat-card/StatCard";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { TableExportButton } from "@/components/ui/table/TableExportButton";

const STATUS_LABEL: Record<string, string> = localized({ MISSING: "Not trained", UPDATE_NEEDED: "New revision not trained", DUE: "Training due again", OK: "Trained" });
const STATUS_COLOR = statusColors("MISSING", "UPDATE_NEEDED", "DUE", "OK") as Record<string, BadgeColor>;
const trainingKey =(g: TrainingGap) => `${g.code ?? ""}|${g.title}`;
/** How many trainings of a mixed choice are offered to keep; "select all" can bring far more. */
const KEEP_CHOICES = 5;
const rowKey = (g: TrainingGap) => `${g.pid}|${trainingKey(g)}`;

/**
 * Every requirement of the effective matrix for every employee of the department, one line each, with what is missing or due. The rows for all employees (the factory-wide ones that Quality
 * Assurance requires, and the department-wide ones the head of department ticked) apply to every employee, with or without a Work Position; the others to the holders of the Work Position. A new
 * employee has a blue mark, a person without a Work Position an amber one. People who miss the same training can be chosen and added to a planned training activity, or a new one is started for them.
 */
export function ComplianceGapsTab({ departmentId, departmentFilter, registerPrint }: { departmentId: string; departmentFilter: ReportSelectFilter; registerPrint?: RegisterPrint }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermission } = usePermissions();
  const canOrganize = hasPermission("training.activity.organize");
  const [status, setStatus] = usePersistedState("training.compliance.gaps.status", "");
  const [fresh, setFresh] = usePersistedState("training.compliance.gaps.new", "");
  const [summaryError, setSummaryError] = useState("");
  const [actionError, setError] = useState("");
  const [picked, setPicked] = useState<Record<string, TrainingGap>>({});
  const [adding, setAdding] = useState(false);
  const [planned, setPlanned] = useState<TrainingPlannedSession[]>();
  const [busy, setBusy] = useState("");
  // the required training chosen in the filter ("" is all of them)
  const [rowId, setRowId] = useState("");
  const [trainings, setTrainings] = useState<TrainingGapTrainings>();
  const [countingGaps, setCountingGaps] = useState(true);

  const request = useCallback(
    (params: Record<string, string | number | boolean | undefined>) =>
      trainingComplianceApi.coverage(params as Record<string, string | number | undefined>),
    [],
  );
  const { fetcher, error: listError } = useTableRequest(request, trainingError);
  const error = listError || summaryError || actionError;
  const extra = useMemo(() => ({ departmentId: departmentId || undefined, status: status || undefined, newOnly: fresh === "yes" ? true : undefined, rowId: rowId || undefined }), [departmentId, status, fresh, rowId]);
  const table = useServerTable<TrainingGap>({ persistKey: "training.compliance.gaps", liveTypes: ["TRAINING"], fetcher, defaultSortBy: "status", extraParams: extra, initialItemsPerPage: 10, syncToUrl: false });
  useEffect(() => {
    setRowId("");
    // The figures of the department before stay until the new ones arrive.
    setCountingGaps(true);
    setSummaryError("");
    let active = true;
    trainingComplianceApi.gapTrainings(departmentId || undefined)
      .then((result) => {
        if (!active) return;
        setTrainings(result);
        setSummaryError("");
      })
      .catch((e) => {
        if (!active) return;
        setTrainings(undefined);
        setSummaryError(trainingError(e));
      })
      .finally(() => { if (active) setCountingGaps(false); });
    return () => { active = false; };
  }, [departmentId]);
  const print = async () => {
    try {
      const file = await trainingComplianceApi.printGaps({ departmentId: departmentId || undefined, status: status || undefined, newOnly: fresh === "yes" ? true : undefined, search: table.searchQuery || undefined, rowId: rowId || undefined });
      saveBlob(file, file.name);
      setError("");
    } catch (e) {
      setError(trainingError(e));
    }
  };
  usePrintAction(registerPrint, trainings?.matrixVersionNo != null, print);
  const totalMissing = (trainings?.data ?? []).reduce((sum, t) => sum + t.missing, 0);
  const totalUpdate = (trainings?.data ?? []).reduce((sum, t) => sum + (t.updateNeeded ?? 0), 0);
  const totalDue = (trainings?.data ?? []).reduce((sum, t) => sum + t.due, 0);
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  // what is chosen: lines that miss the same training (a person is added to a session of one training)
  const chosen = Object.values(picked);
  // the trainings in what is chosen, the most chosen first: with more than one, the person is told which and can keep one
  const chosenTrainings = [...chosen.reduce((all, g) => {
    const key = trainingKey(g);
    const found = all.get(key) ?? { key, name: `${g.code ? `${g.code} — ` : ""}${g.title}`, lines: 0 };
    return all.set(key, { ...found, lines: found.lines + 1 });
  }, new Map<string, { key: string; name: string; lines: number }>()).values()].sort((a, b) => b.lines - a.lines);
  const sameTraining = chosenTrainings.length === 1;
  const keepOnly = (key: string) => setPicked((old) => Object.fromEntries(Object.entries(old).filter(([, g]) => trainingKey(g) === key)));
  // The header box acts on every line that is not done and matches the search and the filters, on all the pages (the server pages the list): they are read when the box is ticked.
  const shown = table.items.filter((g) => g.status !== "OK");
  const matching = useAllMatching<TrainingGap>(`${table.searchQuery}|${table.sortConfig.key}|${table.sortConfig.direction}|${JSON.stringify(extra)}`, () => fetchAllPages(async (pageNo) => {
    const result = await trainingComplianceApi.coverage({ ...extra, search: table.searchQuery || undefined, sortBy: table.sortConfig.key, sortDirection: table.sortConfig.direction, page: pageNo, limit: 100 } as unknown as Record<string, string | number | undefined>);
    return { items: result.data.filter((g) => g.status !== "OK"), totalPages: result.pagination.totalPages };
  }));
  const everyone = matching.known ?? (table.totalItems <= table.items.length ? shown : undefined);
  const allShown = !!everyone && everyone.length > 0 && everyone.every((g) => picked[rowKey(g)]);
  const toggle = (g: TrainingGap) => setPicked((old) => { const next = { ...old }; if (next[rowKey(g)]) delete next[rowKey(g)]; else next[rowKey(g)] = g; return next; });
  const toggleAll = async () => {
    if (matching.busy) return;
    if (allShown && everyone) { setPicked((old) => { const next = { ...old }; everyone.forEach((g) => delete next[rowKey(g)]); return next; }); return; }
    const all = await matching.loadAll();
    setPicked((old) => { const next = { ...old }; all.forEach((g) => { next[rowKey(g)] = g; }); return next; });
  };

  useEffect(() => {
    setPlanned(undefined);
    if (!adding || chosen.length === 0) return;
    let active = true;
    trainingComplianceApi.plannedTrainings({ topicName: chosen[0].tname ?? undefined, documentNumber: chosen[0].dnum ?? undefined })
      .then((sessions) => {
        if (!active) return;
        setPlanned(sessions);
        setError("");
      })
      .catch((e) => {
        if (!active) return;
        setError(trainingError(e));
        setPlanned([]);
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding]);
  const allNew = chosen.length > 0 && chosen.every((g) => g.isNew);
  const addTo = async (session: TrainingPlannedSession) => {
    setBusy(session.sessionId);
    try {
      await trainingActivitiesApi.addParticipants(session.activityId, { sessionId: session.sessionId, personUserIds: [...new Set(chosen.map((g) => g.pid))], reason: allNew ? tr("Initial training of new employees") : tr("Training required by the matrix") });
      showToast({ type: "success", title: tr("People added"), message: trFormat("{count} people were added to training {number}.", { count: new Set(chosen.map((g) => g.pid)).size, number: session.trainingNumber }) });
      setPicked({});
      setAdding(false);
      table.reload();
    } catch (e) {
      showToast({ type: "error", title: tr("People not added"), message: trainingError(e) });
    } finally {
      setBusy("");
    }
  };
  const create = () => {
    const first = chosen[0];
    const people = [...new Map(chosen.map((g) => [g.pid, g])).values()];
    const query = new URLSearchParams();
    if (allNew) query.set("kind", "INITIAL");
    query.set("topic", first.tname ?? first.title);
    for (const p of people) { query.append("person", p.pid); query.append("personName", p.fullName); query.append("personCode", p.employeeCode ?? ""); }
    query.set("reason", allNew ? tr("Initial training of new employees") : tr("Training required by the matrix"));
    navigate(`/training-management/activities/new?${query.toString()}`);
  };

  const columns: DataTableColumn<TrainingGap>[] = [
    { id: "rowNo", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "employeeCode", header: tr("Employee ID"), sort: sorted("employeeCode"), cell: (g) => g.employeeCode ?? "—" },
    { id: "name", header: "Full Name", sort: sorted("fullName"), cell: (g) => <TrainingPersonName fullName={g.fullName} avatar={g.avatar} /> },
    { id: "account", header: tr("Account Status"), cell: (g) => (g.suspended ? <Badge color="amber">{tr("Account suspended")}</Badge> : "—") },
    { id: "newEmployee", header: tr("New employee"), cell: (g) => (g.isNew ? <Badge color="blue">{tr("New employee")}</Badge> : "—") },
    { id: "position", header: tr("Work Position"), sort: sorted("positionName"), cell: (g) => (g.noRole ? <Badge color="amber">{tr("No Work Position")}</Badge> : g.positionName ?? "—") },
    { id: "topic", header: tr("Required training"), sort: sorted("title"), cell: (g) => <div className="max-w-80 whitespace-normal">{g.code ? `${g.code} — ` : ""}{g.title}{g.allEmployees && <Badge color="slate" size="sm">{tr("All employees")}</Badge>}</div> },
    { id: "annual", header: "Annual", sort: sorted("annualRequired"), cell: (g) => (g.annualRequired ? tr("Yes") : tr("No")) },
    { id: "last", header: tr("Last trained"), sort: sorted("lastDone"), cell: (g) => day(g.lastDone) },
    { id: "status", header: "Status", sort: sorted("status"), cell: (g) => <Badge color={STATUS_COLOR[g.status]}>{STATUS_LABEL[g.status]}</Badge> },
  ];
  const { layout, control } = useCustomColumnLayout("training.compliance.coverage", columns);
  const filters: ReportSelectFilter[] = [
    departmentFilter,
    // each choice says how many people miss it
    { id: "training", label: tr("Required training"), value: rowId, options: [{ label: tr("All required trainings"), value: "" }, ...(trainings?.data ?? []).map((t) => ({ raw: true, label: `${t.code ? `${t.code} ` : ""}${t.title} (${t.people})`, value: t.id }))], onChange: (v) => { setRowId(v); table.setCurrentPage(1); } },
    { id: "status", label: "Status", value: status, options: [{ label: "All", value: "" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => { setStatus(v); table.setCurrentPage(1); } },
    { id: "new", label: "Employees", value: fresh, options: [{ label: "All", value: "" }, { label: tr("New employees only"), value: "yes" }], onChange: (v) => { setFresh(v); table.setCurrentPage(1); } },
  ];
  const selection = canOrganize ? {
    visible: true,
    header: <Checkbox checked={allShown} disabled={matching.busy} onChange={() => void toggleAll()} aria-label={tr("Select all the lines that are not done")} />,
    cell: (g: TrainingGap) => (g.status === "OK" ? null : <Checkbox checked={Boolean(picked[rowKey(g)])} onChange={() => toggle(g)} aria-label={__ariaTrFormat("Select {v1}: {v2}", { v1: g.fullName, v2: g.title })} />),
  } : undefined;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {trainings && trainings.data.length > 0 && (
        <StatGroup
          size="sm"
          loading={countingGaps}
          items={[
            { label: tr("Required training with a gap"), value: trainings.data.length },
            { label: tr("not trained"), value: totalMissing, tone: totalMissing > 0 ? "danger" : "neutral" },
            { label: tr("new revision not trained"), value: totalUpdate, tone: totalUpdate > 0 ? "warning" : "neutral" },
            { label: tr("training due again"), value: totalDue, tone: totalDue > 0 ? "warning" : "neutral" },
          ]}
        />
      )}
      <ReportListToolbar
        framed={false}
        flush
        bare
        searchPlaceholder={tr("Search employee or training…")}
        search={table.searchQuery}
        onSearch={(v) => { table.setSearchQuery(v); table.setCurrentPage(1); }}
        filters={filters}
        hasActiveFilters={hasFilterValue(table.searchQuery, status, fresh, rowId)}
        onClear={() => { setStatus(""); setFresh(""); setRowId(""); table.setSearchQuery(""); table.setCurrentPage(1); }}
        customControl={<div className="flex items-center gap-2"><TableExportButton dataset="training-gaps" title={tr("Training Gaps")} totalRecords={table.totalItems} params={table.listParams} />{control}</div>}
      >
      <div className="space-y-3">
      <Popover
        trigger={<><Info className="h-4 w-4 shrink-0" aria-hidden="true" />{tr("New employee")} / {tr("No Work Position")}</>}
        triggerClassName="min-h-11 gap-2 text-xs text-slate-600 md:min-h-9"
        triggerAriaLabel={`${tr("New employee")} / ${tr("No Work Position")}`}
        contentClassName="w-96"
        content={<div className="space-y-2 leading-relaxed">
          <p><Badge color="blue">{tr("New employee")}</Badge> {tr("started in the last days that Training Properties allows.")}</p>
          <p><Badge color="amber">{tr("No Work Position")}</Badge> {tr("has no Work Position yet: only the trainings for all employees apply until a job assignment gives one.")}</p>
        </div>}
      />
      {canOrganize && chosen.length > 0 && (
        <WarningBanner variant={sameTraining ? "success" : "warning"} role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1">
              {trFormat("{count} lines chosen", { count: chosen.length })}
              {sameTraining
                ? `: ${chosenTrainings[0].name}`
                : trFormat(", of {trainings} different trainings. A training session teaches one training, so people can only be added when all lines are of the same one.", { trainings: chosenTrainings.length })}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline-emerald" onClick={() => setPicked({})}>{tr("Clear selection")}</Button>
              <Button size="sm" disabled={!sameTraining} onClick={() => setAdding(true)}>{tr("Add to a Training")}</Button>
            </span>
          </div>
          {!sameTraining && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="font-semibold">{tr("Keep only:")}</span>
              {chosenTrainings.slice(0, KEEP_CHOICES).map((t) => (
                <Button key={t.key} size="sm" variant="outline" onClick={() => keepOnly(t.key)}>{t.name} ({t.lines})</Button>
              ))}
              {chosenTrainings.length > KEEP_CHOICES && <span>{trFormat("and {count} more: use the Required training filter.", { count: chosenTrainings.length - KEEP_CHOICES })}</span>}
            </div>
          )}
        </WarningBanner>
      )}
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <DataTable
            rows={table.items}
            getRowKey={(g) => rowKey(g)}
            isLoading={table.isLoading}
            columns={columns}
            columnLayout={layout}
            selection={selection}
            emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("The department needs an effective matrix; the rows for all employees apply to everyone, the others to the holders of a Work Position.")} />}
            pagination={
              table.totalItems > 0 ? (
                <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} />
              ) : undefined
            }
          />
        </div>
      </div>
      </ReportListToolbar>

      <FormModal isOpen={adding} onClose={() => setAdding(false)} onConfirm={() => setAdding(false)} confirmText="Close" size="xl" title={chosen[0] ? `Add to a training: ${chosen[0].title}` : "Add to a training"}
        description={`${new Set(chosen.map((g) => g.pid)).size} people miss this training. Add them to a planned training (the list is not confirmed yet), or start a new training for them. Quality Assurance gives the training number of the initial and periodic training.`}>
        {!planned ? <SectionLoading text="Loading…" /> : (
          <div className="space-y-3">
            {planned.length === 0 && <p className="text-sm text-slate-500">{tr("No planned training covers it yet.")}</p>}
            {planned.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {planned.map((a) => (
                  <li key={a.sessionId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                    <div className="min-w-0">
                      <button type="button" className="font-medium text-emerald-700 hover:underline" onClick={() => navigate(`/training-management/activities/${a.activityId}`)}>{a.trainingNumber}</button>
                      <span className="ml-2 text-slate-800">{a.trainingTopics}</span>
                      <span className="ml-2 text-xs text-slate-500">{tr("Session")} {a.sessionNo}{a.scheduledOn ? `, ${day(a.scheduledOn)}` : ""}, {a.participants} {tr("people")}</span>
                    </div>
                    {a.canAdd ? <Button size="sm" loading={busy === a.sessionId} onClick={() => void addTo(a)}>{tr("Add to This Training")}</Button> : <Badge color="slate">{tr("The list is confirmed")}</Badge>}
                  </li>
                ))}
              </ul>
            )}
            <div><Button size="sm" variant="outline-emerald" onClick={create}>{tr("Create a Training for Them")}</Button></div>
          </div>
        )}
      </FormModal>
    </div>
  );
}
