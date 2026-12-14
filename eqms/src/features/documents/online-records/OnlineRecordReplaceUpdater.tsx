import { useCallback, useRef, useState } from "react";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select } from "@/components/ui/select/Select";
import { useToast } from "@/components/ui/toast/Toast";
import { metadataApi } from "@/api/metadata";
import { tr, trFormat } from "@/i18n";
import { onlineRecordApi, onlineRecordError, type OnlineRecordDetail } from "./onlineRecordApi";

/**
 * The person who updates the records of the document left, or another is given the work. Done on the record, at once, with a reason and a signature: the document is not changed
 * and no new revision is made. It applies to every record of the document; updates already made keep the name of the person who made them.
 */
export function OnlineRecordReplaceUpdater({ record, onRecord, onClose }: { record: OnlineRecordDetail; onRecord: (next: OnlineRecordDetail) => void; onClose: () => void }) {
  const { showToast } = useToast();
  const [from, setFrom] = useState(record.maintainerList.length === 1 ? record.maintainerList[0].id : "");
  const [to, setTo] = useState("");
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const found = useRef(new Map<string, string>());

  const searchPeople = useCallback(async (search: string) => {
    const page = await metadataApi.getUsersLookupPaged({ page: 1, limit: 20, search });
    return page.data.map((u) => {
      found.current.set(String(u.id), u.fullName);
      return { value: String(u.id), label: u.employeeCode ? `${u.fullName} (${u.employeeCode})` : u.fullName, raw: true };
    });
  }, []);

  const replace = async ({ reason, signatureToken }: { reason: string; signatureToken: string }) => {
    setBusy(true);
    try {
      onRecord(await onlineRecordApi.replaceUpdater(record.id, { fromUserId: from, toUserId: to, reason, signatureToken }));
      showToast({ type: "success", title: tr("Updater replaced"), message: trFormat("Online record {number} now has a new updater.", { number: record.recordNo }) });
      onClose();
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
      setSigning(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <FormModal isOpen={!signing} onClose={onClose} title={tr("Replace Updater")} confirmText={tr("Continue to Sign")} confirmDisabled={!from || !to || busy} onConfirm={() => setSigning(true)}>
        <div className="space-y-3">
          <Select label={tr("Person to replace")} value={from} enableSearch={false} options={record.maintainerList.map((p) => ({ value: p.id, label: p.fullName, raw: true }))} onChange={(v) => setFrom(String(v))} />
          <Select label={tr("New updater")} value={to} enableSearch options={to ? [{ value: to, label: found.current.get(to) ?? to, raw: true }] : []} onSearch={searchPeople} onChange={(v) => setTo(String(v))} />
          <p className="text-xs text-slate-500">{tr("The new person takes over the records of this document at once. Updates already made keep the name of the person who made them.")}</p>
        </div>
      </FormModal>
      <ESignatureModal isOpen={signing} onClose={() => setSigning(false)} onConfirm={replace} meaningCode="ONLINE_RECORD_UPDATER_REPLACED" targetDetails={{ code: record.recordNo, title: record.name }} />
    </>
  );
}
