import React, { useEffect, useState } from "react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { FormField, Textarea } from "@/components/ui/form/responsiveForm";
import { Select } from "@/components/ui/select/Select";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Fact } from "@/components/backup-restore/Fact";
import { useToast } from "@/components/ui/toast/Toast";
import { backupMonitoringApi, type RestoreCandidate, type RestoreRecordDetail } from "@/api/backupMonitoring";
import { formatDateTime } from "@/utils/backupFormat";
import { tr, trFormat } from "@/i18n";
import { errorOf, modeLabel, restoredTo, statusText } from "@/features/backup-monitoring/labels";

/**
 * Records a restore that restore.sh reported. The person picks the report and says why it was done; what was restored, to when and what the check
 * found come from the report and cannot be typed. Another person then decides on the record with an electronic signature.
 */
export const RecordRestoreModal: React.FC<{ isOpen: boolean; onClose: () => void; onRecorded: (record: RestoreRecordDetail) => void }> = ({
  isOpen,
  onClose,
  onRecorded,
}) => {
  const { showToast } = useToast();
  const [candidates, setCandidates] = useState<RestoreCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reportNumber, setReportNumber] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [reasonError, setReasonError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setReportNumber("");
    setReason("");
    setNotes("");
    setReasonError("");
    setLoadError("");
    setLoading(true);
    backupMonitoringApi
      .candidates()
      .then(setCandidates)
      .catch((e) => setLoadError(errorOf(e, "Unable to load the restore reports.")))
      .finally(() => setLoading(false));
  }, [isOpen]);

  const chosen = candidates.find((c) => c.reportNumber === reportNumber);

  const save = async () => {
    if (!reason.trim()) {
      setReasonError(tr("Give the reason for the restore."));
      return;
    }
    setSaving(true);
    try {
      const record = await backupMonitoringApi.createRecord({ reportNumber, reason: reason.trim(), notes: notes.trim() || undefined });
      showToast({ type: "success", title: tr("Restore recorded"), message: trFormat("Restore record {number} was saved and is waiting for a decision.", { number: record.recordNumber }) });
      onRecorded(record);
    } catch (e) {
      showToast({ type: "error", title: tr("Not recorded"), message: errorOf(e, "The request was refused.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={() => void save()}
      title={tr("Record Restore")}
      description={tr("Choose the report that restore.sh sent. Its figures are kept as they came.")}
      confirmText={tr("Record")}
      isLoading={saving}
      confirmDisabled={!chosen || saving}
      size="xl"
      dirty={!!reportNumber || !!reason || !!notes}
    >
      <div className="flex flex-col gap-4">
        {loadError && <WarningBanner variant="error" description={loadError} />}
        {!loading && !loadError && candidates.length === 0 && (
          <WarningBanner variant="info" description={tr("Every restore report is already recorded. A new one appears here after restore.sh has run and its report has reached EQMS.")} />
        )}
        <FormField label={tr("Restore Report")} required>
          <Select
            value={reportNumber}
            onChange={setReportNumber}
            isLoading={loading}
            placeholder={tr("Select a report")}
            options={candidates.map((c) => ({
              raw: true,
              label: `${c.reportNumber} · ${modeLabel(c.mode)} · ${formatDateTime(c.startedAt)} · ${statusText(c.result)}`,
              value: c.reportNumber,
            }))}
          />
        </FormField>
        {chosen && (
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <Fact label="Restore Type">{modeLabel(chosen.mode)}</Fact>
            <Fact label="Result">{statusText(chosen.result)}</Fact>
            <Fact label="Database Backup">{chosen.database ?? "—"}</Fact>
            <Fact label="Restored To">{restoredTo(chosen.targetTime)}</Fact>
            <Fact label="Files Snapshot">{chosen.files === "keep" ? tr("MinIO kept as it was") : chosen.files ?? "—"}</Fact>
            <Fact label="Started">{formatDateTime(chosen.startedAt)}</Fact>
            <Fact label="Evidence"><span className="font-mono text-xs">{chosen.evidence ?? "—"}</span></Fact>
          </div>
        )}
        <FormField label={tr("Reason")} required error={reasonError}>
          <Textarea
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError("");
            }}
            placeholder={tr("Why the restore was done, for example the planned rehearsal of the period or the incident that needed it")}
          />
        </FormField>
        <FormField label={tr("Notes")}>
          <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("What you checked or saw, if anything")} />
        </FormField>
      </div>
    </FormModal>
  );
};
