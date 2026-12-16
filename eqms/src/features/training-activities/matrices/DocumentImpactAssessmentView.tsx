import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ROUTES } from "@/config/routes";
import { IconAlertTriangle, IconCircleOpenArrowRight, IconEye, IconInfoCircle, IconListCheck, IconPhotoSensor } from "@tabler/icons-react";
import { usePersistedState } from "@/hooks/usePersistedState";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Badge } from "@/components/ui/badge/Badge";
import { FormModal } from "@/components/ui/modal/FormModal";
import { VisibilityOptions } from "@/components/ui/radio/VisibilityOptions";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast/Toast";
import { useServerTable } from "@/hooks/useServerTable";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { dictionaryApi } from "@/api/dictionary";
import { trainingError, trainingFollowUpApi, type TrainingImpactContext, type TrainingImpactRow } from "@/api/trainingActivities";
import { ImpactPositionsTable } from "./ImpactPositionsTable";
import { GsapReveal } from "@/components/ui/GsapReveal";
import { RequiredPeopleDialog } from "@/components/training/RequiredPeopleDialog";
import { departmentOptions, useOwnDepartment } from "@/features/training-activities/shared/useOwnDepartment";
import { usePermissions } from "@/hooks/usePermissions";
import { useTrainingRowMenu } from "@/components/training/useTrainingRowMenu";
import { STATUS_COLOR, STATUS_LABEL, statusChange, trainingBreadcrumbs, TRAINING_PAGES, when } from "@/utils/labels/trainingLabels";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { WaitingTabsFrame } from "@/components/ui/tabs/WaitingTabsFrame";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { TableExportButton } from "@/components/ui/table/TableExportButton";

/** What is left to do on a line, in words; the server sends the machine value. */
export const NEXT_ACTION_LABEL: Record<string, string> = {
  ASSESS: "Assess the impact",
  UPDATE_MATRIX: "Update the matrix",
  SEND_LIST: "Send the list of people to Document Control",
  AWAITING_LIST: "Waiting for the department to send its list",
  AWAITING_ASSESSMENT: "Waiting for the department to assess",
  DEVIATION: "Implemented before the assessment",
};
export const IMPACT_LABEL: Record<string, string> = { PENDING: "Pending Impact Assessment", MATRIX_UPDATE_PENDING: "Pending Matrix Update", DONE: "Done" };
export const IMPACT_COLOR: Record<string, "red" | "amber" | "emerald"> = { PENDING: "red", MATRIX_UPDATE_PENDING: "amber", DONE: "emerald" };
export const OUTCOME_LABEL: Record<string, string> = {
  MATRIX_UPDATE_NEEDED: "The matrix must be updated",
  MATRIX_ALREADY_COVERS: "The effective matrix already covers the document",
  NO_TRAINING_IMPACT: "No training impact",
  /** What the person answers: the server turns it into one of the two matrix outcomes above. */
  TRAINING_NEEDED: "Training is needed on the document",
};

/**
 * The documents that were issued or revised and need training, one line each, with what the department has done about the training matrix (SOP.0003 5.3.1: when a document is
 * issued, the department assesses the training impact, names the Work Positions to be trained and updates the matrix). The assessment is signed. "Pending Matrix Update" ends by
 * itself when an effective matrix of the department contains the document.
 */
export function DocumentImpactAssessmentView() {
  const own = useOwnDepartment();
  const { hasPermission } = usePermissions();
  if (!own.loaded) return <SectionLoading text="Loading…" />;
  // "All departments" is offered only to a person who holds the all-department scope (the server refuses anybody else)
  return <DocumentImpactAssessment ownDepartmentId={own.id} canSeeAll={hasPermission("training.scope.all") || hasPermission("training.scope.view_all")} />;
}

/** The value of the Department filter that lists every department (never a department id). */
const ALL_DEPARTMENTS = "ALL";

