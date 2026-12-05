import React from "react";
import { ControlledCopy } from "@/features/documents/controlled-copies/controlledCopies.types";
import { formatDateNumeric, formatDateTimePartsNumeric } from "@/utils/format";
import {
  controlledCopyDisplayNumber,
  formatControlledCopyNumber,
  formatDocumentLabel,
  formatDocumentRevisionLabel,
} from "@/features/documents/controlled-copies/display";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { usagePurposeLabel } from "@/features/documents/controlled-copies/usagePurpose";
import { tr } from "@/i18n";
import { withdrawalReason } from "@/features/documents/controlled-copies/detail/withdrawalReason";

interface DocumentInformationTabProps {
  controlledCopy: ControlledCopy;
  isBatchParent?: boolean;
  onNavigateToLinkedCopy?: (id: string) => void;
}

const yesNo = (value?: boolean | null) => (value ? "Yes" : "No");
const displayText = (value?: string | number | null) => {
  if (value === null || value === undefined) return "-";
  const text = String(value).trim();
  return text || "-";
};

export const DocumentInformationTab: React.FC<DocumentInformationTabProps> = ({
  controlledCopy,
  isBatchParent = false,
  onNavigateToLinkedCopy,
}) => {
  return (
    <div className="space-y-4 md:space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">

        {/* Document Number / Batch Number -- driven by the SAME isBatchParent flag as the
            label, not by controlledCopy.controlledCopyNumber's own pre-baked batch-vs-singleton
            guess (which is derived from `quantity` upstream and can drift out of sync with
            isBatchParent, e.g. once a member copy is reissued/destroyed and the two counts no
            longer agree) -- that mismatch was showing a member copy's own number under a "Batch
            Number" label. distributionBatchNumber is always the batch's own number, unconditionally. */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {isBatchParent ? "Batch Number" : tr("Document Number")}
          </label>
          <input
            type="text"
            value={controlledCopyDisplayNumber(controlledCopy, isBatchParent)}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Created */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Created")}
          </label>
          <input
            type="text"
            value={formatDateTimePartsNumeric(controlledCopy.createdDate, controlledCopy.createdTime)}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Opened By */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Opened By")}
          </label>
          <input
            type="text"
            value={controlledCopy.openedBy}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Business Unit */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Business Unit")}
          </label>
          <input
            type="text"
            value={controlledCopy.businessUnit || ""}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Controlled Copy Name - Full width */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Controlled Copy Name")}
          </label>
          <input
            type="text"
            value={controlledCopy.name}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Document */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Document")}
          </label>
          <input
            type="text"
            value={
              formatDocumentLabel(controlledCopy)
              || controlledCopy.documentName
              || ""
            }
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Document Revision */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Document Revision")}
          </label>
          <input
            type="text"
            value={formatDocumentRevisionLabel(controlledCopy)}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Valid Until */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Valid Until")}
          </label>
          <input
            type="text"
            value={formatDateNumeric(controlledCopy.validUntil)}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Expiry Date */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Expiry Date")}
          </label>
          <input
            type="text"
            value={formatDateNumeric(controlledCopy.expiryDate || "")}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
          {controlledCopy.statusCode === "OBSOLETED" && controlledCopy.obsoleteReason === "EXPIRED" && (
            <p className="text-[11px] sm:text-xs text-amber-600 font-medium">
              {tr("This controlled copy has been automatically obsoleted because the expiry date was reached.")}
            </p>
          )}
        </div>

        {/* Revision */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Revision")}
          </label>
          <input
            type="text"
            value={controlledCopy.revisionNumber || ""}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Purpose (a dash for a copy issued before the purpose existed) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Purpose")}
          </label>
          <input
            type="text"
            value={usagePurposeLabel(controlledCopy.usagePurpose)}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Copy Number / Quantity */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {isBatchParent ? "Quantity" : tr("Copy Number")}
          </label>
          <div className="space-y-1.5">
            <input
              type="text"
              value={isBatchParent ? (controlledCopy.totalCopies?.toString() || "0") : (controlledCopy.copyNumber?.toString() || "1")}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
            <p className="mt-1.5 text-xs text-slate-500 font-normal flex items-center gap-1">
              {isBatchParent
                ? tr("The Quantity field represents the total number of controlled copies in this batch")
                : tr("The Copy Number field represents the n'th copy of the related revision")}
            </p>
          </div>
        </div>

        {/* Total Copies Number */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Total Copies Number")}
          </label>
          <div className="space-y-1.5">
            <input
              type="text"
              value={controlledCopy.totalCopies?.toString() || "1"}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
            <p className="mt-1.5 text-xs text-slate-500 font-normal flex items-center gap-1">
              {isBatchParent
                ? tr("The Total Copies Number field matches the total quantity assigned to this batch")
                : tr("The Total Copies Number field represents the total number of all copies of the related revision")}
            </p>
          </div>
        </div>

        {/* Recall Date */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Recall Date")}
          </label>
          <input
            type="text"
            value={formatDateNumeric(controlledCopy.recallDate || "")}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Lost/Damaged report trace. These values are returned by the server
            and remain available after the copy is marked Obsoleted. */}
        {(controlledCopy.destructionType || controlledCopy.destroyedBy || controlledCopy.destroyedDate || controlledCopy.destroyReason) && (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">{tr("Report Type")}</label>
              <input type="text" value={displayText(controlledCopy.destructionType)} readOnly className={CONTROL_STATE_CLASSES.readonlyField} />
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">{tr("Report Reason")}</label>
              <textarea value={displayText(controlledCopy.destroyReason)} readOnly rows={2} className={CONTROL_STATE_CLASSES.readonlyTextarea} />
            </div>
          </>
        )}

        {/* Reissue trace. Only set on the new record (Reissued from) or the original
            Lost/Damaged record it replaced (Replaced by). */}
        {controlledCopy.replacedControlledCopyId && (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">{tr("Reissued From")}</label>
            <button
              type="button"
              onClick={() => onNavigateToLinkedCopy?.(controlledCopy.replacedControlledCopyId!)}
              disabled={!onNavigateToLinkedCopy}
              className="flex h-9 w-full items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-left text-sm font-medium text-emerald-600 hover:underline disabled:cursor-default disabled:text-slate-700 disabled:no-underline"
            >
              {formatControlledCopyNumber(controlledCopy.replacedControlledCopyNumber) || "-"}
            </button>
          </div>
        )}
        {controlledCopy.replacementControlledCopyId && (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">{tr("Replaced By")}</label>
            <button
              type="button"
              onClick={() => onNavigateToLinkedCopy?.(controlledCopy.replacementControlledCopyId!)}
              disabled={!onNavigateToLinkedCopy}
              className="flex h-9 w-full items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-left text-sm font-medium text-emerald-600 hover:underline disabled:cursor-default disabled:text-slate-700 disabled:no-underline"
            >
              {formatControlledCopyNumber(controlledCopy.replacementControlledCopyNumber) || "-"}
            </button>
          </div>
        )}

        {/* Why it was asked for (typed at the request) and why it is out of use */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Reason for Request")}
          </label>
          <textarea
            value={controlledCopy.reason || ""}
            readOnly
            rows={2}
            className={CONTROL_STATE_CLASSES.readonlyTextarea}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Reason for Recall")}
          </label>
          <textarea
            value={withdrawalReason(controlledCopy)}
            readOnly
            rows={2}
            className={CONTROL_STATE_CLASSES.readonlyTextarea}
          />
        </div>

        {/* Comments (typed when signing the distribution or the cancellation) - Full width */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Comments")}
          </label>
          <textarea
            value={controlledCopy.distributionComment || ""}
            readOnly
            rows={3}
            className={CONTROL_STATE_CLASSES.readonlyTextarea}
          />
        </div>
      </div>

    </div>
  );
};
