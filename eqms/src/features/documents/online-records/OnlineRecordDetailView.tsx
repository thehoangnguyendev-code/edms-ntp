import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { AuditTrailTab } from "@/components/audit-trail/AuditTrailTab";
import { OnlyOfficeDocumentViewer } from "@/components/document-viewer/OnlyOfficeDocumentViewer";
import { onlineRecordDetail, onlineRecordWork } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Button } from "@/components/ui/button/Button";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { FormModal } from "@/components/ui/modal/FormModal";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { useToast } from "@/components/ui/toast/Toast";
import { Textarea } from "@/components/training/trainingFields";
import { ROUTES } from "@/config/routes";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { formatDateTime } from "@/utils/format";
import { tr, trFormat } from "@/i18n";
import { onlineRecordApi, onlineRecordError, STATUS_LABEL, type OnlineRecordDetail } from "./onlineRecordApi";
import { OnlineRecordSubmit } from "./OnlineRecordSubmit";
import { OnlineRecordHistory } from "./OnlineRecordHistory";
import { OnlineRecordSignatures } from "./OnlineRecordSignatures";
import { OnlineRecordReplaceUpdater } from "./OnlineRecordReplaceUpdater";
import { OnlineRecordHandOver } from "./OnlineRecordHandOver";
import { takeEditorTab } from "./editorTab";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

/** A field as the General Information tab of a document draws it. The values are data and are shown as stored. */
const ReadOnlyField = ({ label, value, hint }: { label: string; value?: string | null; hint?: string }) => (
  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-medium capitalize text-slate-700 sm:text-sm">{tr(label)}</label>
    <input type="text" readOnly aria-label={tr(label)} value={value || "-"} className={CONTROL_STATE_CLASSES.readonlyField} />
    {hint && <p className="text-xs text-slate-500">{hint}</p>}
  </div>
);

const CHAIN_LABEL = { NONE: "No signature chain", SETUP: "Being set up", ACTIVE: "Active" } as const;

type Signing = "approve" | "reject" | "sign";

