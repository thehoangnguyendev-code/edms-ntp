import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { IconCheck, IconX } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { Button } from "@/components/ui/button/Button";
import { Card } from "@/components/ui/card/responsiveCard";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { useToast } from "@/components/ui/toast/Toast";
import { Fact } from "@/components/backup-restore/Fact";
import { ROUTES } from "@/config/routes";
import { backupMonitoringApi, type RestoreRecordDetail } from "@/api/backupMonitoring";
import { formatDateTime } from "@/utils/backupFormat";
import { tr } from "@/i18n";
import { MonitoringPage } from "@/features/backup-monitoring/components/MonitoringPage";
import { errorOf, localStamp, modeLabel, restoredTo, rowTableLabel, statusText } from "@/features/backup-monitoring/labels";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

type Decision = "APPROVED" | "REJECTED";
const MEANING: Record<Decision, { code: string; name: string }> = {
  APPROVED: { code: "BACKUP_RESTORE_RECORD_APPROVE", name: "Restore Record Approval" },
  REJECTED: { code: "BACKUP_RESTORE_RECORD_REJECT", name: "Restore Record Rejection" },
};

/**
 * One restore record: what restore.sh did and found (from its report, never typed), why it was done, and the decision. A person who holds
 * backup.rehearsal.approve and did not record it approves or rejects it with an electronic signature; a decided record never changes.
 */
export const RestoreRecordDetailView: React.FC = () => {
  const { recordNumber = "" } = useParams();
  return <RestoreRecordContent key={recordNumber} recordNumber={recordNumber} />;
};

function RestoreRecordContent({ recordNumber }: { recordNumber: string }) {
  const denyAccess = useDenyAccess();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [record, setRecord] = useState<RestoreRecordDetail>();
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<Decision | null>(null);

  const [attempt, load] = React.useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    let current = true;
    setRecord(undefined);
    setError("");
    backupMonitoringApi
      .record(recordNumber)
      .then((result) => { if (current) setRecord(result); })
      .catch((e) => { if (current && !denyAccess(e)) setError(errorOf(e, "Unable to load the restore record.")); });
    return () => { current = false; };
  }, [recordNumber, attempt]);

  // The reason typed in the signature dialog is the comment of the decision: kept on the signature and on the record, typed once.
  const signed = async (data: { signatureToken: string; reason?: string }) => {
    if (!record || !decision) return;
    try {
      const updated = await backupMonitoringApi.decide(record.recordNumber, {
        decision,
        comment: data.reason?.trim() || undefined,
        version: record.version,
        signatureToken: data.signatureToken,
      });
      setRecord(updated);
      showToast({ type: "success", title: decision === "APPROVED" ? tr("Record approved") : tr("Record rejected"), message: decision === "APPROVED" ? tr("The restore record was approved and your signature was recorded.") : tr("The restore record was rejected and your signature was recorded.") });
    } catch (e) {
      showToast({ type: "error", title: tr("Not recorded"), message: errorOf(e, "The request was refused.") });
      load();
    } finally {
      setDecision(null);
    }
  };

  const parent = { label: tr("Restore Records"), path: ROUTES.BACKUP_RESTORE.RESTORE_RECORDS };
  const count = (value: number | null) => (value === null || value === undefined ? "—" : value.toLocaleString());

  return (
    <MonitoringPage
      title={tr("Restore Record Details")}
      parent={parent}
      actions={
        record?.canDecide ? (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDecision("REJECTED")}>
              <IconX className="h-4 w-4" />
              {tr("Reject")}
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setDecision("APPROVED")}>
              <IconCheck className="h-4 w-4" />
              {tr("Approve")}
            </Button>
          </div>
        ) : undefined
      }
    >
      {error && <WarningBanner variant="error" description={error}><Button variant="outline" onClick={() => load()}>{tr("Retry")}</Button></WarningBanner>}
      {!record && !error && <SectionLoading />}
      {record && (
        <>
          {record.status === "PENDING_APPROVAL" && record.ownRecord && (
            <WarningBanner variant="info" description={tr("You recorded this restore, so another person must decide on it.")} />
          )}
          {record.result === "FAILED" && (
            <WarningBanner variant="warning" description={tr("The check after the restore failed. Read verify.log in the evidence folder before deciding.")} />
          )}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{record.recordNumber}</h3>
                <Badge color={statusColor(record.status)}>{statusText(record.status)}</Badge>
              </div>
              <Fact label="Restore Type">{modeLabel(record.mode)}</Fact>
              <Fact label="Result"><Badge color={statusColor(record.result)}>{statusText(record.result)}</Badge></Fact>
              <Fact label="Performed">{formatDateTime(record.performedAt)}</Fact>
              <Fact label="Finished">{formatDateTime(record.finishedAt)}</Fact>
              <Fact label="Database Backup"><span className="font-mono text-xs">{record.database ?? "—"}</span></Fact>
              <Fact label="Restored To">
                {restoredTo(record.targetTime)}
              </Fact>
              <Fact label="Files Snapshot">{record.files === "keep" ? tr("MinIO kept as it was") : record.files ?? "—"}</Fact>
              <Fact label="Server">{record.host ?? "—"}</Fact>
              <Fact label="Evidence"><span className="font-mono text-xs">{record.evidence ?? "—"}</span></Fact>
              <Fact label="Report">
                <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(ROUTES.BACKUP_RESTORE.REPORT_DETAIL(record.reportNumber))}>
                  {record.reportNumber}
                </button>
              </Fact>
            </Card>
            <Card className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Check After the Restore")}</h3>
              <Fact label="PostgreSQL Version">{record.serverVersion ?? "—"}</Fact>
              <Fact label="Last Audit Trail Entry">{localStamp(record.lastAuditEntry)}</Fact>
              <Fact label="Files Referenced">{count(record.referenced)}</Fact>
              <Fact label="Files Missing">{count(record.missing)}</Fact>
              <Fact label="Missing but Accepted">{count(record.acceptedMissing)}</Fact>
              <Fact label="Contents Checked">{count(record.contentChecked)}</Fact>
              <Fact label="Contents Different">{count(record.differs)}</Fact>
              {record.rowCounts && (
                <Fact label="Rows">
                  {Object.entries(record.rowCounts).map(([table, n]) => (
                    <div key={table} className="font-normal">
                      {rowTableLabel(table)}: {Number(n).toLocaleString()}
                    </div>
                  ))}
                </Fact>
              )}
            </Card>
            <Card className="flex flex-col gap-3 xl:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Record and Decision")}</h3>
              <Fact label="Reason">{record.reason}</Fact>
              <Fact label="Notes">{record.notes || "—"}</Fact>
              <Fact label="Recorded by">{record.recordedBy ? `${record.recordedBy} · ${formatDateTime(record.recordedAt)}` : "—"}</Fact>
              <Fact label="Decided by">{record.decidedBy ? `${record.decidedBy} · ${formatDateTime(record.decidedAt)}` : "—"}</Fact>
              <Fact label="Decision Comment">{record.decisionComment || "—"}</Fact>
              <Fact label="Signature ID"><span className="font-mono text-xs">{record.signatureId || "—"}</span></Fact>
            </Card>
          </div>
        </>
      )}

      {decision && (
        <ESignatureModal
          isOpen
          onClose={() => setDecision(null)}
          onConfirm={signed}
          meaningCode={MEANING[decision].code}
          meaningDisplayName={MEANING[decision].name}
        />
      )}
    </MonitoringPage>
  );
};
