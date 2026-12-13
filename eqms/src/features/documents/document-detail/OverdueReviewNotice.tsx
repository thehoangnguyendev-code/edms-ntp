import React from "react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { displayDate, todayInSiteZone } from "@/utils/format";
import { tr } from "@/i18n";

/** Today is read in the time zone of the site (UTC+7), so that the screen and the server agree on what "overdue" means.
 * An Effective document whose periodic review date is before today (SOP.0001 5.3.6). The server holds the same rule in its overdue reminder. */
export const isReviewOverdue = (statusCode: string | undefined | null, reviewDate: string | undefined | null, today: string = todayInSiteZone()): boolean =>
  statusCode === "ACTIVE" && !!reviewDate && asIso(reviewDate) < today;

/** The screen receives the date as dd/MM/yyyy and the lists as yyyy-MM-dd; both are compared as yyyy-MM-dd. */
const asIso = (date: string): string => date.replace(/^(\d{2})\/(\d{2})\/(\d{4}).*$/, "$3-$2-$1").slice(0, 10);

/**
 * DC-DUTY-REMINDERS-2026-12-01 (owner decision): when somebody opens an Effective document whose periodic review is overdue, a warning says so. It is only a warning: the person closes it and reads on
 * (what the system does with an overdue document, beyond the e-mail reminders, waits for the deviation module). It shows once each time the document is opened.
 */
export const OverdueReviewNotice: React.FC<{ statusCode?: string | null; reviewDate?: string | null; documentNumber?: string | null; isLoading?: boolean }> = ({ statusCode, reviewDate, documentNumber, isLoading }) => {
  const [dismissed, setDismissed] = React.useState(false);
  const open = !dismissed && !isLoading && isReviewOverdue(statusCode, reviewDate);
  return (
    <AlertModal
      isOpen={open}
      onClose={() => setDismissed(true)}
      onConfirm={() => setDismissed(true)}
      type="warning"
      showCancel={false}
      confirmText="OK"
      title={tr("Periodic Review Overdue")}
      description={
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            {documentNumber ? `${documentNumber}: ` : ""}
            {tr("The periodic review of this document was due on")} <strong>{displayDate(reviewDate)}</strong> {tr("and has not been recorded. Document Control has to review it.")}
          </p>
          <p>{tr("You can close this message and keep reading the document.")}</p>
        </div>
      }
    />
  );
};
