import React, { useEffect, useMemo, useState } from "react";
import { TemplateNoTrainingNotice } from "./TemplateNoTrainingNotice";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import { FormField, Input } from "@/components/ui/form/ResponsiveForm";
import { trainingLinksApi, type TrainingLink } from "@/services/api/trainingLinks";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { tr, trFormat } from "@/i18n";

export interface TrainingInformationValue {
  trainingPlannedDate?: string | null;
  trainingPeriodEndDate?: string | null;
  trainingCompletionDate?: string | null;
  trainingPeriodDays?: number | null;
}

interface TrainingInformationTabProps {
  isReadOnly?: boolean;
  data?: TrainingInformationValue;
  onChange?: (value: TrainingInformationValue) => void;
  canEditPlannedDate?: boolean;
  canEditCompletionDate?: boolean;
  /** A controlled-document template never requires training: show a notice instead of the fields. */
  isTemplate?: boolean;
  /** Errors to display on fields — set by parent after attempted submit */
  submitValidationToken?: number;
  /** Set when the training is run in Training Management: the number and the state are shown, the dates come from there. */
  trainingNumber?: string | null;
  trainingStatusLabel?: string | null;
  /** When the number is not passed in, the tab reads it (and the state of the training) from Training Management for this revision. */
  revisionId?: string | null;
}

/** yyyy-mm-dd from Training Management to the dd/mm/yyyy the tab shows. */
const isoToDisplay = (value?: string | null) => {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
};

const parseDate = (value: string) => {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!match) return null;

  const [, day, month, year, hours, minutes] = match;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    hours ? Number(hours) : 0,
    minutes ? Number(minutes) : 0,
    0,
    0,
  );

  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDate = (date: Date) => {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
};

const addDays = (value: string, days: number) => {
  if (!value || !Number.isFinite(days) || days < 1) {
    return "";
  }

  const parsed = parseDate(value);
  if (!parsed) {
    return "";
  }

  parsed.setDate(parsed.getDate() + days);
  return formatDate(parsed);
};

const validatePlannedDate = (value: string, shouldValidate: boolean) => {
  if (!shouldValidate) {
    return undefined;
  }

  if (!value.trim()) {
    return "Training Planned Date is required.";
  }

  // Date() rolls 31/02 over to 03/03, so the day and month typed must be the ones that come back.
  const typed = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  const parsed = typed ? parseDate(value) : null;
  const real = !!typed && !!parsed && parsed.getDate() === Number(typed[1]) && parsed.getMonth() + 1 === Number(typed[2]);
  return real ? undefined : "Enter a real date as dd/mm/yyyy.";
};

