import type { TrainingUnit } from "../shared/trainingUnits";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useEntityChanged } from "@/features/realtime/useEntityChanged";
import { useParams, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Button } from "@/components/ui/button/Button";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { AuditTrailTab } from "@/features/documents/shared/components/AuditTrailTab";
import { RadioGroup } from "@/components/ui/radio";
import { FormField } from "@/components/ui/form/ResponsiveForm";
import { Input, Textarea } from "../shared/TrainingFields";
import { FormModal } from "@/components/ui/modal/FormModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { Select } from "@/components/ui/select/Select";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/app/routes.constants";
import { documentApi } from "@/services/api/documents";
import {
  trainingError,
  trainingMatrixApi,
  type TrainingMatrixRow,
  type TrainingMatrixVersion,
  type TrainingPerson,
} from "@/services/api/trainingActivities";
import { day, trainingBreadcrumbs, statusChange } from "../shared/trainingLabels";
import {
  ReadonlyField,
  ReadonlyGrid,
  TrainingDetailLayout,
} from "../shared/TrainingDetailLayout";
import { TrainingMatrixGrid } from "./components/TrainingMatrixGrid";
import { TrainingMatrixVersionsPanel } from "./TrainingMatrixVersionsPanel";
import { trainingFollowUpApi } from "@/services/api/trainingActivities";
import { useTrainingBack } from "../shared/useTrainingBack";
import { FormDownloadButtons } from "../shared/FormDownloadButtons";
import { tr, trFormat } from "@/i18n";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending Review",
  PENDING_APPROVAL: "Pending Approval",
  EFFECTIVE: "Effective",
  OBSOLETED: "Obsoleted",
};

const NEXT_STEP: Record<string, string> = {
  DRAFT: "This version is a draft. Edit the matrix, save it, then send it for review with an electronic signature.",
  PENDING_REVIEW: "This version is waiting for the reviewer, who chooses the person who approves it. It cannot be changed until it is approved or sent back.",
  PENDING_APPROVAL: "This version is waiting for the approver. It cannot be changed until it is approved or sent back.",
  EFFECTIVE: "This version is in use: it tells who must be trained on what. To change the matrix, upgrade the revision.",
  OBSOLETED: "This version was replaced by a newer one and stays as history. It cannot be changed.",
};


type Dialog =
  | "addTopic"
  | "addDocument"
  | "submit"
  | "review"
  | "reject"
  | "upgrade"
  | "applyLocked"
  | undefined;

