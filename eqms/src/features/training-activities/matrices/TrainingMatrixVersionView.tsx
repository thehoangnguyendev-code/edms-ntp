import type { TrainingUnit } from "@/features/training-activities/shared/trainingUnits";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { useParams, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Button } from "@/components/ui/button/Button";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { AuditTrailTab } from "@/components/audit-trail/AuditTrailTab";
import { RadioGroup } from "@/components/ui/radio";
import { FormField } from "@/components/ui/form/responsiveForm";
import { Input, Textarea } from "@/components/training/trainingFields";
import { FormModal } from "@/components/ui/modal/FormModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { Select } from "@/components/ui/select/Select";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import { documentApi } from "@/api/documents";
import {
  trainingError,
  trainingMatrixApi,
  type TrainingMatrixRow,
  type TrainingMatrixVersion,
  type TrainingPerson,
} from "@/api/trainingActivities";
import { day, trainingBreadcrumbs, statusChange } from "@/utils/labels/trainingLabels";
import {
  ReadonlyField,
  ReadonlyGrid,
  TrainingDetailLayout,
} from "@/features/training-activities/shared/TrainingDetailLayout";
import { TrainingMatrixGrid } from "@/features/training-activities/matrices/components/TrainingMatrixGrid";
import { TrainingMatrixVersionsPanel } from "@/features/training-activities/matrices/TrainingMatrixVersionsPanel";
import { trainingFollowUpApi } from "@/api/trainingActivities";
import { TransferPreparerDialog } from "@/features/training-activities/shared/TransferPreparerDialog";
import { useTrainingBack } from "@/features/training-activities/shared/useTrainingBack";
import { FormDownloadButtons } from "@/features/training-activities/shared/FormDownloadButtons";
import { tr, trFormat } from "@/i18n";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending Review",
  EFFECTIVE: "Effective",
  OBSOLETED: "Obsoleted",
};



export type MatrixMode = "view" | "new" | "edit" | "upgrade" | "review" | "task";
const MODE_TITLE: Record<MatrixMode, string> = { view: "Training Matrix Details", new: "New Training Matrix", edit: "Edit Training Matrix", upgrade: "Upgrade Training Matrix", review: "Review Training Matrix", task: "Training Matrix Details" };
/** What each screen may do. Details only shows (and starts an upgrade or a handover); the server still decides every action. `task` is where a notice leads: it opens the screen of what the person has to do. */
const MODE_CAPS: Record<MatrixMode, string[]> = { view: ["transfer", "upgrade"], new: ["edit", "submit", "transfer"], edit: ["edit", "submit", "transfer"], upgrade: ["edit", "submit", "transfer"], review: ["approve", "reject"], task: [] };
const limitCaps = (raw: TrainingMatrixVersion["capabilities"], mode: MatrixMode) =>
  Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, MODE_CAPS[mode].includes(key) && value])) as TrainingMatrixVersion["capabilities"];

type Dialog =
  | "addTopic"
  | "addDocument"
  | "submit"
  | "transfer"
  | "upgrade"
  | undefined;