/** One online record: the approved content, the update under way, its history and Audit Trail. Which commands appear is what the server says the person may do. */
export function OnlineRecordDetailView({ mode = "view" }: { mode?: "view" | "work" }) {
  const denyAccess = useDenyAccess();
  const { recordId = "" } = useParams();
  const { navigateTo } = useNavigateWithLoading();
  const { showToast } = useToast();
  const [record, setRecord] = useState<OnlineRecordDetail>();
  const [error, setError] = useState("");
  const [tab, setTab] = useState("general");
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const seen = useRef("");
  const [signing, setSigning] = useState<Signing>();
  const [discardOpen, setDiscardOpen] = useState(false);
  const [replacingUpdater, setReplacingUpdater] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  const [discardReason, setDiscardReason] = useState("");

  const load = useCallback(() => {
    onlineRecordApi
      .get(recordId)
      .then((data) => {
        // the same record again changes nothing on the screen (the screen asks again every few seconds while an update is being worked on)
        setRecord((old) => (old && JSON.stringify(old) === JSON.stringify(data) ? old : data));
        setError("");
        const toDecide = data.capabilities.approve || data.capabilities.sign;
        const stage = `${data.id}:${data.workingVersion?.id}:${data.workingVersion?.status}`;
        // whoever has an update to decide lands on the content to be decided; the first reading only. The work screen opens on the content tab,
        // where the buttons for the file are; the viewing screen opens on the general information
        if (!seen.current && data.chain.status === "SETUP" && data.capabilities.configureSignatures) setTab("signatures");
        else if (!seen.current && (toDecide || mode === "work")) setTab("content");
        seen.current = stage;
      })
      .catch((e) => { if (!denyAccess(e)) setError(onlineRecordError(e)); });
  }, [recordId, mode]);
  useEffect(load, [load]);
  // the editor is in a tab of its own: coming back here shows what happened there
  useEffect(() => {
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);
  // while an update is being worked on, the screen asks again every few seconds: the file reaches the record when the editor saves, and only then can it be submitted
  const updating = mode === "work" && record?.workingVersion?.status === "EDITING" && record.workingVersion.kind !== "SETUP";
  useEffect(() => {
    if (!updating) return undefined;
    const timer = window.setInterval(load, 4000);
    return () => window.clearInterval(timer);
  }, [updating, load]);

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!record) return <FullPageLoading text="Loading…" />;

  const { capabilities: can, currentVersion: current, workingVersion: working } = record;
  const back = () => navigateTo(ROUTES.DOCUMENTS.ONLINE_RECORDS);

  const run = async (action: () => Promise<OnlineRecordDetail>, done: [title: string, message: string]) => {
    setBusy(true);
    try {
      const next = await action();
      setRecord(next);
      showToast({ type: "success", title: tr(done[0]), message: trFormat(done[1], { number: next.recordNo }) });
      return next;
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const editorTab = () => takeEditorTab(record.id, navigateTo);

  const openForUpdate = async () => {
    const open = editorTab();
    const next = await run(() => onlineRecordApi.open(record.id), ["Working version opened", "Online record {number}: you can now edit the working version."]);
    open(Boolean(next?.workingVersion));
  };

  const sign = async ({ reason, signatureToken }: { reason: string; signatureToken: string }) => {
    if (!working || !signing) return;
    const action = signing;
    await run(
      () => (action === "approve" ? onlineRecordApi.approve(working.id, { reason, signatureToken }) : action === "sign" ? onlineRecordApi.sign(working.id, { reason, signatureToken }) : onlineRecordApi.reject(working.id, { reason, signatureToken })),
      action === "approve" ? ["Update approved", "Online record {number}: the update was approved."] : action === "sign" ? ["Signed", "Online record {number}: your signature was recorded."] : ["Update sent back", "Online record {number}: the update went back to the updater."],
    );
    setSigning(undefined);
  };

  const setUpSignatures = async () => {
    const open = editorTab();
    const next = await run(() => onlineRecordApi.startChainSetup(record.id), ["Ready for signature boxes", "Online record {number}: place the signature boxes in the file."]);
    setTab("signatures");
    open(Boolean(next?.workingVersion));
  };

  const exportPdf = async () => {
    if (!current) return;
    setBusy(true);
    try {
      const blob = await onlineRecordApi.pdf(current.id);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${record.recordNo}-v${current.versionNo}.pdf`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
    }
  };

  const button = (label: string, onClick: () => void, disabled = false, primary = false) => (
    <Button size="sm" variant={primary ? "default" : "outline-emerald"} className="whitespace-nowrap" disabled={disabled || busy} onClick={onClick}>{tr(label)}</Button>
  );
  // somebody who has nothing to do here sees the record on the viewing screen; the work screen is for those who can act (DEC-DOC-2026-12-06-08)
  const hasWork = can.openForUpdate || can.edit || can.submit || can.discard || can.handOver || can.approve || can.reject || can.sign || can.setUpSignatures || can.configureSignatures
    || can.replaceSigner || can.replaceUpdater;
  const work = mode === "work";
  if (work && !hasWork && !busy) return <Navigate to={ROUTES.DOCUMENTS.ONLINE_RECORD(record.id)} replace />;
  // Back is the only button in the header of both screens; the others are in the footer
  const commands = (
    <>
      {button("Back", back)}
    </>
  );
  // the buttons are in the footer, in every tab, and only the ones that can be used now (the primary action is the last); the viewing screen has View Document and Export PDF
  const settingUpFile = working?.kind === "SETUP";
  const at = (target: string, action: () => void) => () => { setTab(target); action(); };
  const footerButtons = (
    <>
      {/* View Document and Export PDF are in every tab; the work screen is reached from the Process action of the list, or from a notice */}
      {button("View Document", () => navigateTo(ROUTES.DOCUMENTS.DETAIL(record.documentId)))}
      {can.exportPdf && button("Export PDF", () => void exportPdf())}
      {work && can.replaceUpdater && button("Replace Updater", () => setReplacingUpdater(true))}
      {/* every button is in every tab, when the person may use it now; one that belongs to a tab takes the person to that tab */}
      {work && (
        <>
          {can.discard && !settingUpFile && button("Discard Working Version", at("content", () => setDiscardOpen(true)))}
          {can.handOver && button("Hand Over", at("content", () => setHandingOver(true)))}
          {can.edit && !settingUpFile && button("Continue Updating", at("content", () => editorTab()(true)), false, !(can.submit && working?.changed))}
          {can.submit && working?.changed && button("Submit for Approval", at("content", () => setSubmitting(true)), false, true)}
          {can.openForUpdate && button("Open to Update", at("content", () => void openForUpdate()), false, true)}
          {can.setUpSignatures && button("Set Up Signatures", at("signatures", () => void setUpSignatures()), false, true)}
          {can.edit && settingUpFile && button("Continue Setting Up Signatures", at("signatures", () => editorTab()(true)))}
          {/* Read the File Again, Save and Activate are put here by the Signatures tab, which stays while the signatures are being set up */}
          <div ref={setFooter} className="contents" />
          {can.reject && button("Reject", at("content", () => setSigning("reject")))}
          {can.approve && button("Approve Update", at("content", () => setSigning("approve")), false, true)}
          {can.sign && button("Sign", at("content", () => setSigning("sign")), false, true)}
        </>
      )}
    </>
  );

  const waiting = working?.status === "PENDING_APPROVAL" ? working : undefined;
  // who has to sign or approve the update that is waiting: the one whose turn it is in the chain, else the approver the document named
  const turnStep = waiting && record.chain.nextStepNo != null ? record.chain.steps.find((st) => st.stepNo === record.chain.nextStepNo) : undefined;
  const waitingFor = !waiting ? undefined
    : turnStep ? trFormat("{name} (step {no} of {total})", { name: turnStep.userName ?? "-", no: record.chain.steps.findIndex((st) => st.stepNo === turnStep.stepNo) + 1, total: record.chain.steps.length })
      : record.chain.status !== "ACTIVE" ? record.approverName ?? undefined : undefined;
  // the latest version: the one being updated or waiting for approval, else the approved one. What changed is read in the Update History tab
  const viewed = working ?? current;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader title={tr(work ? "Process Online Record" : "Online Record Details")} breadcrumbItems={work ? onlineRecordWork(navigateTo) : onlineRecordDetail(navigateTo)} actions={commands} />

        {record.stopped && (
          <WarningBanner variant="warning" role="status">
            <p className="font-medium">{tr("This record is no longer used.")}</p>
            <p>{tr("The Effective revision of the document is not the one this record was made from. Make a new record from the document; this one stays for the history.")}</p>
          </WarningBanner>
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <TabNav
            tabs={[{ id: "general", label: tr("General Information") }, { id: "content", label: tr("Content") }, { id: "versions", label: tr("Update History"), count: record.versions.length },
              ...(record.chain.status !== "NONE" || can.setUpSignatures ? [{ id: "signatures", label: tr("Signatures"), count: record.chain.steps.length || undefined }] : []), { id: "audit", label: tr("Audit Trail") }]}
            activeTab={tab}
            onChange={setTab}
            layoutId="online-record-tab"
          />
          <div className="p-4 md:p-5">
            {tab === "content" && (
              <div className="space-y-3">
                {waiting && (
                  <>
                    {waitingFor && !can.sign && !can.approve && (
                      <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{trFormat("Waiting for {name} to sign", { name: turnStep?.userName ?? waitingFor })}</div>
                    )}
                  </>
                )}
                {viewed && (
                  <OnlyOfficeDocumentViewer
                    key={viewed.id}
                    revisionId={`record-${viewed.id}`}
                    watchForChanges={false}
                    loadConfig={() => onlineRecordApi.viewConfig(viewed.id, false)}
                  />
                )}
              </div>
            )}
            {tab === "versions" && <OnlineRecordHistory versions={record.versions} />}
            {(tab === "signatures" || work) && <OnlineRecordSignatures record={record} onRecord={setRecord} footer={work ? footer : null} work={work} visible={tab === "signatures"} reveal={() => setTab("signatures")} />}
            {tab === "general" && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                <ReadOnlyField label="Created By" value={record.createdByName} />
                <ReadOnlyField label="Created Date" value={formatDateTime(record.createdAt)} />
                <ReadOnlyField label="Record Number" value={record.recordNo} />
                <ReadOnlyField label="Record Name" value={record.name} />
                <ReadOnlyField label="Document Number" value={record.documentNumber} />
                <ReadOnlyField label="Document Name" value={record.documentName} />
                <ReadOnlyField label="Template Revision" value={current?.revisionNumber} hint={tr("The signatures in the file approve the template.")} />
                <ReadOnlyField label="Revision Number" value={record.templateRevision} hint={record.stopped ? tr("The document has a newer revision than the record.") : undefined} />
                <ReadOnlyField label="Approved Content Version" value={current ? String(current.versionNo) : ""} />
                <ReadOnlyField label="Status" value={tr(STATUS_LABEL[working?.status ?? "APPROVED"])} />
                {waitingFor && <ReadOnlyField label="Waiting For" value={waitingFor} />}
                <ReadOnlyField label="Content Updated By" value={current?.decidedAt ? current.editedByName : ""} hint={current && !current.decidedAt ? tr("As created from the template; no update yet.") : undefined} />
                <ReadOnlyField label="Approver of Approved Version" value={current?.decidedByName} />
                <ReadOnlyField label="Content Approved On" value={current?.decidedAt ? formatDateTime(current.decidedAt) : ""} />
                {working && <ReadOnlyField label="Version Being Updated" value={`${working.versionNo} · ${working.editedByName}`} />}
                <ReadOnlyField label="Additions only" value={record.appendOnly ? tr("Yes") : tr("No")} />
                {record.approverName && <ReadOnlyField label="Approver of each update" value={record.approverName} />}
                <ReadOnlyField label="Signature Chain" value={tr(CHAIN_LABEL[record.chain.status])} hint={record.chain.status === "ACTIVE" ? tr("Each update is signed in turn, in the file; the last signature approves it.") : undefined} />
                <ReadOnlyField label="Who updates the record" value={record.maintainers.join(", ")} />
                {working?.status === "EDITING" && working.rejectReason && <ReadOnlyField label="Reason for Sending Back" value={working.rejectReason} />}
              </div>
            )}
            {tab === "audit" && <AuditTrailTab entityType="ONLINE_RECORD" entityId={record.id} />}
          </div>
        </div>

      {/* the buttons of the tab being looked at: the tab puts them here, and only the ones that can be used now */}
      {footerButtons && <div data-testid="online-record-footer" className="flex flex-wrap items-center gap-3 empty:hidden">{footerButtons}</div>}

      {handingOver && working && <OnlineRecordHandOver record={record} versionId={working.id} onRecord={setRecord} onClose={() => setHandingOver(false)} />}

      {replacingUpdater && <OnlineRecordReplaceUpdater record={record} onRecord={setRecord} onClose={() => setReplacingUpdater(false)} />}

      {submitting && working && (
        <OnlineRecordSubmit
          record={record}
          versionId={working.id}
          onClose={() => setSubmitting(false)}
          onSubmitted={(next) => { setSubmitting(false); setRecord(next); showToast({ type: "success", title: tr("Sent for approval"), message: trFormat("Online record {number} is waiting for approval.", { number: next.recordNo }) }); }}
        />
      )}

      <FormModal
        isOpen={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={tr("Discard Working Version")}
        confirmText={tr("Discard")}
        confirmVariant="destructive"
        confirmDisabled={!discardReason.trim() || busy}
        onConfirm={() => {
          if (!working) return;
          void run(() => onlineRecordApi.discard(working.id, discardReason.trim()), ["Working version discarded", "Online record {number}: the unsubmitted changes were removed."]).then(() => { setDiscardOpen(false); setDiscardReason(""); });
        }}
      >
        <FormField label={tr("Reason")} required><Textarea rows={3} maxLength={1000} value={discardReason} onChange={(e) => setDiscardReason(e.target.value)} /></FormField>
      </FormModal>

      <ESignatureModal
        isOpen={Boolean(signing)}
        onClose={() => setSigning(undefined)}
        onConfirm={sign}
        meaningCode={signing === "approve" ? "ONLINE_RECORD_APPROVED" : signing === "sign" ? "ONLINE_RECORD_SIGNED" : "ONLINE_RECORD_REJECTED"}
        targetDetails={{ code: record.recordNo, title: record.name }}
      />
    </div>
  );
}
