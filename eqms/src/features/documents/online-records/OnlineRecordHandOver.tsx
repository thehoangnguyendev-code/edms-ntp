import { useState } from "react";
import { FormField } from "@/components/ui/form/responsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select } from "@/components/ui/select/Select";
import { useToast } from "@/components/ui/toast/Toast";
import { Textarea } from "@/components/training/trainingFields";
import { tr, trFormat } from "@/i18n";
import { onlineRecordApi, onlineRecordError, type OnlineRecordDetail } from "./onlineRecordApi";

/**
 * The working version goes to another person who updates this record: the first fills in, the second completes it and submits (and signs the first box). No signature, a reason;
 * the Audit Trail keeps who gave it to whom. What was typed is kept as it is.
 */
export function OnlineRecordHandOver({ record, versionId, onRecord, onClose }: { record: OnlineRecordDetail; versionId: string; onRecord: (next: OnlineRecordDetail) => void; onClose: () => void }) {
  const { showToast } = useToast();
  const holder = record.workingVersion?.editedById;
  const others = record.maintainerList.filter((p) => p.id !== holder);
  const [to, setTo] = useState(others.length === 1 ? others[0].id : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const handOver = async () => {
    setBusy(true);
    try {
      onRecord(await onlineRecordApi.handOver(versionId, { toUserId: to, reason: reason.trim() }));
      showToast({ type: "success", title: tr("Record handed over"), message: trFormat("Online record {number} was handed over to another person.", { number: record.recordNo }) });
      onClose();
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormModal isOpen onClose={onClose} title={tr("Hand Over")} confirmText={tr("Hand Over")} confirmDisabled={!to || !reason.trim() || busy} onConfirm={() => void handOver()}>
      <div className="space-y-4">
        <Select label={tr("Hand over to")} value={to} enableSearch={false} options={others.map((p) => ({ value: p.id, label: p.fullName, raw: true }))} onChange={(v) => setTo(String(v))} />
        <FormField label={tr("Reason")} required>
          <Textarea value={reason} maxLength={1000} rows={3} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        <p className="text-xs text-slate-500">{tr("What was typed is kept. The new person completes the update and submits it; the first box is signed by whoever submits.")}</p>
      </div>
    </FormModal>
  );
}