/** One version of a department matrix: rows are topics or documents, columns are Work Positions. A version is edited only as a draft; after approval it never changes. */
export function TrainingMatrixVersionPage() {
  const { versionId = "" } = useParams();
  const { showToast } = useToast();
  const [version, setVersion] = useState<TrainingMatrixVersion>();
  const [rows, setRows] = useState<TrainingMatrixRow[]>([]);
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const { hasPermission } = usePermissions();
  const goBack = useTrainingBack(hasPermission("training.scope.all") ? "/training-management/matrix" : "/training-management/my-training");
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = ["matrix", "general", "audit"].includes(searchParams.get("tab") ?? "") ? searchParams.get("tab")! : "matrix";
  const setTab = (id: string) => setSearchParams({ tab: id }, { replace: true });
  const [dialog, setDialog] = useState<Dialog>();
  const [sign, setSign] = useState<{
    title: string;
    code: string;
    name: string;
    changes: ReturnType<typeof statusChange>;
    run: (token: string) => Promise<TrainingMatrixVersion>;
  }>();
  const [busy, setBusy] = useState(false);
  const [baseline, setBaseline] = useState<{ rows: TrainingMatrixRow[]; versionNo: number }>();

  const apply = useCallback((v: TrainingMatrixVersion) => {
    setVersion(v);
    setRows(v.rows);
    setReason(v.changeReason ?? "");
    setDirty(false);
  }, []);
  const refetch = useCallback(() => {
    setError("");
    trainingMatrixApi
      .version(versionId)
      .then(apply)
      .catch((e) => setError(trainingError(e)));
  }, [versionId, apply]);
  useEffect(refetch, [refetch]);
  const unsaved = useRef(false);
  unsaved.current = dirty;
  useEntityChanged(["TRAINING"], () => {
    if (!unsaved.current) refetch();
  });

  const run = async (
    action: () => Promise<TrainingMatrixVersion>,
    done: string,
    then?: (v: TrainingMatrixVersion) => void,
  ) => {
    setBusy(true);
    try {
      const v = await action();
      apply(v);
      showToast({ type: "success", title: done, message: v.matrixCode });
      setDialog(undefined);
      then?.(v);
      return true;
    } catch (e) {
      showToast({
        type: "error",
        title: tr("The action was not done"),
        message: trainingError(e),
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Quality Assurance sends the rows it locked to the matrices of all the other departments; the answer says what happened to each matrix
  const applyLockedRows = async () => {
    if (!version) return;
    setBusy(true);
    try {
      const result = await trainingMatrixApi.applyLockedRows(version.id);
      const count = (outcome: string) => result.matrices.filter((m) => m.outcome === outcome).length;
      const changed = count("ADDED_TO_DRAFT") + count("NEW_DRAFT");
      const waiting = result.matrices.filter((m) => m.outcome.startsWith("SKIPPED")).map((m) => m.code);
      showToast({
        type: waiting.length ? "warning" : "success",
        title: tr("Locked rows applied"),
        message: `${changed} matrices changed (${count("NEW_DRAFT")} with a new draft), ${count("ALREADY_THERE")} already had them.${waiting.length ? ` Not applied (a version waits for approval, or none is effective): ${waiting.join(", ")}.` : ""}`,
      });
      setDialog(undefined);
    } catch (e) {
      showToast({ type: "error", title: tr("The action was not done"), message: trainingError(e) });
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
    if (!versionId || !matrixId || !versionNo || versionNo < 2 || (status !== "DRAFT" && status !== "PENDING_APPROVAL")) return;
    let alive = true;
    trainingMatrixApi.versions(matrixId)({ page: 1, limit: 100 })
      .then((page) => page.data.find((v) => v.id === versionId)?.previousId)
      .then((previousId) => (previousId ? trainingMatrixApi.version(previousId) : undefined))
      .then((previous) => { if (alive && previous) setBaseline({ rows: previous.rows, versionNo: previous.versionNo }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [versionId, matrixId, versionNo, status]);

  // SOP.0003 5.3.1: documents issued or revised whose effect on the matrix is not assessed, or whose matrix update is not done yet.
  const departmentOfVersion = version?.departmentId;
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    setWaiting(0);
    if (!departmentOfVersion || !hasPermission("training.matrix.view")) return;
    let alive = true;
    trainingFollowUpApi.documentImpactAssessmentsSummary(departmentOfVersion).then((s) => { if (alive) setWaiting(s.pending + s.matrixUpdatePending); }).catch(() => undefined);
    return () => { alive = false; };
  }, [departmentOfVersion, version?.version]);

  const title = tr("Training Matrix Details");
  // Leaving with changes that were not saved asks first (Back, the breadcrumb, a link, the sidebar, a reload).
  const { go, confirmLeave, modal: leaveModal } = useLeaveGuard(dirty, title, "the previous page");
  const crumbs = trainingBreadcrumbs(go, "matrices", title);
  const positions = useMemo(() => version?.positions ?? [], [version]);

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
  const caps = version.capabilities;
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
  const setLocked = (rowIndex: number, value: boolean) => {
    setRows(rows.map((r, i) => (i !== rowIndex ? r : { ...r, locked: value })));
    setDirty(true);
  };
  const setGmp = (rowIndex: number, value: boolean) => {
    setRows(rows.map((r, i) => (i !== rowIndex ? r : { ...r, gmp: value })));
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
      locked: Boolean(r.locked),
      gmp: Boolean(r.gmp),
      trainingUnit: r.trainingUnit ?? null,
    })),
  });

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
              "Draft saved",
            )
          }
        >
          {tr("Save draft")}
        </Button>
      )}
      {caps.submit && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          disabled={busy || rows.length === 0}
          onClick={() =>
            dirty
              ? showToast({
                  type: "info",
                  title: tr("Save the draft first"),
                  message: "",
                })
              : setDialog("submit")
          }
        >
          {tr("Submit for Review")}
        </Button>
      )}
      {caps.review && (
        <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setDialog("review")}>
          {tr("Complete Review")}
        </Button>
      )}
      {caps.approve && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() =>
            setSign({
              title: tr("Complete Approval of the Matrix"),
              changes: statusChange("Pending Approval", "Effective"),
              code: "TRAINING_MATRIX_APPROVED",
              name: "Training Matrix Approved",
              run: (t) =>
                trainingMatrixApi.approve(version.id, version.version, t),
            })
          }
        >
          {tr("Complete Approval")}
        </Button>
      )}
      {caps.reject && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() => setDialog("reject")}
        >
          {tr("Reject")}
        </Button>
      )}
      {(version.status === "EFFECTIVE" || version.status === "OBSOLETED") && (
        <FormDownloadButtons
          label={tr("The matrix")}
          load={(format) => trainingMatrixApi.exportForm(version.id, format)}
          fileName={(format) => `${version.matrixCode}-v${version.versionNo}-APD.0011.${format}`}
        />
      )}
      {caps.upgrade && (
        <Button
          size="sm"
          variant="outline-emerald"
          className="whitespace-nowrap"
          onClick={() => setDialog("upgrade")}
        >
          {tr("Upgrade Revision")}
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
        repeatFooterInHeader
        afterFooter={
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <TabNav tabs={[{ id: "versions", label: tr("Matrix Versions") }]} activeTab="versions" onChange={() => undefined} variant="simple-underline" />
            <div className="p-4 md:p-5">
              <TrainingMatrixVersionsPanel matrixId={version.matrixId} currentVersionId={version.id} />
            </div>
          </div>
        }
      >
        <p className="mb-3 text-sm text-slate-700">{tr(NEXT_STEP[version.status])}</p>
        {waiting > 0 && (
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
        {tab === "general" && (
          <div className="space-y-4">
            <ReadonlyGrid>
              <ReadonlyField label={tr("Matrix")} value={version.matrixCode} />
              <ReadonlyField
                label={tr("Version")}
                value={String(version.versionNo)}
              />
              <ReadonlyField
                label={tr("Department")}
                value={version.departmentName}
              />
              <ReadonlyField
                label={tr("Status")}
                value={tr(STATUS_LABEL[version.status])}
              />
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">{tr("Matrix")}</h3>
              <div className="flex flex-wrap gap-2">
                {hasPermission("training.admin.manage") && (
                  <>
                    <Button size="sm" variant="outline-emerald" onClick={() => go(ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLES)}>{tr("Manage Work Positions")}</Button>
                    {!dirty && version.rows.some((r) => r.locked) && (
                      <Button size="sm" variant="outline-emerald" onClick={() => setDialog("applyLocked")}>{tr("Apply Locked Rows to All Departments")}</Button>
                    )}
                  </>
                )}
              {editing ? (
                <>
                  <Button
                    size="sm"
                    variant="outline-emerald"
                    onClick={() => setDialog("addTopic")}
                  >
                    {tr("Add Training Topic")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline-emerald"
                    onClick={() => setDialog("addDocument")}
                  >
                    {tr("Add SOP")}
                  </Button>
                </>
              ) : undefined}
              </div>
            </div>
            {version.scope === "FACTORY" && (
              <p className="mx-4 mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">{tr("This is the factory-wide list: every row is required of every employee of every department, once a version is approved.")}</p>
            )}
            {positions.length === 0 ? (
              <p className="p-4 text-sm text-amber-700">
                {tr("This department has no Work Position yet. A Training Administrator creates them under Training Administration, Work Positions.")}
              </p>
            ) : rows.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">{tr("No row yet.")}</p>
            ) : (
              <>
              {(version.factoryRows?.length ?? 0) > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <p className="font-medium text-slate-900">{trFormat("Factory-wide training that also applies ({count})", { count: version.factoryRows?.length ?? 0 })}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {version.factoryRows?.map((r) => <li key={r.id}>{r.documentNumber ? `${r.documentNumber} — ${r.documentName}` : r.topicText}</li>)}
                  </ul>
                </div>
              )}
              <TrainingMatrixGrid
                rows={rows}
                positions={positions}
                editing={editing}
                baseline={baseline?.rows}
                baselineNo={baseline?.versionNo}
                onToggle={toggle}
                onAllEmployees={setAllEmployees}
                onLock={setLocked}
                onGmp={setGmp}
                onUnit={setUnit}
                canLock={hasPermission("training.admin.manage")}
                lockedPositionIds={hasPermission("training.admin.manage") ? [] : positions.filter((p) => p.seniorManagement).map((p) => p.id)}
                onAnnual={(index, annual) => {
                  setRows(
                    rows.map((r, k) =>
                      k === index ? { ...r, annualRequired: annual } : r,
                    ),
                  );
                  setDirty(true);
                }}
                onRemove={(index) => {
                  setRows(rows.filter((_r, k) => k !== index));
                  setDirty(true);
                }}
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
          onClose={() => setDialog(undefined)}
          onAdd={(text, group) => {
            setRows([
              ...rows,
              {
                rowGroup: group,
                topicText: text,
                annualRequired: false,
                positionIds: [],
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
                positionIds: [],
              },
            ]);
            setDirty(true);
            setDialog(undefined);
          }}
        />
      )}
      {dialog === "submit" && (
        <SubmitDialog
          stage="review"
          versionId={version.id}
          busy={busy}
          onClose={() => setDialog(undefined)}
          onSubmit={(approver) => {
            setDialog(undefined);
            setSign({
              title: tr("Send Matrix for Review"),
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
      {dialog === "review" && (
        <SubmitDialog
          stage="approve"
          versionId={version.id}
          busy={busy}
          onClose={() => setDialog(undefined)}
          onSubmit={(approver) => {
            setDialog(undefined);
            setSign({
              title: tr("Complete Review of the Matrix"),
              changes: statusChange("Pending Review", "Pending Approval"),
              code: "TRAINING_MATRIX_REVIEWED",
              name: "Training Matrix Reviewed",
              run: (t) => trainingMatrixApi.review(version.id, version.version, t, approver),
            });
          }}
        />
      )}
      {dialog === "reject" && (
        <RejectDialog
          busy={busy}
          onClose={() => setDialog(undefined)}
          onReject={(why) =>
            run(
              () => trainingMatrixApi.reject(version.id, version.version, why),
              "Version sent back to draft",
            )
          }
        />
      )}
      <FormModal
        isOpen={dialog === "upgrade"}
        onClose={() => setDialog(undefined)}
        title={tr("Upgrade Revision")}
        description={tr("A copy of this version is opened as a draft. This version stays effective until the new one is approved.")}
        confirmText="Start"
        isLoading={busy}
        size="md"
        onConfirm={() =>
          void run(
            () => trainingMatrixApi.upgrade(version.matrixId),
            "Revision upgraded",
            (v) => go(`/training-management/matrix/${v.id}`),
          )
        }
      >
        <p className="text-sm text-slate-600">
          {tr("Only one version can be prepared at a time.")}
        </p>
      </FormModal>
      <FormModal
        isOpen={dialog === "applyLocked"}
        onClose={() => setDialog(undefined)}
        title={tr("Apply Locked Rows to All Departments")}
        description={tr("The rows locked in this version are added, locked, to the matrices of all the other departments.")}
        confirmText="Apply"
        isLoading={busy}
        size="md"
        onConfirm={() => void applyLockedRows()}
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>{tr("A matrix with a draft open gets the rows in that draft.")}</li>
          <li>{tr("A matrix with only an effective version gets a new draft; the head of the department approves it as usual.")}</li>
          <li>{tr("A matrix whose version waits for approval is left as it is; apply again once that version is decided.")}</li>
        </ul>
      </FormModal>
      <ESignatureModal
        isOpen={!!sign}
        onClose={() => setSign(undefined)}
        onConfirm={async (data: { signatureToken: string }) => {
          if (sign) {
            const ok = await run(
              () => sign.run(data.signatureToken),
              sign.title,
            );
            if (ok) setSign(undefined);
          }
        }}
        actionTitle={sign?.title}
        changes={sign?.changes}
        meaningDisplayName={sign?.name}
        meaningCode={sign?.code}
        targetDetails={{
          code: version.matrixCode,
          title: version.departmentName,
          revision: String(version.versionNo),
        }}
      />
      {leaveModal}
    </>
  );
}

function AddTopicDialog({
  existing,
  onClose,
  onAdd,
}: {
  existing: TrainingMatrixRow[];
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
      title={tr("Add a Training Topic")}
      description={tr("Write the training topic. A SOP is added with Add SOP.")}
      confirmText="Add"
      confirmDisabled={!clean || duplicate}
      size="md"
      onConfirm={() => onAdd(clean, group)}
    >
      <div className="grid gap-4">
        <FormField label={tr("Training Topic")} required hint={duplicate ? "This Training Topic is already in the matrix." : "For example: Occupational safety"}>
          <Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        </FormField>
        <RadioGroup
          label={tr("Group")}
          name="matrix-topic-group"
          layout="horizontal"
          value={group}
          onChange={(v) => setGroup(v === "FACTORY_GENERAL" ? "FACTORY_GENERAL" : "DEPARTMENT_GENERAL")}
          options={[
            { label: tr("General training of the department"), value: "DEPARTMENT_GENERAL" },
            { label: tr("General training of the whole factory"), value: "FACTORY_GENERAL" },
          ]}
        />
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
  stage,
  versionId,
  busy,
  onClose,
  onSubmit,
}: {
  /** "review": a draft is sent and the next person reviews it; "approve": the version is reviewed and the next person approves it. */
  stage: "review" | "approve";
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
      title={stage === "review" ? tr("Send for Review") : tr("Send for Approval")}
      description={stage === "review"
        ? tr("Choose who reviews this version. Only people the system found eligible are listed: they manage matrices in this department and are not you.")
        : tr("Choose who approves this version. Only people the system found eligible are listed: they hold the approval permission, are in this department, and are not you.")}
      confirmText={tr("Continue to Signature")}
      isLoading={busy}
      confirmDisabled={!id}
      size="md"
      onConfirm={() => onSubmit(id)}
    >
      {stage === "approve" && id && !people.find((p) => p.id === id)?.role && (
        <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{tr("SOP.0003 asks the Head of the Quality Assurance department to approve the matrix. You can choose another person; the choice is recorded.")}</p>
      )}
      {loaded && people.length === 0 ? (
        <p className="text-sm text-amber-700">
          {stage === "review" ? tr("No eligible person was found. A person needs the permission to manage matrices in this department.") : tr("No eligible person was found. A person needs the permission to approve matrices in this department.")}
        </p>
      ) : (
        <Select
          label={stage === "review" ? tr("Reviewer") : tr("Approver")}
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

function RejectDialog({
  busy,
  onClose,
  onReject,
}: {
  busy: boolean;
  onClose: () => void;
  onReject: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={tr("Reject This Version")}
      description={tr("The version goes back to draft with your reason.")}
      confirmText="Reject"
      confirmVariant="destructive"
      isLoading={busy}
      confirmDisabled={!reason.trim()}
      size="md"
      onConfirm={() => onReject(reason.trim())}
    >
      <FormField label={tr("Reason")} required>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
    </FormModal>
  );
}
