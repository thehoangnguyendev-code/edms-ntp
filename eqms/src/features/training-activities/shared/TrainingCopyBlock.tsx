import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormField } from "@/components/ui/form/responsiveForm";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast/Toast";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { dictionaryApi } from "@/api/dictionary";
import { trainingCopyApi, trainingError, type TrainingCopyLog, type TrainingCopyRow, type TrainingCopyType } from "@/api/trainingActivities";
import { Input } from "@/components/training/trainingFields";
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

  const load = useCallback(() => { trainingCopyApi.list(type, objectId).then(setLog).catch(() => setLog(undefined)); }, [type, objectId]);
  useEffect(load, [load]);
  useEntityChanged(["TRAINING"], load);
  const count = log?.rows.length;
  useEffect(() => { if (count !== undefined) onCount?.(count); }, [count, onCount]);

  const receive = async (row: TrainingCopyRow) => {
    setBusy(true);
    try {
      await trainingCopyApi.receive(row.id);
      load();
    } catch (e) {
      showToast({ type: "error", title: tr("The action was not done"), message: trainingError(e) });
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
  if (!log) return null;
  // A block with its own title says nothing when there is nothing to say; under a tab (no title) the tab must not be blank.
  if (title && log.rows.length === 0 && !log.canSend) return null;
  const inBlock = actionSlot === undefined;
  const send = log.canSend ? <Button size="sm" variant={inBlock ? "default" : "outline-emerald"} className="whitespace-nowrap" onClick={() => setSending(true)}>{tr("Send a Copy")}</Button> : undefined;
  return (
    <>
      {actionSlot && send && createPortal(send, actionSlot)}
      <TabBlock title={title} action={inBlock ? send : undefined}>
        <DataTable rows={log.rows} getRowKey={(r) => r.id} columns={columns} emptyState={<TableEmptyState title={tr("Nothing to show")} description={tr("No copy sent yet.")} />} />
      </TabBlock>
      {sending && <SendDialog type={type} objectId={objectId} sentTo={log.rows.map((r) => r.departmentId)} withoutHead={log.departmentsWithoutHead ?? []} onClose={() => setSending(false)} onSent={(next) => { setLog(next); setSending(false); }} />}
    </>
  );
}

function SendDialog({ type, objectId, sentTo, withoutHead, onClose, onSent }: { type: TrainingCopyType; objectId: string; sentTo: string[]; withoutHead: string[]; onClose: () => void; onSent: (log: TrainingCopyLog) => void }) {
  const { showToast } = useToast();
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { dictionaryApi.getDepartments().then((l) => setDepartments(l.filter((d) => !sentTo.includes(d.id)).map((d) => ({ id: d.id, name: d.name })))).catch(() => setDepartments([])); }, [sentTo]);
  const toggle = (id: string) => setChosen((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const unheaded = departments.filter((d) => chosen.has(d.id) && withoutHead.includes(d.id)).map((d) => d.name).join(", ");
  const send = async () => {
    setBusy(true);
    try {
      onSent(await trainingCopyApi.send(type, objectId, [...chosen], note.trim() || undefined));
    } catch (e) {
      showToast({ type: "error", title: tr("The copy was not sent"), message: trainingError(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal isOpen onClose={onClose} onConfirm={() => void send()} title={tr("Send a Copy")} description={tr("Record that a copy was sent to the departments concerned. Each department confirms when it receives it.")} confirmText={tr("Record sending")} isLoading={busy} confirmDisabled={chosen.size === 0} size="md">
      <div className="grid gap-4">
        <FormField label={tr("Departments")} required>
          <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
            {departments.length === 0 ? <p className="text-sm text-slate-500">{tr("Every department already has a copy.")}</p> : departments.map((d) => (
              <Checkbox key={d.id} checked={chosen.has(d.id)} onChange={() => toggle(d.id)} label={withoutHead.includes(d.id) ? `${d.name} (${tr("No Department Head")})` : d.name} />
            ))}
          </div>
        </FormField>
        {unheaded && <WarningBanner description={trFormat("No one will be told of the copy sent to {departments}: there is no active Department Head. Add one, then use Remind.", { departments: unheaded })} />}
        <FormField label={tr("Note")}><Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
      </div>
    </FormModal>
  );
}
