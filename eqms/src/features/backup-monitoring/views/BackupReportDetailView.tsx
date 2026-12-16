import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { Card } from "@/components/ui/card/responsiveCard";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Fact } from "@/components/backup-restore/Fact";
import { ROUTES } from "@/config/routes";
import { backupMonitoringApi, type BackupReportDetail } from "@/api/backupMonitoring";
import { formatBytes, formatDateTime, formatDuration } from "@/utils/backupFormat";
import { tr } from "@/i18n";
import { MonitoringPage } from "@/features/backup-monitoring/components/MonitoringPage";
import { errorOf, kindLabel, localStamp, modeLabel, restoredTo, statusText } from "@/features/backup-monitoring/labels";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

/** Names of the figures a job puts in its report (the keys are the job's own, fixed names). */
const DETAIL_LABELS: Record<string, string> = {
  serverVersion: "PostgreSQL Version",
  databaseBytes: "Database Size",
  startWal: "First WAL Segment",
  tablesWithData: "Tables with Data",
  baseBytes: "Physical Backup Size",
  dumpBytes: "Export Size",
  changedFiles: "Files Changed Tonight",
  referencesChecked: "Files Referenced",
  referencesMissing: "Referenced Files Missing",
  linkedTo: "Unchanged Files Shared With",
  copiedFiles: "Files Copied",
  checked: "Items Checked",
  damaged: "Damaged Copies",
  walCopied: "WAL Segments Copied",
  latestWal: "Latest WAL Segment",
  nas2FreeBytes: "NAS2 Free",
  nas2TotalBytes: "NAS2 Total",
  damagedItems: "Damaged Items",
  mode: "Restore Type",
  database: "Database Backup",
  targetTime: "Restored To",
  files: "Files Snapshot",
  referenced: "Files Referenced",
  missing: "Files Missing",
  acceptedMissing: "Missing but Accepted",
  contentChecked: "Contents Checked",
  differs: "Contents Different",
  lastAuditEntry: "Last Audit Trail Entry",
  evidence: "Evidence",
};
const BYTES = new Set(["databaseBytes", "baseBytes", "dumpBytes", "nas2FreeBytes", "nas2TotalBytes"]);

const valueText = (key: string, value: unknown): string => {
  if (key === "targetTime") return restoredTo(typeof value === "string" ? value : null);
  if (value === null || value === undefined || value === "") return "—";
  if (BYTES.has(key) && typeof value === "number") return formatBytes(value);
  if (key === "mode" && typeof value === "string") return modeLabel(value.toUpperCase());
  if (key === "lastAuditEntry" && typeof value === "string") return localStamp(value);
  if (Array.isArray(value)) return value.length === 0 ? "—" : value.join(", ");
  if (typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([k, v]) => `${k}: ${v}`).join(", ");
  return String(value);
};

/** One report a backup job sent, as it came: what the job did, where it put it and the figures it gave. */
export const BackupReportDetailView: React.FC = () => {
  const { reportNumber = "" } = useParams();
  return <BackupReport key={reportNumber} reportNumber={reportNumber} />;
};

const BackupReport = ({ reportNumber }: { reportNumber: string }) => {
  const denyAccess = useDenyAccess();
  const navigate = useNavigate();
  const [report, setReport] = useState<BackupReportDetail>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    backupMonitoringApi
      .report(reportNumber)
      .then((r) => active && setReport(r))
      .catch((e) => { if (active && !denyAccess(e)) setError(errorOf(e, "Unable to load the backup report.")); });
    return () => {
      active = false;
    };
  }, [reportNumber]);

  const parent = { label: tr("Backup History"), path: ROUTES.BACKUP_RESTORE.HISTORY };
  return (
    <MonitoringPage title={tr("Backup Report Details")} parent={parent}>
      {error && <WarningBanner variant="error" description={error} />}
      {!report && !error && <SectionLoading />}
      {report && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{report.reportNumber}</h3>
              <Badge color={statusColor(report.status)}>{statusText(report.status)}</Badge>
            </div>
            <Fact label="Job">{kindLabel(report.kind)}</Fact>
            <Fact label="Started">{formatDateTime(report.startedAt)}</Fact>
            <Fact label="Finished">{formatDateTime(report.finishedAt)}</Fact>
            <Fact label="Duration">{formatDuration(report.durationSeconds)}</Fact>
            <Fact label="Message">{report.message || "—"}</Fact>
            <Fact label="Stored in"><span className="font-mono text-xs">{report.location ?? "—"}</span></Fact>
            <Fact label="Size">{report.kind === "DB" || report.kind === "FILES" ? formatBytes(report.sizeBytes) : "—"}</Fact>
            <Fact label="Files">{report.fileCount ?? "—"}</Fact>
            <Fact label="Checksum"><span className="break-all font-mono text-xs">{report.checksum || "—"}</span></Fact>
            {report.kind === "RESTORE" && (
              <Fact label="Restore Record">
                {report.restoreRecordNumber ? (
                  <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(ROUTES.BACKUP_RESTORE.RESTORE_RECORD_DETAIL(report.restoreRecordNumber!))}>
                    {report.restoreRecordNumber}
                  </button>
                ) : (
                  tr("Not recorded yet")
                )}
              </Fact>
            )}
          </Card>
          <Card className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Reported Figures")}</h3>
            {Object.keys(report.details).length === 0 ? (
              <p className="text-xs text-slate-500 sm:text-sm">—</p>
            ) : (
              Object.entries(report.details).map(([key, value]) => (
                <Fact key={key} label={DETAIL_LABELS[key] ?? key}>
                  {valueText(key, value)}
                </Fact>
              ))
            )}
            <div className="mt-2 flex flex-col gap-3 border-t border-slate-100 pt-3">
              <Fact label="Server">{report.host ?? "—"}</Fact>
              <Fact label="Sent From">{report.receivedFrom}</Fact>
              <Fact label="Received">{formatDateTime(report.receivedAt)}</Fact>
              <Fact label="NAS Free">{report.nasTotalBytes ? `${formatBytes(report.nasFreeBytes)} / ${formatBytes(report.nasTotalBytes)}` : "—"}</Fact>
            </div>
          </Card>
        </div>
      )}
    </MonitoringPage>
  );
};