/** One version of the matrix of a department, or of one senior management position: rows are topics or documents, columns are Work Positions. A version is edited only as a draft; after approval it never changes. */
export function TrainingMatrixVersionView({ mode = "view" }: { mode?: MatrixMode }) {
  const { versionId = "" } = useParams();
  const { showToast } = useToast();
  const [version, setVersion] = useState<TrainingMatrixVersion>();
  const [rows, setRows] = useState<TrainingMatrixRow[]>([]);
  /** Training Unit filter (SOP.0003 5.1.1), applied by the server to a version that is read; a DRAFT always comes whole. */
  const [unitFilter, setUnitFilter] = usePersistedState("training.matrix.unitFilter", "");
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const { hasPermission } = usePermissions();
  const goBack = useTrainingBack(hasPermission("training.scope.all") || hasPermission("training.scope.view_all") ? "/training-management/matrix" : "/training-management/my-training");
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = ["matrix", "general", "audit"].includes(searchParams.get("tab") ?? "") ? searchParams.get("tab")! : "matrix";
  const setTab = (id: string) => setSearchParams({ tab: id }, { replace: true });
  const [dialog, setDialog] = useState<Dialog>();
  const [sign, setSign] = useState<{
    title: string;
    done: [title: string, message: string];
    code: string;
    name: string;
    changes: ReturnType<typeof statusChange>;
    run: (token: string, reason: string) => Promise<TrainingMatrixVersion>;
  }>();
  const [busy, setBusy] = useState(false);
  const [baseline, setBaseline] = useState<{ rows: TrainingMatrixRow[]; versionNo: number }>();

  const apply = useCallback((v: TrainingMatrixVersion) => {
    setVersion(v);
    setRows(v.rows);
    setReason(v.changeReason ?? "");
    setDirty(false);
  }, []);
  const denyAccess = useDenyAccess();
  const refetch = useCallback(() => {
    setError("");
    trainingMatrixApi
      .version(versionId, unitFilter || undefined)
      .then(apply)
      .catch((e) => { if (!denyAccess(e)) setError(trainingError(e)); });
  }, [versionId, apply, unitFilter]);
  useEffect(refetch, [refetch]);
  const unsaved = useRef(false);
  unsaved.current = dirty;
  useEntityChanged(["TRAINING"], () => {
    if (!unsaved.current) refetch();
  });

  const run = async (
    action: () => Promise<TrainingMatrixVersion>,
    done: [title: string, message: string],
    then?: (v: TrainingMatrixVersion) => void,
  ) => {
    setBusy(true);
    try {
      const v = await action();
      apply(v);
      showToast({ type: "success", title: tr(done[0]), message: trFormat(done[1], { code: v.matrixCode }) });
      setDialog(undefined);
      then?.(v);
      return true;
    } catch (e) {
      showToast({
        type: "error",
        title: tr("Action failed"),
        message: trainingError(e),
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // A version being prepared or waiting for approval is shown against the version before it, so that what changed stands out.
  const versionNo = version?.versionNo;
  const status = version?.status;
  const matrixId = version?.matrixId;
  useEffect(() => {
    setBaseline(undefined);
    if (!versionId || !matrixId || !versionNo || versionNo < 2 || (status !== "DRAFT" && status !== "PENDING_REVIEW")) return;
    let alive = true;
    trainingMatrixApi.versions(matrixId)({ page: 1, limit: 100 })
      .then((page) => page.data.find((v) => v.id === versionId)?.previousId)
      .then((previousId) => (previousId ? trainingMatrixApi.version(previousId) : undefined))
      .then((previous) => { if (alive && previous) setBaseline({ rows: previous.rows, versionNo: previous.versionNo }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [versionId, matrixId, versionNo, status]);

  // SOP.0003 5.3.1: documents issued or revised whose effect on the matrix is not assessed, or whose matrix update is not done yet.
  const departmentOfVersion = version?.scope === "POSITION" ? undefined : version?.departmentId;
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    setWaiting(0);
    if (!departmentOfVersion || !hasPermission("training.matrix.view")) return;
    let alive = true;
    trainingFollowUpApi.documentImpactAssessmentsSummary(departmentOfVersion).then((s) => { if (alive) setWaiting(s.pending + s.matrixUpdatePending); }).catch(() => undefined);
    return () => { alive = false; };
  }, [departmentOfVersion, version?.version]);

  const title = tr(MODE_TITLE[mode]);
  // Leaving with changes that were not saved asks first (Back, the breadcrumb, a link, the sidebar, a reload).
  const { go, confirmLeave, modal: leaveModal } = useLeaveGuard(dirty, title, "the previous page");
  const crumbs = trainingBreadcrumbs(go, "matrices", title);
  const positions = useMemo(() => version?.positions ?? [], [version]);
  useEffect(() => {
    if (mode !== "task" || !version || version.id !== versionId) return;
    const screen = version.capabilities.approve ? "/review" : version.capabilities.edit ? "/edit" : "";
    go(`/training-management/matrix/${version.id}${screen}`, { replace: true });
  }, [mode, version, versionId, go]);

  if (!version) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageHeader title={title} breadcrumbItems={crumbs} />
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : (
          <SectionLoading text="Loading matrix…" />
        )}
      </div>
    );
  }
  const caps = limitCaps(version.capabilities, mode);
  const editing = caps.edit;
  const toggle = (rowIndex: number, positionId: string) => {
    setRows(
      rows.map((r, i) =>
        i !== rowIndex
          ? r
          : {
              ...r,
              positionIds: r.positionIds.includes(positionId)
                ? r.positionIds.filter((p) => p !== positionId)
                : [...r.positionIds, positionId],
            },
      ),
    );
    setDirty(true);
  };
  // The column All employees: a row for every employee of the department (it is also ticked for every Work Position, so the form and the grid show it).
  const setAllEmployees = (rowIndex: number, value: boolean) => {
    setRows(rows.map((r, i) => (i !== rowIndex ? r : { ...r, allEmployees: value, positionIds: value ? positions.map((p) => p.id) : r.positionIds })));
    setDirty(true);
  };
  const setUnit = (rowIndex: number, unit: TrainingUnit | null) => {
    setRows(rows.map((r, i) => (i !== rowIndex ? r : { ...r, trainingUnit: unit })));
    setDirty(true);
  };
  const body = () => ({
    version: version.version,
    changeReason: reason.trim() || undefined,
    rows: rows.map((r) => ({
      group: r.rowGroup,
      topicText: r.topicText ?? null,
      documentId: r.documentId ?? null,
      annualRequired: r.annualRequired,
      note: r.note ?? null,
      positionIds: r.positionIds,
      allEmployees: Boolean(r.allEmployees),
      gmp: Boolean(r.gmp),
      trainingUnit: r.trainingUnit ?? null,
      trainingMethod: r.trainingMethod ?? null,
    })),
  });
  // the matrix of one person of senior management: the same table with one column, and a new row is for that person
  const senior = version.scope === "POSITION";
  const newRowFor = senior ? positions.map((p) => p.id) : [];
  const owner = senior ? [version.positionName, version.holderName].filter(Boolean).join(" · ") : version.departmentName;
  const changeRow = (index: number, change: Partial<TrainingMatrixRow>) => {
    setRows(rows.map((r, k) => (k === index ? { ...r, ...change } : r)));
    setDirty(true);
  };
  const removeAt = (index: number) => {
    setRows(rows.filter((_r, k) => k !== index));
    setDirty(true);
  };

  const addRowButtons = editing ? (
    <>
      <Button size="sm" variant="outline-emerald" onClick={() => setDialog("addTopic")}>{senior ? tr("Add Content") : tr("Add Training Topic")}</Button>
      <Button size="sm" variant="outline-emerald" onClick={() => setDialog("addDocument")}>{tr("Add SOP")}</Button>
    </>
  ) : undefined;

  const footer = (
    <>
      {editing && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          loading={busy}
          disabled={!dirty && reason === (version.changeReason ?? "")}
          onClick={() =>
            void run(
              () => trainingMatrixApi.save(version.id, body()),
              ["Draft saved", "Matrix {code} was saved. Send it for review when it is ready."],
            )
          }
        >
          {tr("Save Draft")}
        </Button>
      )}
      {/* sent for review only what was saved: hidden while a change (rows or reason) is not saved yet */}
      {caps.submit && !dirty && reason === (version.changeReason ?? "") && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          disabled={busy || rows.length === 0}
          onClick={() => setDialog("submit")}
        >
          {tr("Submit for Review")}
        </Button>
      )}
      {caps.reject && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() =>
            setSign({
              title: tr("Sent back to draft"),
              done: ["Sent back to draft", "Matrix {code} went back to Draft with your reason."],
              changes: statusChange("Pending Review", "Draft"),
              code: "TRAINING_MATRIX_REJECTED",
              name: "Training Matrix Rejected",
              run: (t, why) => trainingMatrixApi.reject(version.id, version.version, why, t),
            })
          }
        >
          {tr("Reject")}
        </Button>
      )}
      {caps.approve && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() =>
            setSign({
              title: tr("Complete Review of the Matrix"),
              done: ["Matrix reviewed", "Your review of matrix {code} is complete and the matrix is now Effective."],
              changes: statusChange("Pending Review", "Effective"),
              code: "TRAINING_MATRIX_REVIEWED",
              name: "Training Matrix Reviewed",
              run: (t) =>
                trainingMatrixApi.approve(version.id, version.version, t),
            })
          }
        >
          {tr("Complete Review")}
        </Button>
      )}
      {caps.transfer && (
        <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setDialog("transfer")}>
          {tr("Transfer Preparer")}
        </Button>
      )}
      {(version.status === "EFFECTIVE" || version.status === "OBSOLETED") && (
        <FormDownloadButtons
          label={tr("The matrix")}
          load={(format) => trainingMatrixApi.exportForm(version.id, format)}
        />
      )}
      {caps.upgrade && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() => setDialog("upgrade")}
        >
          {tr("Upgrade Matrix")}
        </Button>
      )}
      {/* the same permission as the Work Positions screen it opens (menu, route and writes) */}
      {!senior && hasPermission("training.admin.manage") && (
        <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => go(ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLES)}>
          {tr("Manage Work Positions")}
        </Button>
      )}
    </>
  );
  const tabs: TabItem[] = [
    { id: "matrix", label: "Matrix", count: rows.length },
    { id: "general", label: tr("General Information") },
    { id: "audit", label: tr("Audit Trail") },
  ];

  return (
    <>
      <TrainingDetailLayout
        title={title}
        breadcrumbItems={crumbs}
        onBack={() => confirmLeave(goBack)}
        workflow={version.workflow}
        tabs={tabs}
        activeTab={tab}
        onTab={setTab}
        tabLayoutId="training-matrix-detail-tab"
        footer={footer}
        afterFooter={
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <TabNav tabs={[{ id: "versions", label: tr("Matrix Versions") }]} activeTab="versions" onChange={() => undefined} variant="simple-underline" />
            <div className="p-4 md:p-5">
              <TrainingMatrixVersionsPanel matrixId={version.matrixId} currentVersionId={version.id} />
            </div>
          </div>
        }
      >
        {waiting > 0 && !senior && (
          <WarningBanner
            variant="warning"
            className="mb-3"
            description={
              <>
                {trFormat("{count} new or revised documents of this department wait for the matrix to be assessed or updated.", { count: waiting })}{" "}
                <button type="button" className="font-medium underline" onClick={() => go("/training-management/document-impact-assessment")}>{tr("Open Document Impact Assessment")}</button>
              </>
            }
          />
        )}
        {(version.factoryMissing?.length ?? 0) > 0 && (
          <WarningBanner
            variant="warning"
            className="mb-3"
            title={trFormat("Not in this version but in the factory-wide list ({count})", { count: version.factoryMissing?.length ?? 0 })}
            description={<ul className="list-disc pl-5">{version.factoryMissing?.map((t) => <li key={t}>{t}</li>)}</ul>}
          />
        )}
        {tab === "general" && (
          <div className="space-y-4">
            <ReadonlyGrid>
              <ReadonlyField label={tr("Matrix")} value={version.matrixCode} />
              <ReadonlyField
                label={tr("Version")}
                value={String(version.versionNo)}
              />
              {version.departmentName && (
                <ReadonlyField
                  label={senior ? tr("Department for training") : tr("Department")}
                  value={version.departmentName}
                />
              )}
              {senior && <ReadonlyField label={tr("Position")} value={version.positionName} />}
              {senior && <ReadonlyField label={tr("Senior management person")} value={version.holderName} />}
              <ReadonlyField
                label={tr("Status")}
                value={tr(STATUS_LABEL[version.status])}
              />
              <ReadonlyField label={tr("Prepared By")} value={version.preparedByName} />
              <ReadonlyField
                label={tr("Pending With")}
                value={version.approvers
                  .filter((a) => a.status === "PENDING")
                  .map((a) => a.assigneeName)
                  .join(", ")}
              />
              <ReadonlyField
                label={tr("Effective since")}
                value={
                  version.status === "EFFECTIVE"
                    ? day(
                        version.approvers.find((a) => a.status === "DONE")
                          ?.completedAt,
                      )
                    : ""
                }
              />
              {version.rejectReason && version.status === "DRAFT" && (
                <ReadonlyField
                  label={tr("Last rejection")}
                  value={version.rejectReason}
                  wide
                />
              )}
              {!editing && (
                <ReadonlyField
                  label={tr("What changed in this version")}
                  value={version.changeReason}
                  wide
                />
              )}
            </ReadonlyGrid>
            {editing && (
              <FormField
                label={tr("What changed in this version")}
                required={version.versionNo > 1}
              >
                <Textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setDirty(true);
                  }}
                />
              </FormField>
            )}
          </div>
        )}
        {tab === "matrix" && (
          <div className="space-y-4">
            {/* without a table (no Work Position, or no row yet) the commands that add a row stand on their own */}
            {addRowButtons && (positions.length === 0 || (rows.length === 0 && !version.unitFilter)) && (
              <div className="flex flex-wrap justify-end gap-2">{addRowButtons}</div>
            )}
            {version.scope === "FACTORY" && (
              <WarningBanner variant="info">{tr("This is the factory-wide list: every row is required of every employee of every department, once a version is approved.")}</WarningBanner>
            )}
            {positions.length === 0 ? (
              <TableEmptyState title={tr("Nothing to show")} description={tr("This department has no Work Position yet. A Training Administrator creates them under Training Administration, Work Positions.")} />
            ) : rows.length === 0 && !version.unitFilter ? (
              <TableEmptyState title={tr("Nothing to show")} description={tr("No row yet.")} />
            ) : (
              <>
              {(version.factoryRows?.length ?? 0) > 0 && !senior && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <p className="font-medium text-slate-900">{trFormat("Factory-wide training that also applies ({count})", { count: version.factoryRows?.length ?? 0 })}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {version.factoryRows?.map((r) => <li key={r.id}>{r.documentNumber ? `${r.documentNumber} — ${r.documentName}` : r.topicText}</li>)}
                  </ul>
                </div>
              )}
              <TrainingMatrixGrid
                actions={addRowButtons}
                person={senior}
                rows={rows}
                positions={positions}
                editing={editing}
                unitFilter={!editing && version.status !== "DRAFT" ? { value: unitFilter, onChange: setUnitFilter } : undefined}
                baseline={baseline?.rows}
                baselineNo={baseline?.versionNo}
                onToggle={toggle}
                onAllEmployees={setAllEmployees}
                onUnit={senior ? undefined : setUnit}
                onAnnual={(index, annualRequired) => changeRow(index, { annualRequired })}
                onRemove={removeAt}
              />
              </>
            )}
          </div>
        )}
        {tab === "audit" && (
          <AuditTrailTab entityId={version.id} entityType="TRAINING_MATRIX" />
        )}
      </TrainingDetailLayout>

      {dialog === "addTopic" && (
        <AddTopicDialog
          existing={rows}
          senior={senior}
          onClose={() => setDialog(undefined)}
          onAdd={(text, group) => {
            setRows([
              ...rows,
              {
                rowGroup: group,
                topicText: text,
                annualRequired: false,
                positionIds: newRowFor,
              },
            ]);
            setDirty(true);
            setDialog(undefined);
          }}
        />
      )}
      {dialog === "addDocument" && (
        <AddDocumentDialog
          onClose={() => setDialog(undefined)}
          existing={rows}
          onAdd={(d) => {
            setRows([
              ...rows,
              {
                rowGroup: "SOP",
                documentId: d.id,
                documentNumber: d.documentNumber,
                documentName: d.documentName,
                annualRequired: false,
                positionIds: newRowFor,
              },
            ]);
            setDirty(true);
            setDialog(undefined);
          }}
        />
      )}
      {dialog === "submit" && (
        <SubmitDialog
          versionId={version.id}
          busy={busy}
          onClose={() => setDialog(undefined)}
          onSubmit={(approver) => {
            setDialog(undefined);
            setSign({
              title: tr("Send Matrix for Review"),
              done: ["Sent for review", "Matrix {code} is now pending review."],
              changes: statusChange("Draft", "Pending Review"),
              code: "TRAINING_MATRIX_PREPARED",
              name: "Training Matrix Prepared",
              run: (t) =>
                trainingMatrixApi.submit(
                  version.id,
                  version.version,
                  t,
                  approver,
                ),
            });
          }}
        />
      )}
      {dialog === "transfer" && (
        <TransferPreparerDialog
          load={(search) => trainingMatrixApi.eligiblePreparers(version.id, search)}
          busy={busy}
          onClose={() => setDialog(undefined)}
          onTransfer={(userId, why) => void run(() => trainingMatrixApi.transfer(version.id, version.version, userId, why), ["Preparer changed", "Matrix {code} now has a new preparer."])}
        />
      )}
      <FormModal
        isOpen={dialog === "upgrade"}
        onClose={() => setDialog(undefined)}
        title={tr("Upgrade Matrix")}
        description={tr("A copy of this version is opened as a draft. This version stays effective until the new one is approved.")}
        confirmText="Start"
        isLoading={busy}
        size="md"
        onConfirm={() =>
          void run(
            () => trainingMatrixApi.upgrade(version.matrixId),
            ["Matrix upgraded", "A new draft version of matrix {code} is ready to edit."],
            (v) => go(`/training-management/matrix/${v.id}/upgrade`),
          )
        }
      >
        <p className="text-sm text-slate-600">
          {tr("Only one version can be prepared at a time.")}
        </p>
      </FormModal>
      <ESignatureModal
        isOpen={!!sign}
        onClose={() => setSign(undefined)}
        onConfirm={async (data: { signatureToken: string; reason: string }) => {
          if (sign) {
            const ok = await run(
              () => sign.run(data.signatureToken, data.reason),
              sign.done,
            );
            if (ok) setSign(undefined);
          }
        }}
        actionTitle={sign?.code === "TRAINING_MATRIX_REJECTED" ? tr("Reject Matrix") : sign?.title}
        changes={sign?.changes}
        meaningDisplayName={sign?.name}
        meaningCode={sign?.code}
        targetDetails={{
          code: version.matrixCode,
          title: owner,
          revision: String(version.versionNo),
        }}
      />
      {leaveModal}
    </>
  );
}

