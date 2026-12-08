import React from "react";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { formatDateTime } from "@/utils/format";
import { closeReasonLabel, type UncontrolledCopy } from "@/features/documents/api/uncontrolledCopy";
import { tr } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const ReadOnlyField: React.FC<{
  label: string;
  value?: string | number | null;
}> = ({ label, value }) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <label className="text-xs font-medium text-slate-700 sm:text-sm capitalize">
      {label}
    </label>
    <input
      readOnly
      value={value ?? "-"}
      className={CONTROL_STATE_CLASSES.readonlyField}
    />
  </div>
);

export const UncontrolledCopyInformationTab: React.FC<{
  copy: UncontrolledCopy;
}> = ({ copy }) => (
  <div className="space-y-4 md:space-y-5">
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
      <ReadOnlyField
        label={tr("Document Number")}
        value={copy.uncontrolledCopyNumber}
      />
      <ReadOnlyField label={tr("Status")} value={tr(copy.status)} />
      {copy.closeReason && <ReadOnlyField label={tr("Closed Because")} value={tr(closeReasonLabel(copy.closeReason))} />}
      <ReadOnlyField
        label={tr("Document")}
        value={`${copy.documentNumber}${copy.documentTitle ? ` - ${copy.documentTitle}` : ""}`}
      />
      <ReadOnlyField
        label={tr("Document Revision")}
        value={
          [copy.documentTitle, copy.revisionNumber]
            .filter(Boolean)
            .join("_") || copy.revisionNumber
        }
      />
      <ReadOnlyField label={tr("Reason / Purpose")} value={copy.reason} />
      <ReadOnlyField
        label={tr("Watermark applied")}
        value={copy.markingApplied ? tr("Yes") : tr("Not yet generated")}
      />
      <ReadOnlyField
        label={tr("File available")}
        value={copy.fileAvailable ? tr("Yes") : tr("Not yet generated")}
      />
      <ReadOnlyField label={tr("Downloads")} value={copy.downloadCount ?? 0} />
      <ReadOnlyField
        label={tr("Created")}
        value={copy.createdAt ? formatDateTime(copy.createdAt) : "-"}
      />
      <ReadOnlyField
        label={tr("Last Updated")}
        value={copy.updatedAt ? formatDateTime(copy.updatedAt) : "-"}
      />
    </div>
    <WarningBanner variant="warning" className="mt-4">
      {tr("Uncontrolled copies are issued for reference only. They are not tracked, reconciled or recalled after issue and may become out of date at any time.")}
    </WarningBanner>
  </div>
);
