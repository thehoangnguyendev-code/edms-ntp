import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormField } from "@/components/ui/form/responsiveForm";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast/Toast";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { trainingCopyApi, trainingError, type TrainingCopyLog, type TrainingCopyRecipient, type TrainingCopyRow, type TrainingCopyType } from "@/api/trainingActivities";
import { TabBlock } from "./TrainingDetailLayout";
import { formatDateTime } from "@/utils/format";
import { tr, trFormat } from "@/i18n";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";

/**
 * The log of the copies of a requirement or a job assignment (SOP.0003 5.3.2 and 5.3.10): which departments were sent a copy, by whom and when, and who received it.
 * The log records the fact; each row is kept as it was written.
 */
export function TrainingCopyBlock({ type, objectId, title = "Copies Sent To Departments", actionSlot, onCount }: {
  type: TrainingCopyType;
  objectId: string;
  title?: string;
  /** Where "Send a Copy" goes when the screen keeps it with its command buttons (null until that place is drawn). Left out: the button stays in this block. */
  actionSlot?: HTMLElement | null;
  /** How many copies the log holds, for the tab that names this block. */
  onCount?: (count: number) => void;
}) {
  const { showToast } = useToast();
  const [log, setLog] = useState<TrainingCopyLog>();
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestId = useRef(0);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    const id = ++requestId.current;
    setFailed(false);
    trainingCopyApi.list(type, objectId).then((next) => {
      if (id === requestId.current) setLog(next);
    }).catch(() => {
      if (id !== requestId.current) return;
      setLog(undefined);
      setFailed(true);
    });
  }, [type, objectId]);
  useEffect(() => {
    setLog(undefined);
    load();
    return () => { requestId.current++; };
  }, [load]);
  useEntityChanged(["TRAINING"], load);
  const count = log?.rows.length;
  useEffect(() => { if (count !== undefined) onCount?.(count); }, [count, onCount]);

  const receive = async (row: TrainingCopyRow) => {
    setBusy(true);
    try {
      await trainingCopyApi.receive(row.id);
      load();
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
    } finally {
      setBusy(false);
    }
  };
  const remind = async (row: TrainingCopyRow) => {
    setBusy(true);
    try {
      setLog(await trainingCopyApi.remind(row.id));
      showToast({ type: "success", title: tr("Reminder sent"), message: row.departmentName });
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
    } finally {
      setBusy(false);
    }
  };
  const action = (r: TrainingCopyRow) => {
    if (r.canReceive) return <Button size="sm" disabled={busy} onClick={() => void receive(r)}>{tr("Confirm received")}</Button>;
    if (r.canRemind) return <Button size="sm" variant="outline-emerald" disabled={busy} onClick={() => void remind(r)}>{tr("Remind")}</Button>;
    return r.headMissing ? <span className="text-xs text-amber-700">{tr("No Department Head")}</span> : null;
  };
  const columns: DataTableColumn<TrainingCopyRow>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, i) => i + 1 },
    { id: "department", header: "Department", cell: (r) => r.departmentName },
    { id: "sentBy", header: tr("Sent By"), cell: (r) => r.sentByName },
    { id: "sent", header: tr("Sent On"), cell: (r) => formatDateTime(r.sentAt) },
    { id: "receivedBy", header: tr("Received By"), cell: (r) => (r.receivedAt ? r.receivedByName ?? "—" : <span className="text-amber-700">{tr("Not yet")}</span>) },
    { id: "received", header: tr("Received On"), cell: (r) => (r.receivedAt ? formatDateTime(r.receivedAt) : "—") },
    { id: "note", header: "Note", cell: (r) => <div className="max-w-64 whitespace-normal text-xs text-slate-600">{r.note ?? "—"}</div> },
    { id: "action", header: "Action", cell: action },
  ];
  if (failed) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
      {tr("Unable to load data. Please try again.")}
      <Button variant="outline" onClick={load}>{tr("Try again")}</Button>
    </div>
  );
  if (!log) return <div role="status">{tr("Loading...")}</div>;
  // A block with its own title says nothing when there is nothing to say; under a tab (no title) the tab must not be blank.
  if (title && log.rows.length === 0 && !log.canSend) return null;
  const inBlock = actionSlot === undefined;
  const send = log.canSend ? <Button size="sm" variant={inBlock ? "default" : "outline-emerald"} className="whitespace-nowrap" onClick={() => { load(); setSending(true); }}>{tr("Send a Copy")}</Button> : undefined;
  return (
    <>
      {actionSlot && send && createPortal(send, actionSlot)}
      <TabBlock title={title} action={inBlock ? send : undefined}>
        <DataTable rows={log.rows} getRowKey={(r) => r.id} columns={columns} emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("No copy sent yet.")} />} />
      </TabBlock>
      {sending && <SendDialog type={type} objectId={objectId} recipients={(log.recipients ?? []).filter((d) => !log.rows.some((r) => r.departmentId === d.departmentId))} onClose={() => setSending(false)} onSent={(next) => { setLog(next); setSending(false); }} />}
    </>
  );
}

