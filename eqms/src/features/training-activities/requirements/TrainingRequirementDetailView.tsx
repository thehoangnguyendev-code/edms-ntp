import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useViewState } from "@/hooks/useViewState";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { FormField } from "@/components/ui/form/responsiveForm";
import { Input, Textarea } from "@/components/training/trainingFields";
import { TrainingMonthField } from "@/components/training/TrainingDateField";
import { FormModal } from "@/components/ui/modal/FormModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { Select } from "@/components/ui/select/Select";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { useToast } from "@/components/ui/toast/Toast";
import { AuditTrailTab } from "@/components/audit-trail/AuditTrailTab";
import { SignaturesTab } from "@/components/signatures/SignaturesTab";
import { documentApi } from "@/api/documents";
import {
  trainingError, trainingFormsApi, trainingMatrixApi, trainingRequirementsApi, type TrainingPerson, type TrainingRequirementDetail, type TrainingRequirementLine, type TrainingReviewedDocument, type TrainingSuggestion, type TrainingTopic,
} from "@/api/trainingActivities";
import { day, trainingBreadcrumbs, when, statusChange, STATUS_LABEL, STATUS_COLOR } from "@/utils/labels/trainingLabels";
import { FormDownloadButtons } from "@/features/training-activities/shared/FormDownloadButtons";
import { ReadonlyField, ReadonlyGrid, TrainingDetailLayout } from "@/features/training-activities/shared/TrainingDetailLayout";
import { TrainingCopyBlock } from "@/features/training-activities/shared/TrainingCopyBlock";
import { REQUIREMENT_STATUS_LABEL } from "@/features/training-activities/requirements/TrainingRequirementListView";
import { TransferPreparerDialog } from "@/features/training-activities/shared/TransferPreparerDialog";
import { useTrainingBack } from "@/features/training-activities/shared/useTrainingBack";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";
import { removeRow } from "@/lib/rowRemoval";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { ParticipantSelectDialog, TrainingParticipantTab, type ParticipantRole } from "@/components/training/TrainingParticipantTab";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const LINE_LABEL: Record<string, string> = { PLANNED: "Planned", POSTPONED: "Postponed", IN_PROGRESS: "In Progress", DONE: "Done", OVERDUE: "Overdue" };
const LINE_COLOR: Record<string, "blue" | "amber" | "emerald" | "red"> = { PLANNED: "blue", POSTPONED: "amber", IN_PROGRESS: "amber", DONE: "emerald", OVERDUE: "red" };
/** Once an activity is opened for the line, the line shows the status of that activity (the same words as its own page); before that, the status of the plan itself. */
export function LineStatus({ line }: { line: { lineStatus: string; activityId?: string | null; activityStatus?: string | null } }) {
  const activity = line.activityId && line.activityStatus && line.activityStatus !== "CANCELLED" ? line.activityStatus : null;
  if (activity) return <Badge color={STATUS_COLOR[activity] ?? "slate"}>{STATUS_LABEL[activity] ?? activity}</Badge>;
  return <Badge color={LINE_COLOR[line.lineStatus]}>{tr(LINE_LABEL[line.lineStatus])}</Badge>;
}
/** A month as MM/yyyy (the planned month of a line). */
const monthText = (value: string) => `${value.slice(5, 7)}/${value.slice(0, 4)}`;
/** The month right after a month (yyyy-MM-dd), as MM/yyyy. */
const nextMonthText = (value: string) => {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return `${String(month % 12 + 1).padStart(2, "0")}/${month === 12 ? year + 1 : year}`;
};


type DraftLine = { plannedMonth: string; topicText?: string | null; documentId?: string | null; periodicReviewId?: string | null; title: string; code?: string | null };
type Dialog = "addTopic" | "addDocument" | "addReviewed" | "transfer" | { postpone: string } | { qa: string } | undefined;
/** The toast of a done action: a title and one sentence with the number of the requirement, never an empty body. */
const doneNotice = (title: string, template: string) => (r: TrainingRequirementDetail) => ({ title: tr(title), message: trFormat(template, { number: r.requestNo }) });
interface SignRequest { title: string; done?: string; message: string; code: string; name: string; changes: ReturnType<typeof statusChange>; run: (token: string, reason: string) => Promise<TrainingRequirementDetail> }