function DocumentImpactAssessment({ ownDepartmentId, canSeeAll }: { ownDepartmentId: string; canSeeAll: boolean }) {
  // the department the filter opens on: the person's own; a person without one who may see every department opens on all of them
  const startDepartment = ownDepartmentId || (canSeeAll ? ALL_DEPARTMENTS : "");
  const navigate = useNavigate();
  const { showToast } = useToast();
  // every document of the department is listed by default (what the department can still act on comes first); the department is the person's own, and any other department can be chosen to look at (read only)
  const [status, setStatus] = usePersistedState("training.documentImpactAssessment.impactStatus", "");
  const [needs, setNeeds] = usePersistedState("training.documentImpactAssessment.needs", "");
  const [departments, setDepartments] = useState<{ label: string; value: string }[]>([]);
  const [chosenDepartmentId, setDepartmentId] = useState(startDepartment);
  // DEC-TRAINING-2026-12-01-02: every department can be chosen to look at its lines; what a line opens is up to the server (canOpen)
  // "Waiting for me" is about the person's own department (what the menu number counts), so the Department filter shows it and is locked there
  const waiting = useWaitingForMe("training-document-impact-assessment", () => table.setCurrentPage(1));
  const departmentId = waiting.on ? ownDepartmentId : chosenDepartmentId;
  const [activityStatus, setActivityStatus] = usePersistedState("training.documentImpactAssessment.activityStatus", "");
  const [error, setError] = useState("");
  const [assessing, setAssessing] = useState<{ row: TrainingImpactRow; context: TrainingImpactContext }>();
  const [outcome, setOutcome] = useState("");
  const [positionIds, setPositionIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [listLine, setListLine] = useState<TrainingImpactRow>();
  const [signing, setSigning] = useState(false);
  const [deviation, setDeviation] = useState<TrainingImpactRow>();

  // a filter remembered from before ("Can still be assessed" was a group, now each action of the column is a value): a value that is no longer offered is dropped
  useEffect(() => { if (needs && !(needs in NEXT_ACTION_LABEL)) setNeeds(""); }, [needs, setNeeds]);
  useEffect(() => { dictionaryApi.getDepartments().then((l) => setDepartments(l.map((d) => ({ raw: true, label: d.name, value: d.id })))).catch(() => setDepartments([])); }, []);

  const fetcher = useCallback(
    (params: Record<string, string | number | boolean | undefined>) =>
      // a person whose account has no department of the list sees a prompt to choose one, not an error: nothing is asked of the server until a department is chosen
      !params.departmentId && !params.allDepartments
        ? Promise.resolve({ data: [], pagination: { page: 1, limit: Number(params.limit) || 10, total: 0, totalPages: 1 } })
        : trainingFollowUpApi.documentImpactAssessments(params).then((page) => { setError(""); return page; }).catch((e) => { setError(trainingError(e)); throw e; }),
    [],
  );
  const all = departmentId === ALL_DEPARTMENTS && canSeeAll;
  const extra = useMemo(() => ({ departmentId: all ? undefined : departmentId || undefined, allDepartments: all || undefined, status: status || undefined, needs: needs || undefined, activityStatus: activityStatus || undefined }), [all, departmentId, status, needs, activityStatus]);
  const table = useServerTable<TrainingImpactRow>({ persistKey: "training.documentImpactAssessment.list", liveTypes: ["TRAINING"], fetcher,
    // no column is the default sort: the server lists what the department can still act on first, then the deviations, then what is done (a sort by the code of the status would put "DONE" first)
    defaultSortBy: "", extraParams: { ...extra, ...waiting.params }, initialItemsPerPage: 10, syncToUrl: false });
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const open = async (row: TrainingImpactRow) => {
    try {
      const context = await trainingFollowUpApi.impactContext(row.id);
      setOutcome(""); setPositionIds([]);
      setAssessing({ row, context });
    } catch (e) {
      showToast({ type: "error", title: tr("Cannot open"), message: trainingError(e) });
    }
  };
  // the detail (and every action) is for the own department or for a person who may see all departments; another department is only listed
  // the detail screen sends the person here to assess (?assess=) or to send the list (?list=): the line is opened and the parameter is dropped
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const assessId = searchParams.get("assess"), listId = searchParams.get("list");
    const lineId = assessId ?? listId;
    if (!lineId) return;
    setSearchParams({}, { replace: true });
    trainingFollowUpApi.impactDetail(lineId).then((row) => { if (assessId) void open(row); else setListLine(row); })
      .catch((e) => showToast({ type: "error", title: tr("Cannot open"), message: trainingError(e) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const rowMenu = useTrainingRowMenu(table.items, (r) => !r.canOpen ? [] : [
    { label: tr("View Details"), icon: <IconInfoCircle className="h-4 w-4" />, onClick: () => navigate(`/training-management/document-impact-assessment/${r.id}`) },
    ...(r.canAssess ? [{ label: r.impactStatus === "PENDING" ? tr("Assess Impact") : tr("Assess Again"), icon: <IconCircleOpenArrowRight className="h-4 w-4" />, onClick: () => void open(r) }] : []),
    ...(r.deviation ? [{ label: tr("Handle as a Deviation"), icon: <IconAlertTriangle className="h-4 w-4" />, onClick: () => setDeviation(r) }] : []),
    ...(r.needsTraining ? [{ label: r.canSendList ? (r.listPending ? tr("Send the list to DCO") : tr("People to Be Trained")) : tr("View People to Be Trained"), icon: <IconListCheck className="h-4 w-4" />, onClick: () => setListLine(r) }] : []),
    ...(r.activityId ? [{ label: tr("View Training Activity"), icon: <IconPhotoSensor className="h-4 w-4" />, onClick: () => navigate(`/training-management/activities/${r.activityId}`) }] : []),
  ]);

  const columns: DataTableColumn<TrainingImpactRow>[] = [
    { id: "rowNo", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "documentNumber", header: tr("Document Number"), sort: sorted("documentNumber"), cell: (r) => (r.documentId && r.documentNumber ? <button type="button" className="font-medium text-emerald-600 hover:text-emerald-700 hover:underline text-left" onClick={() => navigate(ROUTES.DOCUMENTS.DETAIL(r.documentId))}>{r.documentNumber}</button> : <span className="font-medium text-slate-900">{r.documentNumber ?? "—"}</span>) },
    { id: "documentName", header: tr("Document Name"), sort: sorted("documentName"), cell: (r) => <div className="max-w-80 whitespace-normal">{r.documentName ?? "—"}</div> },
    { id: "revision", header: tr("Revision Number"), sort: sorted("revisionNumber"), cell: (r) => (r.revisionId && r.revisionNumber ? <button type="button" className="font-medium text-emerald-600 hover:text-emerald-700 hover:underline text-left" onClick={() => navigate(ROUTES.DOCUMENTS.REVISIONS.DETAIL(r.revisionId!))}>{r.revisionNumber}</button> : r.revisionNumber ?? "—") },
    { id: "training", header: tr("Training Number"), sort: sorted("trainingNumber"), cell: (r) => (r.activityId && r.trainingNumber ? <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(`/training-management/activities/${r.activityId}`)}>{r.trainingNumber}</button> : "—") },
    { id: "department", header: tr("Department"), sort: sorted("departmentName"), cell: (r) => r.departmentName ?? "—" },
    { id: "activity", header: tr("Training Status"), sort: sorted("activityStatus"), cell: (r) => (r.activityStatus ? <Badge color={STATUS_COLOR[r.activityStatus] ?? "slate"}>{STATUS_LABEL[r.activityStatus] ?? r.activityStatus}</Badge> : "—") },
    { id: "impact", header: tr("Impact on the Matrix"), sort: sorted("impactStatus"), cell: (r) => <Badge color={IMPACT_COLOR[r.impactStatus]}>{IMPACT_LABEL[r.impactStatus]}</Badge> },
    { id: "next", header: tr("Action Needed"), cell: (r) => (NEXT_ACTION_LABEL[r.nextAction ?? ""] ? <div className="max-w-56 whitespace-normal text-slate-800">{tr(NEXT_ACTION_LABEL[r.nextAction ?? ""])}</div> : "—") },
    { id: "outcome", header: "Assessment", cell: (r) => (r.outcome ? <div className="max-w-72 whitespace-normal">{OUTCOME_LABEL[r.outcome]}<div className="text-xs text-slate-500">{r.assessedByName} · {when(r.assessedAt)}</div></div> : "—") },
  ];
  const { layout, control } = useCustomColumnLayout("training.document.impact.assessment", columns, rowMenu.action);
  const filters: ReportSelectFilter[] = [
    { id: "department", label: "Department", value: departmentId, disabled: waiting.on, options: canSeeAll ? [{ label: tr("All departments"), value: ALL_DEPARTMENTS }, ...departments] : departmentOptions(departments, ownDepartmentId), onChange: (v) => { setDepartmentId(v); table.setCurrentPage(1); } },
    {
      id: "needs", label: tr("Action Needed"), value: needs,
      // the same words as the column of that name: what the filter offers is what the column shows
      options: [{ label: "All", value: "" }, ...Object.entries(NEXT_ACTION_LABEL).map(([value, label]) => ({ label: tr(label), value }))],
      onChange: (v) => { setNeeds(v); table.setCurrentPage(1); },
    },
    waiting.assignedFilter,
    { id: "activityStatus", label: tr("Training Status"), value: activityStatus, options: [{ label: tr("All statuses"), value: "" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => { setActivityStatus(v); table.setCurrentPage(1); } },
    { id: "status", label: "Impact", value: status, options: [{ label: "All", value: "" }, { label: tr("Not done yet"), value: "OPEN" }, ...Object.entries(IMPACT_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => { setStatus(v); table.setCurrentPage(1); } },
  ];

  // the reason given when signing is the basis of the assessment (SOP.0003 5.3.1); it is kept with the assessment and in the signature
  // DEC-TRAINING-2026-12-01-01: only "No training impact" is signed; "Training is needed" is saved at once (the list sent to Document Control and the matrix update carry the signatures)
  const submit = async (token?: string, signingReason?: string) => {
    if (!assessing) return;
    setSaving(true);
    try {
      await trainingFollowUpApi.assess(assessing.row.id, { outcome, reason: signingReason?.trim() || undefined, positionIds: needsPositions ? positionIds : [], signatureToken: token });
      // "Training is needed" is not finished here: the people go on the list and the department sends it to Document Control (the dialog opens next), so the message says so
      showToast({ type: "success", title: tr("Impact assessed"), message: outcome === "NO_TRAINING_IMPACT" ? trFormat("{document} was recorded as needing no training.", { document: assessing.row.documentNumber ?? "" }) : trFormat("Next, check the people to be trained on {document} and send the list to Document Control.", { document: assessing.row.documentNumber ?? "" }) });
      setSigning(false);
      setAssessing(undefined);
      table.reload();
      // a department that needs training goes on to the list of the people to be trained, which it sends to Document Control
      if (outcome !== "NO_TRAINING_IMPACT") setListLine(assessing.row);
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
    } finally {
      setSaving(false);
    }
  };
  const needsPositions = outcome === "TRAINING_NEEDED";
  const needsSignature = outcome === "NO_TRAINING_IMPACT";
  const ready = needsPositions ? positionIds.length > 0 : outcome === "NO_TRAINING_IMPACT";
  const ctx = assessing?.context;

  return (
    <div className="flex h-full w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
      <PageHeader title={TRAINING_PAGES.documentImpactAssessment.title} breadcrumbItems={trainingBreadcrumbs(navigate, "documentImpactAssessment")} actions={<TableExportButton dataset="impact-assessments" title={TRAINING_PAGES.documentImpactAssessment.title} totalRecords={table.totalItems} params={table.listParams} />} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <WaitingTabsFrame waiting={waiting} allLabel={tr("All Document Impact Assessments")} ariaLabel={tr("Document Impact Assessment")} idPrefix="impact-assessments">
      <ReportListToolbar framed={false}
        searchPlaceholder={tr("Search document or training number…")}
        search={table.searchQuery}
        onSearch={(v) => { table.setSearchQuery(v); table.setCurrentPage(1); }}
        filters={filters} dates={[]} hasActiveFilters={Boolean(chosenDepartmentId !== startDepartment || activityStatus || status || needs || table.searchQuery)}
        onClear={() => { setDepartmentId(startDepartment); setActivityStatus(""); setStatus(""); setNeeds(""); table.setSearchQuery(""); table.setCurrentPage(1); }}
        customControl={control}
      >
        <DataTable
          rows={table.items} getRowKey={(r) => r.id} isLoading={table.isLoading}
          columns={columns} columnLayout={layout} action={rowMenu.action}
          emptyState={departmentId
            ? <TableEmptyState title={tr("Nothing waits for an assessment")} description={tr("Every new or revised document of the department has been assessed.")} />
            : <TableEmptyState title={tr("Choose a department")} description={tr("Your account is not linked to a department of the list. Choose one in the Department filter to see its documents.")} />}
          pagination={table.totalItems > 0 ? <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} /> : undefined}
        />
      </ReportListToolbar>
      </WaitingTabsFrame>
      {rowMenu.node}
      {listLine && <RequiredPeopleDialog line={listLine} onClose={() => setListLine(undefined)} onChanged={() => table.reload()} />}
      <FormModal
        isOpen={!!assessing && !signing} onClose={() => setAssessing(undefined)} title={trFormat("Impact of {document} on the Training Matrix", { document: ctx?.documentNumber ?? tr("the document") })} confirmText={needsSignature ? tr("Continue") : tr("Save")} size="3xl" confirmDisabled={!ready} isLoading={saving}
        description={ctx ? [ctx.documentName, trFormat("revision {number}", { number: ctx.revisionNumber ?? "—" }), ctx.trainingNumber].filter(Boolean).join(" · ") : undefined}
        onConfirm={() => { if (needsSignature) setSigning(true); else void submit(); }}
      >
        {ctx && (
          <div className="space-y-4 text-sm">
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
              {ctx.effectiveMatrix
                ? ctx.inEffectiveMatrix
                  ? trFormat("The effective matrix (version {version}) already has this document, for: {positions}.", { version: ctx.effectiveMatrix.versionNo, positions: ctx.positionsInMatrix.length ? ctx.positionsInMatrix.join(", ") : tr("no Work Position") })
                  : trFormat("The effective matrix (version {version}) does not have this document.", { version: ctx.effectiveMatrix.versionNo })
                : tr("The department has no effective matrix yet.")}
            </p>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 sm:text-sm">{tr("Result of the assessment")} <span className="text-red-500">*</span></p>
              {/* the two answers of SOP.0003 5.3.1 as two cards side by side, the same card the record-visibility choice of the Access Profiles uses */}
              <VisibilityOptions
                name="impact-outcome"
                ariaLabel="Result of the assessment"
                value={outcome}
                onChange={setOutcome}
                options={[
                  { value: "TRAINING_NEEDED", label: OUTCOME_LABEL.TRAINING_NEEDED, description: "Choose the Work Positions below. The system checks the effective matrix: if it already has the document for all of them, nothing is to be updated; if not, the matrix must be updated." },
                  { value: "NO_TRAINING_IMPACT", label: OUTCOME_LABEL.NO_TRAINING_IMPACT, description: "For example an editorial change that the impact assessment of Change Control found not to affect the content, requirements, responsibilities or the way of working. Give the basis in the reason of your signature." },
                ]}
              />
            </div>
            <GsapReveal show={needsPositions}>
              <div className="space-y-1.5 pb-1">
                <p className="text-xs font-medium text-slate-700 sm:text-sm">{tr("Work Positions that must be trained on the document")} <span className="text-red-500">*</span></p>
                <ImpactPositionsTable lineId={assessing!.row.id} selected={positionIds} onChange={setPositionIds} />
                <p className="text-xs text-slate-500">{tr("The matrix itself is then updated on the Training Matrix screen. This line stays \"Pending Matrix Update\" until an effective matrix has the document.")}</p>
              </div>
            </GsapReveal>
          </div>
        )}
      </FormModal>
      <FormModal
        isOpen={!!deviation} onClose={() => setDeviation(undefined)} onConfirm={() => setDeviation(undefined)} title={tr("Handle as a Deviation")} confirmText={tr("Close")} cancelText={tr("Close")} showCancel={false} size="lg"
        description={deviation ? [deviation.documentNumber, deviation.trainingNumber].filter(Boolean).join(" · ") : undefined}
      >
        {deviation && (
          <div className="space-y-3 text-sm text-slate-700">
            <p>
              {deviation.impactStatus === "PENDING"
                ? tr("This training was implemented before the impact of the document on the training matrix was assessed.")
                : tr("This training was implemented before the training matrix was updated for the document.")}{" "}
              {tr("Assess the impact and update the matrix before the training is developed and implemented.")}
            </p>
            <WarningBanner variant="warning">
              {tr("This is a deviation from the SOP. Handle it under the deviation procedure of the company. Nothing is recorded on this screen, and the assessment can no longer be made here.")}
            </WarningBanner>
          </div>
        )}
      </FormModal>
      <ESignatureModal
        isOpen={signing} onClose={() => setSigning(false)} onConfirm={async (d: { signatureToken: string; reason?: string }) => submit(d.signatureToken, d.reason)}
        actionTitle="Assess the Impact of the Document on the Training Matrix" changes={statusChange("Not assessed", OUTCOME_LABEL[outcome] ?? "—", "Impact on the matrix")}
        meaningDisplayName="Training Impact Assessed" meaningCode="TRAINING_IMPACT_ASSESSED"
        targetDetails={{ code: ctx?.documentNumber ?? "", title: ctx?.documentName ?? "", revision: ctx?.revisionNumber ?? "" }}
      />
    </div>
  );
}