export const TrainingInformationTab: React.FC<TrainingInformationTabProps> = ({
  isReadOnly = false,
  data,
  onChange,
  canEditPlannedDate = false,
  canEditCompletionDate = false,
  isTemplate = false,
  submitValidationToken = 0,
  trainingNumber = null,
  trainingStatusLabel = null,
  revisionId = null,
}) => {
  const [fetchedLink, setFetchedLink] = useState<TrainingLink | null>(null);
  useEffect(() => {
    if (!revisionId) return;
    let active = true;
    trainingLinksApi
      .forRevision(revisionId)
      .then((link) => active && setFetchedLink(link))
      .catch(() => active && setFetchedLink(null));
    return () => {
      active = false;
    };
  }, [revisionId]);
  const shownNumber = trainingNumber ?? (fetchedLink?.status === "CANCELLED" ? null : fetchedLink?.trainingNumber ?? null);
  const shownStatus = trainingStatusLabel ?? fetchedLink?.statusLabel ?? "";
  // A revision run through Training Management shows what the training activity says (the revision keeps its own dates only once the training is completed).
  const fromActivity = fetchedLink?.mode === "INTEGRATED";
  const trainingPeriodDays = useMemo(
    () => (fromActivity && fetchedLink?.trainingPeriodDays != null ? fetchedLink.trainingPeriodDays : data?.trainingPeriodDays ?? null),
    [fromActivity, fetchedLink?.trainingPeriodDays, data?.trainingPeriodDays],
  );
  const [trainingPlannedDate, setTrainingPlannedDate] = useState<string>(data?.trainingPlannedDate ?? "");
  const [trainingPeriodEndDate, setTrainingPeriodEndDate] = useState<string>(data?.trainingPeriodEndDate ?? "");
  const [trainingCompletionDate, setTrainingCompletionDate] = useState<string>(data?.trainingCompletionDate ?? "");
  const [touchedPlannedDate, setTouchedPlannedDate] = useState(false);
  const [localErrors, setLocalErrors] = useState<{ trainingPlannedDate?: string }>({});

  useEffect(() => {
    setTrainingPlannedDate(data?.trainingPlannedDate ?? "");
    setTrainingPeriodEndDate(data?.trainingPeriodEndDate ?? "");
    setTrainingCompletionDate(data?.trainingCompletionDate ?? "");
    setTouchedPlannedDate(false);
    setLocalErrors({});
  }, [data?.trainingCompletionDate, data?.trainingPeriodEndDate, data?.trainingPlannedDate]);

  useEffect(() => {
    if (isReadOnly || !onChange) {
      return;
    }

    onChange({
      trainingPlannedDate,
      trainingPeriodEndDate,
      trainingCompletionDate,
      trainingPeriodDays,
    });
  }, [onChange, isReadOnly, trainingCompletionDate, trainingPeriodDays, trainingPeriodEndDate, trainingPlannedDate]);

  useEffect(() => {
    if (isReadOnly || !canEditPlannedDate) {
      return;
    }

    if (!trainingPlannedDate || !Number.isFinite(trainingPeriodDays ?? NaN) || (trainingPeriodDays ?? 0) < 1) {
      return;
    }

    const nextEndDate = addDays(trainingPlannedDate, Number(trainingPeriodDays));
    if (nextEndDate && nextEndDate !== trainingPeriodEndDate) {
      setTrainingPeriodEndDate(nextEndDate);
    }
  }, [canEditPlannedDate, isReadOnly, trainingPeriodDays, trainingPeriodEndDate, trainingPlannedDate]);

  useEffect(() => {
    const shouldValidate = !isReadOnly && canEditPlannedDate;
    const shouldDisplay = touchedPlannedDate || submitValidationToken > 0;
    const nextError = shouldDisplay ? validatePlannedDate(trainingPlannedDate, shouldValidate) : undefined;

    setLocalErrors((prev) =>
      prev.trainingPlannedDate === nextError ? prev : { trainingPlannedDate: nextError },
    );
  }, [canEditPlannedDate, isReadOnly, submitValidationToken, touchedPlannedDate, trainingPlannedDate]);

  const handlePlannedDateChange = (value: string) => {
    setTouchedPlannedDate(true);
    setTrainingPlannedDate(value);

    if (canEditPlannedDate && !isReadOnly) {
      if (!value) {
        setTrainingPeriodEndDate("");
        return;
      }

      const nextEndDate = addDays(value, Number(trainingPeriodDays ?? 0));
      if (nextEndDate) {
        setTrainingPeriodEndDate(nextEndDate);
      }
    }
  };

  const handleCompletionDateChange = (value: string) => {
    setTrainingCompletionDate(value);
  };

  const plannedEditable = !isReadOnly && canEditPlannedDate && !fromActivity;
  const completionEditable = !isReadOnly && canEditCompletionDate && !fromActivity;

  if (isTemplate) {
    return <TemplateNoTrainingNotice />;
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {shownNumber && (
          <>
            <FormField label={tr("Training Number")}>
              <Input type="text" value={shownNumber ?? ""} disabled readOnly />
            </FormField>
            <FormField label={tr("Training Status")}>
              <Input type="text" value={tr(shownStatus)} disabled readOnly />
            </FormField>
          </>
        )}
        {fetchedLink?.mode === "COVERED" ? (
          <FormField label={tr("Covered by the training of")}>
            <Input type="text" value={fetchedLink.coveredBy ?? ""} disabled readOnly />
          </FormField>
        ) : (
          <FormField label={tr("Training Period (Days)")}>
            <Input type="text" value={trainingPeriodDays != null ? String(trainingPeriodDays) : ""} placeholder={tr("Set by Document Control on the Distribution List tab.")} disabled readOnly />
          </FormField>
        )}
        {plannedEditable ? (
          <DateTimePicker
            label={tr("Training Planned Date")}
            value={trainingPlannedDate}
            onChange={handlePlannedDateChange}
            placeholder={tr("Select planned date")}
            error={localErrors.trainingPlannedDate}
          />
        ) : (
          <FormField label={tr("Training Planned Date")}>
            <Input type="text" value={(fromActivity && isoToDisplay(fetchedLink?.approvedOn)) || trainingPlannedDate || ""} placeholder={tr("Filled in when the document is approved.")} disabled readOnly />
          </FormField>
        )}

        <FormField label={tr("Training Period End Date")}>
          <Input type="text" value={(fromActivity && isoToDisplay(fetchedLink?.dueDate)) || trainingPeriodEndDate || ""} placeholder={tr("Filled in when the document is approved: the planned date plus the Training Period (Days).")} disabled readOnly />
        </FormField>

        {completionEditable ? (
          <DateTimePicker
            label={tr("Training Completion Date")}
            value={trainingCompletionDate}
            onChange={handleCompletionDateChange}
            placeholder={tr("Select completion date")}
          />
        ) : (
          <FormField label={tr("Training Completion Date")}>
            <Input type="text" value={(fromActivity && isoToDisplay(fetchedLink?.completedOn)) || trainingCompletionDate || ""} placeholder={tr("Filled in when the training is completed.")} disabled readOnly />
          </FormField>
        )}
      </div>

      {fetchedLink?.mode === "COVERING" && (
        <WarningBanner
          variant="info"
          description={trFormat("This revision needs no training of its own. It will be read in the training {number} of {document} (now {status}); when QA confirms that training the revision is covered by it.", { number: shownNumber ?? "", document: fetchedLink.coveredBy ?? "", status: shownStatus || "-" })}
        />
      )}
      {fetchedLink?.mode === "COVERED" && (
        <WarningBanner
          variant="info"
          description={trFormat("This revision needs no training of its own: it was read in the training {number} of {document}, completed on the day shown, and was published with that document. For this reason its own Pending Training step is not part of its flow (SOP.0003: the need for training is decided for each document by the training impact assessment).", { number: shownNumber ?? "", document: fetchedLink.coveredBy ?? "" })}
        />
      )}

      <p className="!mt-1.5 text-xs text-slate-500">
        {tr("The training period starts on the day the document is approved and lasts the Training Period (Days). The completion date is the day the training is completed.")}
      </p>

      {(plannedEditable || completionEditable) && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] sm:text-xs text-slate-600 leading-relaxed space-y-1.5">
          <p>
              <span className="font-medium text-slate-700">{tr("Training Planned Date:")}</span> {tr("editable only while the revision is in Pending Training and your assigned permissions allow training-plan management.")}
          </p>
          <p>
              <span className="font-medium text-slate-700">{tr("Training Period End Date:")}</span> {tr("auto-calculated from Training Planned Date + Training Period (Days) and always read-only.")}
          </p>
          <p>
            <span className="font-medium text-slate-700">{tr("Training Completion Date:")}</span> {tr("editable only while Pending Training and your assigned permissions allow training completion; if left blank, the server may use the current date on complete.")}
          </p>
        </div>
      )}
    </div>
  );
};
