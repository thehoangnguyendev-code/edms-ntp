import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { SuccessCheck } from "@/components/ui/success-check/SuccessCheck";
import { FormModal } from "@/components/ui/modal/FormModal";
import { IconAlertTriangle } from "@tabler/icons-react";
import { tr } from "@/i18n";
import { BATCH_ACTION_COPY, type BatchActionLabel } from "./batchActionCopy";
import { StatGroup } from "@/components/ui/stat-card/StatCard";

export interface DistributeBatchFailedItem {
  controlledCopyId: string;
  controlledCopyNumber: string;
  recipientName: string;
  lastErrorMessage?: string;
}

interface DistributeBatchResultModalProps {
  isOpen: boolean;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  failedItems: DistributeBatchFailedItem[];
  isRetrying: boolean;
  onRetryAllFailed: () => void;
  onClose: () => void;
  /** Which batch action the wording is about. */
  actionLabel?: BatchActionLabel;
  /** e.g. "Ready for Distribution" (default) or "Distributed" — the status failed copies were left in. */
  failedStatusLabel?: string;
}

export const DistributeBatchResultModal: React.FC<DistributeBatchResultModalProps> = ({
  isOpen,
  total,
  succeeded,
  failed,
  skipped,
  failedItems,
  isRetrying,
  onRetryAllFailed,
  onClose,
  actionLabel = "Distribution",
  failedStatusLabel = "Ready for Distribution",
}) => {
  if (!isOpen) {
    return null;
  }

  const hasErrors = failed > 0;
  const hasExceptions = hasErrors || skipped > 0;
  const copy = BATCH_ACTION_COPY[actionLabel];

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={tr(copy.result)}
      size="md"
      className="max-w-lg"
      showFooter
      showCancel={hasErrors}
      cancelText={tr("Close")}
      confirmText={hasErrors ? (isRetrying ? tr("Retrying...") : tr("Retry All Failed")) : tr("OK")}
      confirmVariant="default"
      isLoading={isRetrying}
      onConfirm={hasErrors ? onRetryAllFailed : onClose}
    >
      <div className="py-1">
        <div className="flex items-center gap-2.5 mb-4">
          {hasExceptions ? (
            <IconAlertTriangle className="h-5 w-5 text-red-600" />
          ) : (
            <SuccessCheck className="h-5 w-5" />
          )}
          <h3 className="text-sm font-semibold text-slate-900">
            {tr(hasExceptions ? copy.exceptions : copy.complete)}
          </h3>
        </div>

        <StatGroup
          className="mb-4 [&>li]:basis-20"
          items={[
            { label: tr("Total"), value: total },
            { label: tr("Succeeded"), value: succeeded, tone: "success" },
            { label: tr("Failed"), value: failed, tone: hasErrors ? "danger" : "neutral" },
            { label: tr("Skipped"), value: skipped, tone: skipped > 0 ? "warning" : "neutral" },
          ]}
        />

        {skipped > 0 && (
          <p className="mb-4 text-xs sm:text-sm text-amber-700">
            {tr("Skipped controlled copies had already reached a terminal lifecycle state and were not processed or retried.")}
          </p>
        )}

        {hasErrors && (
          <div className="space-y-2">
            <p className="text-xs sm:text-sm text-slate-600">
              {tr("These controlled copies were left as")} <span className="font-medium">{tr(failedStatusLabel)}</span> {tr("and can be retried:")}
            </p>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {failedItems.map((item) => (
                <div key={item.controlledCopyId} className="px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-medium text-slate-800">{item.controlledCopyNumber}</span>
                    <span className="text-2xs text-slate-500">{item.recipientName || "-"}</span>
                  </div>
                  {item.lastErrorMessage && (
                    <p className="mt-0.5 text-2xs text-red-600 truncate" title={item.lastErrorMessage}>
                      {item.lastErrorMessage}
                    </p>
                  )}
                </div>
              ))}
              {failedItems.length === 0 && (
                <p className="px-3 py-2 text-xs text-slate-400">{tr("Loading failed copies...")}</p>
              )}
            </div>
            {isRetrying && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                {tr("Retrying failed copies...")}
              </p>
            )}
          </div>
        )}
      </div>
    </FormModal>
  );
};