function AddTopicDialog({
  existing,
  senior,
  onClose,
  onAdd,
}: {
  existing: TrainingMatrixRow[];
  /** The matrix of one senior management person is one list: no group is chosen. */
  senior: boolean;
  onClose: () => void;
  onAdd: (text: string, group: "FACTORY_GENERAL" | "DEPARTMENT_GENERAL") => void;
}) {
  const [text, setText] = useState("");
  const [group, setGroup] = useState<"FACTORY_GENERAL" | "DEPARTMENT_GENERAL">("DEPARTMENT_GENERAL");
  const clean = text.trim().replace(/\s+/g, " ");
  const duplicate = existing.some((r) => r.topicText && r.topicText.trim().replace(/\s+/g, " ").toLowerCase() === clean.toLowerCase());
  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={senior ? tr("Add Content") : tr("Add a Training Topic")}
      description={senior ? tr("Write a topic or a company rule. A SOP is added with Add SOP.") : tr("Write the training topic. A SOP is added with Add SOP.")}
      confirmText="Add"
      confirmDisabled={!clean || duplicate}
      size="md"
      onConfirm={() => onAdd(clean, group)}
    >
      <div className="grid gap-4">
        <FormField label={senior ? tr("Content") : tr("Training Topic")} required hint={duplicate ? "This Training Topic is already in the matrix." : "For example: Occupational safety"}>
          <Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        </FormField>
        {!senior && <RadioGroup
          label={tr("Group")}
          name="matrix-topic-group"
          layout="horizontal"
          value={group}
          onChange={(v) => setGroup(v === "FACTORY_GENERAL" ? "FACTORY_GENERAL" : "DEPARTMENT_GENERAL")}
          options={[
            { label: tr("General training of the department"), value: "DEPARTMENT_GENERAL" },
            { label: tr("General training of the whole factory"), value: "FACTORY_GENERAL" },
          ]}
        />}
      </div>
    </FormModal>
  );
}

