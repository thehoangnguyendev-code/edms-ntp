import { displayDate, todayInSiteZone } from "@/utils/format";
import { useState } from "react";
import { Button } from "@/components/ui/button/Button";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select } from "@/components/ui/select/Select";
import { useToast } from "@/components/ui/toast/Toast";
import { documentApi } from "@/api/documents";
import { getApiErrorMessage } from "@/utils/apiError";
import { tr, trFormat } from "@/i18n";

type Outcome = "NO_CHANGE" | "NEEDS_CHANGE";

/** The picker works in dd/MM/yyyy; the request and the state keep an ISO date (yyyy-MM-dd). */
const isoToDisplay = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : "";
};
const displayToIso = (display: string) => {
  const match = display.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
};

/**
 * SOP.0001 5.3.6: the Document Control Officer records the periodic review of an effective document. No change: the review date and the expiry date move on by the review cycle, counted from
 * the day of the review. A change is needed: the review is recorded and the Officer opens the next revision (Edit Revision for Upgrade). Signed; kept with the document.
 */
export function PeriodicReviewAction({ documentId, documentNumber, documentName, reviewDate, cycleMonths, onDone }: {
  documentId: string;
  documentNumber: string;
  documentName: string;
  reviewDate?: string | null;
  cycleMonths?: number | null;
  onDone: () => void | Promise<void>;
}) {
  const { showToast } = useToast();
  const today = todayInSiteZone();
  const [open, setOpen] = useState(false);
  const [signing, setSigning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [reviewedOn, setReviewedOn] = useState(today);
  const [comment, setComment] = useState("");

  const confirm = async (signature: { signatureToken?: string }) => {
    try {
      const done = await documentApi.recordPeriodicReview(documentId, { outcome: outcome as Outcome, reviewedOn, comment: comment.trim() || undefined, signatureToken: signature.signatureToken as string });
      setSigning(false);
      setOpen(false);
      showToast({
        type: "success",
        title: tr("Periodic review recorded"),
        message: done.needsChange ? tr("A change is needed: open the next revision with Edit Revision for Upgrade.") : trFormat("The review date is now {date}.", { date: displayDate(`${done.newReviewDate}T00:00:00`) }),
        duration: 5000,
      });
      await onDone();
    } catch (error) {
      setSigning(false);
      showToast({ type: "error", title: tr("The periodic review was not recorded"), message: getApiErrorMessage(error, tr("Try again, or check the document.")) });
    }
  };

  return (
    <>
      <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => { setOutcome(""); setReviewedOn(today); setComment(""); setOpen(true); }}>
        {tr("Record Periodic Review")}
      </Button>
      <FormModal
        isOpen={open && !signing}
        onClose={() => setOpen(false)}
        title={tr("Record Periodic Review")}
        description={`${documentNumber} - ${documentName}`}
        confirmText={tr("Continue to sign")}
        size="md"
        confirmDisabled={!outcome || !reviewedOn || reviewedOn > today || (outcome === "NO_CHANGE" && !cycleMonths)}
        onConfirm={() => setSigning(true)}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            {reviewDate ? trFormat("The review date of this document is {date}.", { date: reviewDate }) : ""} {tr("If nothing has to change, the review date moves on by the review cycle from the day of the review. If a change is needed, the review is recorded and you open the next revision.")}
          </p>
          <FormField label={tr("Result of the review")} required>
            <Select
              value={outcome}
              onChange={(value) => setOutcome(String(value) as Outcome)}
              options={[
                { value: "NO_CHANGE", label: tr("No change is needed") },
                { value: "NEEDS_CHANGE", label: tr("A change is needed") },
              ]}
              placeholder={tr("Choose")}
              enableSearch={false}
            />
          </FormField>
          {outcome === "NO_CHANGE" && !cycleMonths && <p className="text-xs text-red-600">{tr("The document has no Periodic Review Cycle (Months). Set it before recording a review without change.")}</p>}
          <div>
            <DateTimePicker
              label={`${tr("Date of the review")} *`}
              value={isoToDisplay(reviewedOn)}
              onChange={(value) => setReviewedOn(displayToIso(value))}
              placeholder={tr("Select date")}
              showTime={false}
              error={reviewedOn > today ? tr("The date of the review cannot be in the future.") : undefined}
            />
          </div>
          <div>
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Comment")}</label>
            <textarea
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={tr("Enter comment (optional)")}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 resize-none placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
            />
          </div>
        </div>
      </FormModal>
      <ESignatureModal
        isOpen={signing}
        onClose={() => setSigning(false)}
        onConfirm={confirm}
        actionTitle="Record Periodic Review"
        meaningDisplayName="Periodic Review Recorded"
        meaningCode="PERIODIC_REVIEW_RECORDED"
        targetDetails={{ code: documentNumber, title: documentName, revision: "" }}
        changes={[{ action: outcome === "NO_CHANGE" ? "Review Date moves on" : "Periodic review: a change is needed", oldValue: reviewDate ?? "-", newValue: outcome === "NO_CHANGE" ? `+${cycleMonths ?? "?"} months` : "-", category: "status" }]}
      />
    </>
  );
}