export type RequirementMode = "view" | "new" | "edit" | "review" | "approve" | "track" | "task";
const MODE_TITLE: Record<RequirementMode, string> = { view: "Training Requirement Details", new: "New Training Requirement", edit: "Edit Training Requirement", review: "Review Training Requirement", approve: "Approve Training Requirement", track: "Follow Training Requirement", task: "Training Requirement Details" };
/** What each screen may do. Details only shows; the server still decides every action. */
const MODE_CAPS: Record<RequirementMode, string[]> = { view: ["transfer"], new: ["edit", "submit", "transfer"], edit: ["edit", "submit", "transfer"], review: ["review", "reject"], approve: ["approve", "reject"], track: ["postpone", "openActivity", "qaSign"], task: [] };
const limitCaps = (raw: TrainingRequirementDetail["capabilities"], mode: RequirementMode) => {
  const allowed = new Set(MODE_CAPS[mode]);
  const caps = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, allowed.has(k) && v])) as TrainingRequirementDetail["capabilities"];
  // Reject belongs to the step of the screen: the reviewer's screen never rejects for the approver, and the other way round.
  if (mode === "review") caps.reject = caps.reject && raw.review;
  if (mode === "approve") caps.reject = caps.reject && raw.approve;
  return caps;
};

/** One training requirement: the lines (a month and a topic or document), the signatures of the preparer and the approver, and what was done after approval. */
export function TrainingRequirementDetailView({ mode = "view" }: { mode?: RequirementMode }) {
  const { requirementId = "" } = useParams();
  const goBack = useTrainingBack("/training-management/requirements");
  const { showToast } = useToast();
  const [req, setReq] = useState<TrainingRequirementDetail>();
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [reviewer, setReviewer] = useState<TrainingPerson | null>(null);
  const [approver, setApprover] = useState<TrainingPerson | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useViewState("TrainingRequirementDetailView.tab", mode === "new" || mode === "edit" || mode === "track" ? "lines" : "overview");
  const [dialog, setDialog] = useState<Dialog>();
  // The card below the command buttons. Nothing chosen yet: the copies of an effective requirement, else the reviewers.
  const [cardTab, setCardTab] = useState<ParticipantRole | "copies">();
  const [copyCount, setCopyCount] = useState(0);
  const [selecting, setSelecting] = useState<ParticipantRole>();
  const [sign, setSign] = useState<SignRequest>();
  const [busy, setBusy] = useState(false);
  // "Send a Copy" belongs to the copies card but stands with the command buttons; this is its place there.
  const [copySlot, setCopySlot] = useState<HTMLSpanElement | null>(null);
  const [qaComment, setQaComment] = useState("");

  const apply = useCallback((r: TrainingRequirementDetail) => {
    setReq(r);
    setLines(r.lines.map((l) => ({ plannedMonth: l.plannedMonth.slice(0, 10), topicText: l.topicText, documentId: l.documentId, periodicReviewId: l.periodicReviewId, title: l.title, code: l.code })));
    setReviewer(r.reviewerUser ?? null);
    setApprover(r.approverUser ?? null);
    setDirty(false);
  }, []);
  const denyAccess = useDenyAccess();
  const refetch = useCallback(() => { trainingRequirementsApi.get(requirementId).then(apply).catch((e) => { if (!denyAccess(e)) setError(trainingError(e)); }); }, [requirementId, apply]);
  useEffect(refetch, [refetch]);
  // A change made by someone else refreshes the screen, but never over what the person is typing.
  const editing = useRef(false);
  editing.current = dirty;
  useEntityChanged(["TRAINING"], () => { if (!editing.current) refetch(); });

  const run = async (action: () => Promise<TrainingRequirementDetail>, done: (result: TrainingRequirementDetail) => { title: string; message: string }) => {
    setBusy(true);
    try {
      const result = await action();
      apply(result);
      const notice = done(result);
      showToast({ type: "success", title: notice.title, message: notice.message });
      setDialog(undefined);
      return true;
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const title = MODE_TITLE[mode];
  // Leaving with lines that were not saved asks first (Back, the breadcrumb, a link, the sidebar, a reload).
  const { go, confirmLeave, modal: leaveModal } = useLeaveGuard(dirty, title, "the previous page");
  const crumbs = trainingBreadcrumbs(go, "requirements", title);
  // where a notice leads: the screen of what the person has to do with this requirement
  useEffect(() => {
    if (mode !== "task" || !req || req.id !== requirementId) return;
    const screen = req.capabilities.review ? "/review" : req.capabilities.approve ? "/approve" : req.capabilities.edit ? "/edit" : "";
    go(`/training-management/requirements/${req.id}${screen}`, { replace: true });
  }, [mode, req, requirementId, go]);
  const tabs: TabItem[] = [{ id: "overview", label: tr("General Information") }, { id: "lines", label: "Lines", count: req?.lines.length }, { id: "signatures", label: tr("Signatures") }, ...(req?.copyReader ? [] : [{ id: "audit", label: tr("Audit Trail") }])];

  const lineColumns: DataTableColumn<TrainingRequirementLine>[] = useMemo(() => {
    if (!req) return [];
    const caps = limitCaps(req.capabilities, mode);
    return [
      { id: "no", header: "No.", cell: (l) => l.lineNo },
      { id: "month", header: tr("Month"), cell: (l) => (
        <div className="whitespace-normal">
              {l.postponedFrom ? <div className="text-xs text-slate-500">{tr("Approved month:")} {monthText(l.postponedFrom)}</div> : null}
          <div>{l.postponedFrom ? "Current month: " : ""}{monthText(l.plannedMonth)}</div>
              {l.postponedFrom ? <div className="text-xs text-amber-700">{tr("Postponed:")} {l.postponeReason}</div> : null}
          {l.beyondSopWindow ? <Badge color="amber">{tr("Beyond SOP window")}</Badge> : null}
        </div>
      ) },
      { id: "title", header: tr("Training Topic"), cell: (l) => <div className="max-w-80 whitespace-normal">{l.code ? `${l.code} — ` : ""}{l.title}</div> },
      // the columns marked * are recorded by Quality Assurance after the training (APD.0118)
      { id: "activity", header: `${tr("Training Code")} *`, cell: (l) => (l.activityId ? <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => go(`/training-management/activities/${l.activityId}`)}>{l.trainingNumber}</button> : "—") },
      { id: "executed", header: `${tr("Execution Date")} *`, cell: (l) => (l.executedOn ? day(l.executedOn) : "—") },
      { id: "qaSign", header: `${tr("Sign by QA")} *`, cell: (l) => (l.qaSignedAt ? <div className="max-w-48 whitespace-normal">{l.qaSignedByName} ({when(l.qaSignedAt)})</div> : "—") },
      { id: "qaComment", header: `${tr("Comment from QA")} *`, cell: (l) => <div className="max-w-60 whitespace-normal">{l.qaComment || "—"}</div> },
      { id: "status", header: "Status", cell: (l) => <LineStatus line={l} /> },
      {
        id: "actions",
        header: "Action",
        cell: (l) => (
          <div className="flex flex-wrap gap-2">
            {caps.openActivity && (!l.activityId || l.activityStatus === "CANCELLED") && <Button size="sm" onClick={() => void run(() => trainingRequirementsApi.openActivity(l.id), (result) => {
              const opened = result.lines.find((x) => x.id === l.id);
              return {
                title: tr("Training opened"),
                message: trFormat("Training {number} was opened for {topic}, due at the end of {month}. Continue in Training Activities.", { number: opened?.trainingNumber ?? "", topic: `${l.code ? `${l.code} — ` : ""}${l.title}`, month: monthText(l.plannedMonth) }),
              };
            })}>{tr("Open training")}</Button>}
            {caps.postpone && !l.postponedFrom && (!l.activityId || l.activityStatus === "CANCELLED") && l.lineStatus !== "DONE" && <Button size="sm" onClick={() => setDialog({ postpone: l.id })}>{tr("Postpone")}</Button>}
            {caps.qaSign && l.activityStatus === "COMPLETED" && !l.qaSignedAt && <Button size="sm" onClick={() => { setQaComment(""); setDialog({ qa: l.id }); }}>{tr("QA sign")}</Button>}
          </div>
        ),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req, mode, getCatalogLanguage()]);

  if (!req) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageHeader title={title} breadcrumbItems={crumbs} />
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <SectionLoading text="Loading…" />}
      </div>
    );
  }
  const caps = limitCaps(req.capabilities, mode);
  // The reviewer and the approver are chosen on lines that are saved; a later change of the lines is saved first.
  // the training that follows a review late in the year may be planned in the next year (periodic SOP requirement)
  const lastYear = req.kind === "SOP_PERIODIC" ? req.year + 1 : req.year;
  const lineKey = (list: { plannedMonth: string; topicText?: string | null; documentId?: string | null }[]) => JSON.stringify(list.map((l) => [l.plannedMonth.slice(0, 10), l.topicText ?? null, l.documentId ?? null]));
  const linesSaved = req.lines.length > 0 && lineKey(lines) === lineKey(req.lines);
  const mainTab = tabs.some((t) => t.id === tab) ? tab : "overview";
  const body = () => ({ version: req.version, lines: lines.map((l) => ({ plannedMonth: l.plannedMonth, topicText: l.topicText ?? null, documentId: l.documentId ?? null, periodicReviewId: l.periodicReviewId ?? null })), reviewerUserId: reviewer?.id ?? null, approverUserId: approver?.id ?? null });
  // Each pair is filled by the server only when the signed action succeeded. A rejection stays on the draft until it is submitted again.
  const signatureRecords = [
    { actionBy: "Prepared By", actionByName: req.preparedAt ? req.preparedByName ?? "" : "", actionOn: "Prepared On (Date - Time)", actionOnValue: req.preparedAt ?? "" },
    { actionBy: "Reviewed By", actionByName: req.reviewedAt ? req.reviewedByName ?? "" : "", actionOn: "Reviewed On (Date - Time)", actionOnValue: req.reviewedAt ?? "" },
    { actionBy: "Approved By", actionByName: req.approvedAt ? req.approvedByName ?? "" : "", actionOn: "Approved On (Date - Time)", actionOnValue: req.approvedAt ?? "" },
    { actionBy: "Rejected By", actionByName: req.rejectedAt ? req.rejectedByName ?? "" : "", actionOn: "Rejected On (Date - Time)", actionOnValue: req.rejectedAt ?? "" },
  ];
  const postponing = typeof dialog === "object" && "postpone" in dialog ? req.lines.find((x) => x.id === dialog.postpone) : undefined;
  const postponeHelp = postponing
    ? trFormat("The line moves from {from} to {to}, the month right after the registered one. It cannot be moved further or a second time.", { from: monthText(postponing.plannedMonth), to: nextMonthText(postponing.plannedMonth) })
    : "";
  const pending = req.approvers.filter((a) => a.status === "PENDING").map((a) => a.assigneeName).join(", ");
  const editLineColumns: DataTableColumn<DraftLine>[] = [
    { id: "no", header: "No.", locked: true, cell: (_l, i) => i + 1 },
    { id: "month", header: tr("Month"), cell: (l, i) => (
      <div className="w-44">
        <TrainingMonthField
          value={l.plannedMonth}
          min={`${req.year}-01`}
          max={`${lastYear}-12`}
          onChange={(next) => { if (!next) return; setLines(lines.map((x, k) => (k === i ? { ...x, plannedMonth: next } : x))); setDirty(true); }}
        />
      </div>
    ) },
    { id: "title", header: tr("Training Topic"), cell: (l) => <div className="max-w-xl whitespace-normal">{l.code ? `${l.code} — ` : ""}{l.title}</div> },
  ];

  const submit = () => setSign({ title: tr("Submit for Review"), done: "Sent for review", message: "Requirement {number} was sent for review.", code: "TRAINING_REQUIREMENT_PREPARED", name: "Training Requirement Prepared", changes: statusChange("Draft", "Pending Review"), run: (t) => trainingRequirementsApi.submit(req.id, req.version, t) });
  const rejectFrom = req.status === "PENDING_APPROVAL" ? "Pending Approval" : "Pending Review";
  const footer = (
    <>
      {caps.edit && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" loading={busy} disabled={!dirty} onClick={() => void run(() => trainingRequirementsApi.save(req.id, body()), doneNotice("Draft saved", "Requirement {number} was saved. Submit it for review when it is ready."))}>{tr("Save Draft")}</Button>}
      {caps.edit && linesSaved && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSelecting("Reviewer")}>{tr("Select Reviewer")}</Button>}
      {caps.edit && linesSaved && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSelecting("Approver")}>{tr("Select Approver")}</Button>}
      {caps.submit && !dirty && linesSaved && req.reviewerUser && req.approverUser && <Button size="sm" variant="default" className="whitespace-nowrap" onClick={submit}>{tr("Submit for Review")}</Button>}
      {caps.transfer && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setDialog("transfer")}>{tr("Transfer Preparer")}</Button>}
      {caps.reject && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSign({ title: tr("Sent back to draft"), message: "Requirement {number} went back to draft with your reason.", code: "TRAINING_REQUIREMENT_REJECTED", name: "Training Requirement Rejected", changes: statusChange(rejectFrom, "Draft"), run: (t, reason) => trainingRequirementsApi.reject(req.id, req.version, reason, t) })}>{tr("Reject")}</Button>}
      {caps.review && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSign({ title: tr("Complete Review"), done: "Requirement reviewed", message: "Requirement {number} was reviewed and sent for approval.", code: "TRAINING_REQUIREMENT_REVIEWED", name: "Training Requirement Reviewed", changes: statusChange("Pending Review", "Pending Approval"), run: (t) => trainingRequirementsApi.review(req.id, req.version, t) })}>{tr("Complete Review")}</Button>}
      {caps.approve && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSign({ title: tr("Complete Approval of the Requirement"), done: "Requirement approved", message: "Requirement {number} was approved. Its lines can now be opened as trainings.", code: "TRAINING_REQUIREMENT_APPROVED", name: "Training Requirement Approved", changes: statusChange("Pending Approval", "Effective"), run: (t) => trainingRequirementsApi.approve(req.id, req.version, t) })}>{tr("Complete Approval")}</Button>}
      {req.status === "EFFECTIVE" && (
        <FormDownloadButtons label={tr("The requirement")} load={(format) => trainingFormsApi.requirement(req.id, format)} />
      )}
      <span ref={setCopySlot} className="contents" />
    </>
  );

  const shownCardTab = cardTab ?? (req.status === "EFFECTIVE" ? "copies" : "Reviewer");

  return (
    <>
      <TrainingDetailLayout
        title={title}
        breadcrumbItems={crumbs}
        onBack={() => confirmLeave(goBack)}
        workflow={req.workflow}
        tabs={tabs}
        activeTab={mainTab}
        onTab={setTab}
        tabLayoutId="training-requirement-detail-tab"
        footer={footer}
        afterFooter={
          <>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <TabNav
                tabs={[...(req.status === "EFFECTIVE" ? [{ id: "copies", label: tr("Copies Sent To Departments"), count: copyCount }] : []), { id: "Reviewer", label: tr("Reviewers"), count: reviewer ? 1 : 0 }, { id: "Approver", label: tr("Approvers"), count: approver ? 1 : 0 }]}
                activeTab={shownCardTab}
                onChange={(id) => setCardTab(id as ParticipantRole | "copies")}
                layoutId="training-requirement-participant-tab"
              />
              <div className="p-4 md:p-5">
                {/* Kept mounted while another tab is open: its "Send a Copy" stands in the command row. */}
                {req.status === "EFFECTIVE" && <div hidden={shownCardTab !== "copies"}><TrainingCopyBlock type="requirement" objectId={req.id} title="" actionSlot={copySlot} onCount={setCopyCount} /></div>}
                {shownCardTab === "Reviewer" && <TrainingParticipantTab role="Reviewer" value={reviewer} editable={caps.edit} onChange={(person) => { setReviewer(person); setDirty(true); }} />}
                {shownCardTab === "Approver" && <TrainingParticipantTab role="Approver" value={approver} editable={caps.edit} onChange={(person) => { setApprover(person); setDirty(true); }} />}
              </div>
            </div>
          </>
        }
      >
        {mainTab === "overview" && (
          <ReadonlyGrid>
            <ReadonlyField label={tr("Request Number")} value={req.requestNo} />
            <ReadonlyField label={tr("Status")} value={tr(REQUIREMENT_STATUS_LABEL[req.status])} />
            <ReadonlyField label={tr("Created Time")} value={when(req.createdAt)} />
            <ReadonlyField label={tr("Opened By")} value={req.createdByName} />
            <ReadonlyField label={tr("Year")} value={String(req.year)} />
            <ReadonlyField label={tr("Department")} value={req.plantWide ? trFormat("Whole plant (prepared by {department})", { department: req.departmentName }) : req.departmentName} />
            <ReadonlyField label={tr("Due By")} value={day(req.dueBy)} />
            <ReadonlyField label={tr("Prepared By")} value={req.preparedByName} />
            {pending && <ReadonlyField label={tr("Pending With")} value={pending} wide />}
            {req.rejectReason && req.status === "DRAFT" && <ReadonlyField label={tr("Last rejection")} value={req.rejectReason} wide />}
          </ReadonlyGrid>
        )}
        {!dirty && req.status === "DRAFT" && (req.reviewedNotIncluded?.length ?? 0) > 0 && (
          <WarningBanner variant="warning" role="status" className="mb-3">{trFormat("Reviewed SOPs of the month that are not in the requirement: {list}. This is a reminder; it does not stop you.", { list: req.reviewedNotIncluded?.join("; ") ?? "" })}</WarningBanner>
        )}
        {mainTab === "lines" && (req.missingMandatory?.length ?? 0) > 0 && req.status !== "EFFECTIVE" && (
          <WarningBanner variant="warning" role="status" className="mb-3">{trFormat("The annual requirement should include: {list}. No line covers it yet. This is a reminder; it does not stop you.", { list: req.missingMandatory?.map((n) => tr(n)).join(", ") ?? "" })}</WarningBanner>
        )}
        {mainTab === "lines" && (caps.edit ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button size="sm" variant="outline-emerald" onClick={() => setDialog("addTopic")}>{tr("Add Topic")}</Button>
              <Button size="sm" variant="outline-emerald" onClick={() => setDialog("addDocument")}>{tr("Add SOP")}</Button>
              {req.kind === "SOP_PERIODIC" && req.reviewCompletedOn && <Button size="sm" variant="default" onClick={() => setDialog("addReviewed")}>{tr("Add Reviewed SOPs")}</Button>}
            </div>
            <DataTable
              rows={lines}
              getRowKey={(l, i) => `${i}|${l.topicText ?? l.documentId}`}
              columns={editLineColumns}
              action={{
                header: tr("Action"),
                cell: (_l, i) => <Button size="sm" variant="destructive" onClick={(event) => removeRow(event.currentTarget, () => { setLines(lines.filter((_x, k) => k !== i)); setDirty(true); })}>{tr("Remove")}</Button>,
              }}
              emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("No line yet. Add a Training Topic or a SOP, or take the annual topics of the matrix.")} />}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <DataTable rows={req.lines} getRowKey={(l) => l.id} columns={lineColumns} emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("No line.")} />} />
            <p className="text-xs text-slate-500">{tr("(*) Recorded by the training coordinator of the QA department after the training is completed.")}</p>
          </div>
        ))}
        {mainTab === "signatures" && <SignaturesTab records={signatureRecords} />}
        {mainTab === "audit" && <AuditTrailTab entityId={req.id} entityType="TRAINING_REQUIREMENT" />}
      </TrainingDetailLayout>

      {selecting && (
        <ParticipantSelectDialog
          role={selecting}
          description={selecting === "Reviewer" ? tr("Select the user who will review this requirement.") : tr("Select the user who will approve this requirement.")}
          load={(search) => trainingRequirementsApi.eligibleApprovers(req.id, selecting === "Reviewer" ? "REQUIREMENT_REVIEW" : "REQUIREMENT_APPROVE", selecting === "Reviewer" ? approver?.id : reviewer?.id, search).then((page) => page.data)}
          initial={selecting === "Reviewer" ? reviewer : approver}
          warning={(person) => selecting === "Approver" && !person.role ? tr("Usually the Quality Manager approves the training requirement. You can choose another person; the choice is recorded.") : null}
          onClose={() => setSelecting(undefined)}
          onSelect={(person) => { (selecting === "Reviewer" ? setReviewer : setApprover)(person); setCardTab(selecting); setDirty(true); }}
        />
      )}
      {(dialog === "addTopic") && <AddTopicDialog plantWide={Boolean(req.plantWide)} year={req.year} lastYear={lastYear} lines={lines} onClose={() => setDialog(undefined)} onAdd={(l) => { setLines([...lines, l]); setDirty(true); setDialog(undefined); }} requirementId={req.id} departmentId={req.departmentId} />}
      {dialog === "addReviewed" && req.reviewCompletedOn && <AddReviewedDialog month={req.reviewCompletedOn.slice(0, 7)} year={req.year} lastYear={lastYear} lines={lines} onClose={() => setDialog(undefined)} onAdd={(added) => { setLines([...lines, ...added]); setDirty(true); setDialog(undefined); }} />}
      {dialog === "addDocument" && <AddDocumentDialog periodic={req.kind === "SOP_PERIODIC"} year={req.year} lastYear={lastYear} onClose={() => setDialog(undefined)} onAdd={(l) => { setLines([...lines, l]); setDirty(true); setDialog(undefined); }} />}
      {dialog === "transfer" && (
        <TransferPreparerDialog load={(search) => trainingRequirementsApi.eligiblePreparers(req.id, search)} busy={busy} onClose={() => setDialog(undefined)}
          onTransfer={(userId, reason) => void run(() => trainingRequirementsApi.transfer(req.id, req.version, userId, reason), doneNotice("Preparer changed", "Requirement {number} has a new preparer."))} />
      )}
      <ReasonDialog open={typeof dialog === "object" && "postpone" in dialog} title={tr("Postpone to the Next Month")} help={postponeHelp} confirmText="Postpone" busy={busy} onClose={() => setDialog(undefined)}
        onSave={(reason) => { const lineId = (dialog as { postpone: string }).postpone; return run(() => trainingRequirementsApi.postpone(lineId, reason), (r) => {
          const moved = r.lines.find((x) => x.id === lineId);
          return { title: tr("Line postponed"), message: trFormat("The line moved from {from} to {to}. The old month and the reason stay on the line.", { from: moved?.postponedFrom ? monthText(moved.postponedFrom) : "", to: moved ? monthText(moved.plannedMonth) : "" }) };
        }); }} />
      <FormModal isOpen={typeof dialog === "object" && "qa" in dialog} onClose={() => setDialog(undefined)} title={tr("QA Signature for the Line")} description={tr("The training of this line is completed. Your signature confirms it.")} confirmText={tr("Continue to Signature")} size="md"
        onConfirm={() => { const lineId = (dialog as { qa: string }).qa; setDialog(undefined); setSign({ title: tr("Sign the Line"), message: "The line of requirement {number} was signed by QA.", code: "TRAINING_COMPLETED", name: "Training Completed", changes: statusChange("Not signed by QA", "Signed by QA", "QA signature of the line"), run: (t) => trainingRequirementsApi.qaSign(lineId, t, qaComment.trim() || undefined) }); }}>
        <FormField label={tr("Comment")}><Textarea rows={3} value={qaComment} onChange={(e) => setQaComment(e.target.value)} /></FormField>
      </FormModal>
      <ESignatureModal isOpen={!!sign} onClose={() => setSign(undefined)} onConfirm={async (d: { signatureToken: string; reason: string }) => { if (sign) { const ok = await run(() => sign.run(d.signatureToken, d.reason), (r) => ({ title: sign.done ? tr(sign.done) : sign.title, message: trFormat(sign.message, { number: r.requestNo }) })); if (ok) setSign(undefined); } }}
        actionTitle={sign?.code === "TRAINING_REQUIREMENT_REJECTED" ? tr("Reject Requirement") : sign?.title} changes={sign?.changes} meaningDisplayName={sign?.name} meaningCode={sign?.code} targetDetails={{ code: req.requestNo, title: `Training requirement ${req.year}`, revision: "" }} />
      {leaveModal}
    </>
  );
}