function AddDocumentDialog({
  existing,
  onClose,
  onAdd,
}: {
  existing: TrainingMatrixRow[];
  onClose: () => void;
  onAdd: (d: {
    id: string;
    documentNumber: string;
    documentName: string;
  }) => void;
}) {
  const [options, setOptions] = useState<{ label: string; value: string }[]>(
    [],
  );
  const [docs, setDocs] = useState<
    Record<string, { id: string; documentNumber: string; documentName: string }>
  >({});
  const [id, setId] = useState("");
  const search = useCallback(
    async (query: string) => {
      const page = await documentApi.getDocumentsPage({
        search: query,
        page: 1,
        limit: 20,
      } as never);
      const list = (
        page.data as unknown as {
          id: string;
          documentNumber: string;
          documentName: string;
        }[]
      ).filter((d) => !existing.some((r) => r.documentId === d.id));
      setDocs((old) => ({
        ...old,
        ...Object.fromEntries(list.map((d) => [d.id, d])),
      }));
      const mapped = list.map((d) => ({
        label: `${d.documentNumber} — ${d.documentName}`,
        value: d.id,
      }));
      setOptions(mapped);
      return mapped;
    },
    [existing],
  );
  useEffect(() => {
    void search("");
  }, [search]);
  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={tr("Add a SOP")}
      description={tr("The row applies to the revision of the document that is effective at the time.")}
      confirmText="Add"
      confirmDisabled={!docs[id]}
      size="md"
      onConfirm={() => docs[id] && onAdd(docs[id])}
    >
      <FormField label={tr("Document")} required>
        <Select
          value={id}
          onChange={setId}
          options={options}
          onSearch={search}
          placeholder={tr("Search a document")}
        />
      </FormField>
    </FormModal>
  );
}

