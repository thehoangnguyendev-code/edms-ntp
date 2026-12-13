import { useState } from "react";
import { Button } from "@/components/ui/button/Button";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast/Toast";
import { documentApi } from "@/api/documents";
import { getApiErrorMessage } from "@/utils/apiError";
import { todayInSiteZone } from "@/utils/format";
import { tr, trFormat } from "@/i18n";

/** The dates of the screen are dd/MM/yyyy; the request and the comparisons use yyyy-MM-dd. */
const displayToIso = (display?: string | null) => {
  const match = (display ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
};

/**
 * Document Control brings the Review Date of an effective document forward (or back up to Valid Until) without opening a revision: Valid Until and the revision stay, the reminders start again for the
 * new date. A reason and a signature are required.
 */
export function ChangeReviewDateAction({ documentId, documentNumber, documentName, reviewDate, validUntil, onDone }: {
  documentId: string;
  documentNumber: string;
  documentName: string;
  reviewDate?: string | null;
  validUntil: string;
  onDone: () => void | Promise<void>;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [signing, setSigning] = useState(false);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");

  const iso = displayToIso(date);
  const error = !iso
    ? undefined
    : iso > displayToIso(validUntil)
      ? trFormat("The Review Date cannot be after Valid Until ({date}).", { date: validUntil })
      : iso < todayInSiteZone()
        ? tr("The Review Date cannot be in the past.")
        : undefined;

  const confirm = async (signature: { signatureToken?: string }) => {
    try {
      await documentApi.changeReviewDate(documentId, { reviewDate: iso, reason: reason.trim(), signatureToken: signature.signatureToken as string });
      setSigning(false);
      setOpen(false);
      showToast({ type: "success", title: tr("Review Date changed"), message: trFormat("The review date is now {date}.", { date }), duration: 5000 });
      await onDone();
    } catch (failure) {
      setSigning(false);
      showToast({ type: "error", title: tr("The Review Date was not changed"), message: getApiErrorMessage(failure, tr("Try again, or check the document.")) });
    }
  };

  return (
    <>
      <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => { setDate(reviewDate ?? ""); setReason(""); setOpen(true); }}>
        {tr("Change Review Date")}
      </Button>
      <FormModal
        isOpen={open && !signing}
        onClose={() => setOpen(false)}
        title={tr("Change Review Date")}
        description={`${documentNumber} - ${documentName}`}
        confirmText={tr("Continue to sign")}
        size="md"
        confirmDisabled={!iso || Boolean(error) || date === reviewDate || !reason.trim()}
        onConfirm={() => setSigning(true)}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            {trFormat("Valid Until stays {date}. Choose a date for the periodic review that is not after it.", { date: validUntil })}
          </p>
          <DateTimePicker label={`${tr("Review Date")} *`} value={date} onChange={setDate} placeholder={tr("Select date")} showTime={false} error={error} />
          <div>
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5">{tr("Reason")} <span className="text-red-500">*</span></label>
            <textarea
              rows={3}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={tr("Enter reason")}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 resize-none placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            />
          </div>
        </div>
      </FormModal>
      <ESignatureModal
        isOpen={signing}
        onClose={() => setSigning(false)}
        onConfirm={confirm}
        actionTitle="Change Review Date"
        meaningDisplayName="Review Date Changed"
        meaningCode="REVIEW_DATE_CHANGED"
        targetDetails={{ code: documentNumber, title: documentName, revision: "" }}
        changes={[{ action: "Review Date", oldValue: reviewDate ?? "-", newValue: date, category: "status" }]}
      />
    </>
  );
}
