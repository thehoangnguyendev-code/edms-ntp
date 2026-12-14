import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { config } from "@/config";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { Button } from "@/components/ui/button/Button";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { ROUTES } from "@/config/routes";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { tr, trFormat } from "@/i18n";
import { useToast } from "@/components/ui/toast/Toast";
import { OnlineRecordEditor } from "./OnlineRecordEditor";
import { OnlineRecordSubmit } from "./OnlineRecordSubmit";
import { onlineRecordApi, onlineRecordError, type OnlineRecordDetail } from "./onlineRecordApi";
import { AccessDenied, isAccessRefused } from "@/components/ui/document-state/PageAccess";

/** The working version in OnlyOffice over the whole tab, with only what the work needs above it: which record, submit, close. */
export function OnlineRecordEditorPage() {
  const { recordId = "" } = useParams();
  const { navigateTo } = useNavigateWithLoading();
  const [record, setRecord] = useState<OnlineRecordDetail>();
  const [error, setError] = useState("");
  const [refused, setRefused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [inserting, setInserting] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    onlineRecordApi.get(recordId).then(setRecord).catch((e) => { setRefused(isAccessRefused(e)); setError(onlineRecordError(e)); });
  }, [recordId]);
  useEffect(() => {
    if (record) document.title = `${record.recordNo} · ${record.name}`;
  }, [record]);

  // the next free number is read from the saved file (the editor is asked to save first); the editor types the box at the cursor and says whether it did
  const insertBox = async () => {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[name="frameEditor"]');
    if (!frame?.contentWindow || !working) return showToast({ type: "error", title: tr("Not completed"), message: tr("The editor is not ready yet.") });
    setInserting(true);
    try {
      const { boxes } = await onlineRecordApi.boxes(working.id);
      const origin = new URL(config.onlyOffice.documentServerUrl, window.location.href).origin;
      const done = await new Promise<boolean>((resolve) => {
        const answer = (event: MessageEvent) => {
          if (event.source !== frame.contentWindow || event.data?.channel !== "eqms-insert") return;
          window.removeEventListener("message", answer);
          resolve(Boolean(event.data.done));
        };
        window.addEventListener("message", answer);
        frame.contentWindow?.postMessage({ channel: "eqms-insert", kind: "box", text: `{{SIGN:${(boxes.length ? Math.max(...boxes) : 0) + 1}}}` }, origin);
        window.setTimeout(() => { window.removeEventListener("message", answer); resolve(false); }, 5000);
      });
      if (!done) showToast({ type: "error", title: tr("Not completed"), message: tr("The editor did not take the signature box.") });
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setInserting(false);
    }
  };

  // a tab opened from the record closes; one reached by its address goes to the record
  const close = () => {
    window.close();
    window.setTimeout(() => navigateTo(ROUTES.DOCUMENTS.ONLINE_RECORD_WORK(recordId)), 200);
  };

  if (!record && !error) return <FullPageLoading text="Loading…" />;
  if (refused) return <div className="flex min-h-screen items-center justify-center bg-white"><AccessDenied /></div>;
  const working = record?.workingVersion;
  const editable = Boolean(record?.capabilities.edit && working && !submitted);
  const settingUp = working?.kind === "SETUP";

  return (
    <div className="flex h-screen flex-col bg-white">
      {/* a phone: logo and buttons on one line, the record below; from md: the record at the left, the logo in the middle, the buttons at the right */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 px-3 py-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="order-3 w-full min-w-0 text-sm md:order-1 md:w-auto" title={record ? `${record.recordNo} ${record.name}` : undefined}>
          {record && (
            <p className="truncate">
              <span className="font-semibold text-slate-900">{record.recordNo}</span> <span className="text-slate-700">{record.name}</span>
            </p>
          )}
          {editable && working && (
            <p className="truncate text-xs text-slate-500 md:inline md:text-sm">
              <span className="hidden md:inline"> </span>{trFormat("Version {no}", { no: working.versionNo })}{record?.appendOnly && ` · ${tr("Additions only")}`}
            </p>
          )}
          {editable && working?.rejectReason && <p className="text-xs text-red-700">{trFormat("Sent back: {reason}", { reason: working.rejectReason })}</p>}
        </div>
        <BrandLogo className="order-1 h-7 w-auto object-contain md:order-2 md:h-8" />
        <div className="order-2 ml-auto flex shrink-0 gap-2 md:order-3">
          <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={close}><span className="md:hidden">{tr("Close")}</span><span className="hidden md:inline">{tr("Close editor")}</span></Button>
          {editable && settingUp && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" disabled={inserting} onClick={() => void insertBox()}><span className="md:hidden">{tr("Insert Box")}</span><span className="hidden md:inline">{tr("Insert Signature Box")}</span></Button>}
          {editable && record?.capabilities.submit && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => setSubmitting(true)}><span className="md:hidden">{tr("Send for Approval")}</span><span className="hidden md:inline">{tr("Submit for Approval")}</span></Button>}
        </div>
      </header>

      {editable && working ? (
        <OnlineRecordEditor versionId={working.id} />
      ) : (
        <p role={error ? "alert" : "status"} className="p-6 text-sm text-slate-700">
          {error || tr(submitted ? "The update was submitted for approval. You can close this tab." : "There is no working version for you to edit.")}
        </p>
      )}

      {submitting && record && working && (
        <OnlineRecordSubmit record={record} versionId={working.id} onClose={() => setSubmitting(false)} onSubmitted={(next) => { setSubmitting(false); setRecord(next); setSubmitted(true); }} />
      )}
    </div>
  );
}