function SubmitDialog({
  versionId,
  busy,
  onClose,
  onSubmit,
}: {
  versionId: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (approver: string) => void;
}) {
  const [people, setPeople] = useState<TrainingPerson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [id, setId] = useState("");
  const search = useCallback(
    async (query: string) => {
      const page = await trainingMatrixApi.eligibleApprovers(versionId, query);
      setPeople(page.data);
      setLoaded(true);
      return page.data.map((p) => ({
        label: `${p.fullName}${p.position ? ` — ${p.position}` : ""}`,
        value: p.id,
      }));
    },
    [versionId],
  );
  useEffect(() => {
    void search("");
  }, [search]);
  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={tr("Submit for Review")}
      description={tr("Choose who reviews this version. Only people the system found eligible are listed: they hold the permission to review matrices, may act on this department, and are not you.")}
      confirmText={tr("Continue to Signature")}
      isLoading={busy}
      confirmDisabled={!id}
      size="md"
      onConfirm={() => onSubmit(id)}
    >
      {id && !people.find((p) => p.id === id)?.role && (
        <WarningBanner variant="warning" role="status" className="mb-3">{tr("Usually the Head of the Quality Assurance department reviews the matrix. You can choose another person; the choice is recorded.")}</WarningBanner>
      )}
      {loaded && people.length === 0 ? (
        <p className="text-sm text-amber-700">
          {tr("No eligible person was found. A person needs the permission to review matrices for this department.")}
        </p>
      ) : (
        <Select
          label={tr("Reviewer")}
          value={id}
          onChange={setId}
          options={people.map((p) => ({
            label: `${p.fullName}${p.position ? ` — ${p.position}` : ""}`,
            value: p.id,
          }))}
          onSearch={search}
          placeholder={tr("Search by name")}
        />
      )}
    </FormModal>
  );
}