/** A shorter row on a phone, where the list is scrolled with a finger. */
const ROW_PADDING = "py-2 sm:py-3";

function SendDialog({ type, objectId, recipients, onClose, onSent }: { type: TrainingCopyType; objectId: string; recipients: TrainingCopyRecipient[]; onClose: () => void; onSent: (log: TrainingCopyLog) => void }) {
  const { showToast } = useToast();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // why the last attempt failed: it stays in the window (a toast is gone in seconds) and the same choice can be sent again
  const [failure, setFailure] = useState<string>();
  const toggle = (id: string) => { setFailure(undefined); setChosen((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  // a head can be taken away while the window is open: what is no longer offered is not sent
  const picked = recipients.filter((d) => d.sendable && chosen.has(d.departmentId)).map((d) => d.departmentId);
  const send = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      onSent(await trainingCopyApi.send(type, objectId, picked));
    } catch (e) {
      const reason = trainingError(e);
      setFailure(reason);
      showToast({ type: "error", title: tr("Copy not sent"), message: reason });
    } finally {
      setBusy(false);
    }
  };
  const columns: DataTableColumn<TrainingCopyRecipient>[] = [
    { id: "department", header: "Department", cellClassName: ROW_PADDING, cell: (d) => d.departmentName },
    { id: "head", header: tr("Department Head"), cellClassName: ROW_PADDING, cell: (d) => d.headName ?? <span className="text-amber-700">{tr("No Department Head")}</span> },
    { id: "username", header: tr("Username"), cellClassName: ROW_PADDING, cell: (d) => d.headUsername ?? "—" },
    { id: "email", header: tr("Email"), cellClassName: ROW_PADDING, cell: (d) => d.headEmail || "—" },
  ];
  const blocked = recipients.filter((d) => !d.sendable).length;
  return (
    <FormModal isOpen onClose={onClose} onConfirm={() => void send()} title={tr("Send a Copy")} description={tr("Record that a copy was sent to the departments concerned. Each department confirms when it receives it.")} confirmText={failure ? tr("Try again") : tr("Record sending")} isLoading={busy} confirmDisabled={picked.length === 0} size="3xl">
      <div className="grid gap-4">
        {failure && <WarningBanner variant="error" role="alert" title={tr("The copy was not sent")} description={<><p>{tr(failure)}</p><p>{tr("Nothing was recorded. Correct the cause or press Try again.")}</p></>} />}
        {blocked > 0 && <WarningBanner description={trFormat("{count} department(s) have no Department Head and cannot be chosen. Add one in Settings > Dictionaries > Departments.", { count: blocked })} />}
        <FormField label={tr("Departments")} required>
          {/* one border, drawn by this box: the table inside has none, so its corners and this box's corners are the same curve */}
          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
            <DataTable className="rounded-none border-0" rows={recipients} getRowKey={(d) => d.departmentId} columns={columns}
              rowClassName={(d) => (d.sendable ? "" : "bg-slate-50 text-slate-400")}
              selection={{ visible: true, cellClassName: ROW_PADDING, cell: (d) => <Checkbox className="min-h-6 sm:min-h-0" aria-label={d.departmentName} checked={d.sendable && chosen.has(d.departmentId)} disabled={!d.sendable} onChange={() => toggle(d.departmentId)} /> }}
              emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("Every department already has a copy.")} />} />
          </div>
        </FormField>
      </div>
    </FormModal>
  );
}
