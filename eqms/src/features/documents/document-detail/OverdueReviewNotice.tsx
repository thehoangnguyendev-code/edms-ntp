import React from "react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { displayDate } from "@/utils/format";
import { tr } from "@/i18n";

/** The day today in the time zone of the site (UTC+7), as yyyy-MM-dd, so that the screen and the server agree on what "overdue" means. */
export const todayInSiteZone = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

/** An Effective document whose periodic review date is before today (SOP.0001 5.3.6). The server holds the same rule in its overdue reminder. */
export const isReviewOverdue = (statusCode: string | undefined | null, reviewDate: string | undefined | null, today: string = todayInSiteZone()): boolean =>
  statusCode === "ACTIVE" && !!reviewDate && reviewDate.slice(0, 10) < today;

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
            {tr("The periodic review of this document was due on")} <strong>{displayDate(reviewDate)}</strong> {tr("and has not been recorded. Document Control has to review it (SOP.0001 5.3.6).")}
          </p>
          <p>{tr("You can close this message and keep reading the document.")}</p>
        </div>
      }
    />
  );
};