function ReasonDialog({ open, title, help, confirmText, busy, onClose, onSave }: { open: boolean; title: string; help: string; confirmText: string; busy: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <FormModal isOpen={open} onClose={onClose} onConfirm={() => onSave(reason.trim())} title={title} description={help} confirmText={confirmText} isLoading={busy} confirmDisabled={!reason.trim()} size="md">
      <FormField label={tr("Reason")} required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
    </FormModal>
  );
}

function AddTopicDialog({ plantWide, year, lastYear, lines, requirementId, departmentId, onClose, onAdd }: { plantWide: boolean; year: number; lastYear: number; lines: DraftLine[]; requirementId: string; departmentId: string; onClose: () => void; onAdd: (l: DraftLine) => void }) {
  const [suggestions, setSuggestions] = useState<TrainingSuggestion[]>([]);
  const [text, setText] = useState("");
  const [month, setMonth] = useState(`${year}-01-01`);
  useEffect(() => {
    trainingRequirementsApi.suggestions(year, departmentId, plantWide).then(setSuggestions).catch(() => setSuggestions([]));
  }, [year, departmentId, requirementId, plantWide]);
  const clean = text.trim().replace(/\s+/g, " ");
  const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
  const fromSuggestion = suggestions.filter((s) => !lines.some((l) => same(s.topicText, l.topicText) || (s.documentId && l.documentId === s.documentId)));
  return (
    <FormModal isOpen onClose={onClose} title={tr("Add a Training Topic")} confirmText="Add" confirmDisabled={!clean || lines.some((l) => same(l.topicText, clean))} size="md" onConfirm={() => onAdd({ plannedMonth: month, topicText: clean, title: clean, code: undefined })}>
      <div className="grid gap-4">
        <TrainingMonthField label={`${tr("Month")} *`} value={month} min={`${year}-01`} max={`${lastYear}-12`} onChange={(v) => v && setMonth(v)} />
        <FormField label={tr("Training Topic")} required><Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} /></FormField>
        {fromSuggestion.length > 0 && (
          <div className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="mb-2 font-medium">{tr("Annual Training Topics of the matrix not yet planned this year")}</div>
            <ul className="space-y-1">
              {fromSuggestion.map((s) => (
                <li key={`${s.topicText}|${s.documentId}`} className="flex items-center justify-between gap-2">
                  <span>{s.code ? `${s.code} — ` : ""}{s.title}</span>
                  <Button size="sm" variant="default" onClick={() => onAdd({ plannedMonth: month, topicText: s.topicText, documentId: s.documentId, title: s.title, code: s.code })}>{tr("Add")}</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </FormModal>
  );
}

function AddDocumentDialog({ periodic, year, lastYear, onClose, onAdd }: { periodic: boolean; year: number; lastYear: number; onClose: () => void; onAdd: (l: DraftLine) => void }) {
  const [options, setOptions] = useState<{ label: string; value: string }[]>([]);
  const [docs, setDocs] = useState<Record<string, { id: string; documentNumber: string; documentName: string }>>({});
  const [id, setId] = useState("");
  const [month, setMonth] = useState(`${year}-01-01`);
  const search = useCallback(async (query: string) => {
    const page = await documentApi.getDocumentsPage({ search: query, page: 1, limit: 20, ...(periodic ? { status: "ACTIVE" } : {}) } as never);
    const list = page.data as unknown as { id: string; documentNumber: string; documentName: string }[];
    setDocs((old) => ({ ...old, ...Object.fromEntries(list.map((d) => [d.id, d])) }));
    const mapped = list.map((d) => ({ label: `${d.documentNumber} — ${d.documentName}`, value: d.id }));
    setOptions(mapped);
    return mapped;
  }, [periodic]);
  useEffect(() => { void search(""); }, [search]);
  const doc = docs[id];
  return (
    <FormModal isOpen onClose={onClose} title={tr("Add a SOP")} confirmText="Add" confirmDisabled={!doc} size="md" onConfirm={() => doc && onAdd({ plannedMonth: month, documentId: doc.id, title: doc.documentName, code: doc.documentNumber })}>
      <div className="grid gap-4">
        <TrainingMonthField label={`${tr("Month")} *`} value={month} min={`${year}-01`} max={`${lastYear}-12`} onChange={(v) => v && setMonth(v)} />
        <FormField label={tr("Document")} required><Select value={id} onChange={setId} options={options} onSearch={search} placeholder={tr("Search a document")} /></FormField>
      </div>
    </FormModal>
  );
}

/** The SOPs whose periodic review of the month was recorded without change: tick those to train and choose the month they are trained in (SOP.0003 5.3.2). */
function AddReviewedDialog({ month, year, lastYear, lines, onClose, onAdd }: { month: string; year: number; lastYear: number; lines: DraftLine[]; onClose: () => void; onAdd: (added: DraftLine[]) => void }) {
  const [rows, setRows] = useState<TrainingReviewedDocument[]>();
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [plannedMonth, setPlannedMonth] = useState(`${month}-01`);
  const [error, setError] = useState("");
  useEffect(() => { trainingRequirementsApi.reviewedDocuments(month).then(setRows).catch((e) => setError(trainingError(e))); }, [month]);
  const waiting = (rows ?? []).filter((row) => !lines.some((l) => l.documentId === row.documentId));
  const chosen = waiting.filter((row) => ticked.has(row.documentId));
  const tick = (ids: string[], on: boolean) => setTicked((old) => { const next = new Set(old); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); return next; });
  const columns: DataTableColumn<TrainingReviewedDocument>[] = [
    { id: "tick", header: <Checkbox aria-label={tr("Select all")} checked={waiting.length > 0 && chosen.length === waiting.length} indeterminate={chosen.length > 0 && chosen.length < waiting.length} onChange={(on) => tick(waiting.map((r) => r.documentId), on)} />, locked: true,
      cell: (r) => <Checkbox aria-label={`${r.code} — ${r.name}`} checked={ticked.has(r.documentId)} onChange={(on) => tick([r.documentId], on)} /> },
    { id: "code", header: tr("Code"), cell: (r) => r.code },
    { id: "name", header: tr("Document Name"), cell: (r) => <div className="max-w-xs whitespace-normal">{r.name}</div> },
    { id: "version", header: tr("Version"), cell: (r) => r.version ?? "" },
    { id: "reviewed", header: tr("Reviewed On"), cell: (r) => day(r.reviewedOn) },
    { id: "validUntil", header: tr("Valid Until"), cell: (r) => (r.validUntil ? day(r.validUntil) : "") },
  ];
  return (
    <FormModal isOpen onClose={onClose} title={tr("Add Reviewed SOPs")} confirmText="Add" confirmDisabled={chosen.length === 0} size="2xl"
      onConfirm={() => onAdd(chosen.map((r) => ({ plannedMonth, documentId: r.documentId, periodicReviewId: r.reviewId, title: r.name, code: r.code })))}>
      <div className="grid gap-4">
        <TrainingMonthField label={`${tr("Month")} *`} value={plannedMonth} min={`${year}-01`} max={`${lastYear}-12`} onChange={(v) => v && setPlannedMonth(v)} />
        {error && <p className="text-xs text-red-600">{error}</p>}
        {!rows && !error ? <SectionLoading /> : (
          <DataTable rows={waiting} getRowKey={(r) => r.documentId} columns={columns} emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("No reviewed SOP is waiting for this month.")} />} />
        )}
      </div>
    </FormModal>
  );
}
