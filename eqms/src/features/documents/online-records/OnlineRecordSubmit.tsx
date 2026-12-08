import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast/Toast";
import { Textarea } from "@/components/training/trainingFields";
import { tr } from "@/i18n";
import { OnlineRecordChangeList } from "./OnlineRecordChangeList";
import { onlineRecordApi, onlineRecordError, type OnlineRecordChangePreview, type OnlineRecordDetail } from "./onlineRecordApi";

interface Props {
  record: OnlineRecordDetail;
  versionId: string;
  onClose: () => void;
  onSubmitted: (record: OnlineRecordDetail) => void;
}

/** Submitting an update: the editor is asked to save, what changed is listed, each change of approved content gets its reason, then the basis and the signature. Mounted while open. */
export const OnlineRecordSubmit = ({ record, versionId, onClose, onSubmitted }: Props) => {
  const { showToast } = useToast();
  const [preview, setPreview] = useState<OnlineRecordChangePreview>();
  const [error, setError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [basis, setBasis] = useState("");
  const [signing, setSigning] = useState(false);

  useEffect(() => {
    let current = true;
    onlineRecordApi.changes(versionId).then((data) => current && setPreview(data)).catch((e) => current && setError(onlineRecordError(e)));
    return () => { current = false; };
  }, [versionId]);

  const existing = preview?.changes.filter((c) => c.kind !== "ADDED") ?? [];
  const blocked = preview?.unchanged ? tr("Nothing was changed in the file, so there is nothing to submit.")
    : preview?.additionsOnly && existing.length > 0 ? tr("This record only allows additions: approved content must not be changed or removed.") : "";
  const complete = Boolean(preview) && !blocked && Boolean(basis.trim()) && existing.every((c) => reasons[c.key]?.trim());

  const sign = async ({ reason, signatureToken }: { reason: string; signatureToken: string }) => {
    try {
      onSubmitted(await onlineRecordApi.submit(versionId, { reason, basis, signatureToken, changeReasons: reasons }));
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
      onClose();
    }
  };

  return (
    <>
      <FormModal isOpen={!signing} onClose={onClose} size="2xl" title={tr("Submit for Approval")} confirmText={tr("Continue to Sign")} confirmDisabled={!complete} onConfirm={() => setSigning(true)}>
        <div className="space-y-4">
          {!preview && !error && (
            <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />{tr("Saving and reading the changes…")}</p>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {blocked && <p role="alert" className="text-sm text-red-700">{blocked}</p>}
          {preview && !preview.unchanged && (
            <OnlineRecordChangeList changes={preview.changes} reasons={reasons} onReason={preview.additionsOnly ? undefined : (key, value) => setReasons((all) => ({ ...all, [key]: value }))} />
          )}
          {preview && !blocked && (
            <FormField label={tr("Based on")} required hint={tr("The report, request or event this update comes from, for example the number of a validation report.")}>
              <Textarea rows={3} maxLength={1000} value={basis} onChange={(e) => setBasis(e.target.value)} />
            </FormField>
          )}
        </div>
      </FormModal>
      <ESignatureModal isOpen={signing} onClose={onClose} onConfirm={sign} meaningCode="ONLINE_RECORD_SUBMITTED" targetDetails={{ code: record.recordNo, title: record.name }} />
    </>
  );
};
