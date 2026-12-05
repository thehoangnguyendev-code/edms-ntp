import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconRefresh } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { Button } from "@/components/ui/button/Button";
import { Card } from "@/components/ui/card/responsiveCard";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Fact } from "@/components/backup-restore/Fact";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import { backupMonitoringApi, type Check, type Overview, type ReportFacts } from "@/api/backupMonitoring";
import { formatBytes, formatDate, formatDateTime } from "@/utils/backupFormat";
import { tr, trFormat } from "@/i18n";
import { MonitoringPage } from "@/features/backup-monitoring/components/MonitoringPage";
import { checkLabel, errorOf, modeLabel, statusText } from "@/features/backup-monitoring/labels";

/** The order of the cards: the nightly backups first, then the WAL and NAS2, the space, the rehearsal and the report key. */
const ORDER = ["NIGHTLY_DB", "NIGHTLY_FILES", "WAL_ARCHIVE", "NAS2_COPY", "NAS1_SPACE", "NAS2_SPACE", "REHEARSAL", "REPORT_KEY", "RECORD_AWAITING_DECISION"];

/**
 * Backup Overview (DEC-BACKUP-2026-12-04-01): the state of the server-side backup as the server checks it, one card per check. The same checks raise
 * the backup alerts, so what is shown here and what people are told never disagree. Nothing on this screen starts a backup or a restore.
 */
export const BackupOverviewView: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("backup.admin.manage");
  const [overview, setOverview] = useState<Overview>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    backupMonitoringApi
      .overview()
      .then(setOverview)
      .catch((e) => setError(errorOf(e, "Unable to load the backup overview.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const checks = [...(overview?.checks ?? [])].sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
  const report = (number?: string | null) =>
    number ? (
      <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(ROUTES.BACKUP_RESTORE.REPORT_DETAIL(number))}>
        {number}
      </button>
    ) : (
      "—"
    );
  const record = (number?: string | null) =>
    number ? (
      <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(ROUTES.BACKUP_RESTORE.RESTORE_RECORD_DETAIL(number))}>
        {number}
      </button>
    ) : (
      "—"
    );

  return (
    <MonitoringPage
      title={tr("Backup Overview")}
      actions={
        <Button size="sm" variant="outline" className="gap-1.5" onClick={load} disabled={loading}>
          <IconRefresh className="h-4 w-4" />
          {tr("Refresh")}
        </Button>
      }
    >
      {error && <WarningBanner variant="error" description={error} />}
      {loading && !overview ? (
        <SectionLoading />
      ) : overview ? (
        <>
          <p className="text-xs text-slate-500 sm:text-sm">
            {trFormat("Checked by the server at {time}. The backups themselves are taken by the server's own jobs; this screen only shows what they reported.", {
              time: formatDateTime(overview.checkedAt),
            })}
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {checks.map((c) => (
              <Card key={`${c.code}|${c.subject}`} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{checkLabel(c.code)}</h3>
                  <Badge color={statusColor(c.state)}>{statusText(c.state)}</Badge>
                </div>
                <p className="text-xs text-slate-600 sm:text-sm">{summary(c)}</p>
                <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">{facts(c, report, record)}</div>
                {c.code === "REPORT_KEY" && canManage && (
                  <div>
                    <Button size="sm" variant="outline" onClick={() => navigate(ROUTES.SETTINGS.BACKUP_ADMINISTRATION.MONITORING)}>
                      {tr("Open Backup Monitoring Settings")}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
          <Card className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Open Alerts")}</h3>
            {overview.openAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 sm:text-sm">{tr("No alert is open.")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-slate-100">
                {overview.openAlerts.map((a) => (
                  <li key={`${a.code}|${a.subject}`} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:gap-3">
                    <Badge color={a.severity === "HIGH" ? "red" : "amber"}>{a.severity === "HIGH" ? tr("High") : tr("Medium")}</Badge>
                    <span className="min-w-0 flex-1 text-xs font-medium text-slate-900 sm:text-sm">
                      {checkLabel(a.code)}
                      {a.subject ? ` · ${a.subject}` : ""}
                    </span>
                    <span className="text-xs text-slate-500">
                      {trFormat("Opened {opened}", { opened: formatDateTime(a.openedAt) })}
                      {" · "}
                      {a.notifiedAt ? trFormat("told {told}", { told: formatDateTime(a.notifiedAt) }) : tr("not told yet")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </MonitoringPage>
  );
};

const minutesText = (minutes: number) => (minutes < 120 ? trFormat("{n} minutes", { n: minutes }) : trFormat("{n} hours", { n: Math.floor(minutes / 60) }));

/** One sentence that says what the state means, built from the codes and figures so it follows the language of the person. */
const summary = (c: Check): string => {
  const f = c.facts;
  switch (c.code) {
    case "NIGHTLY_DB":
    case "NIGHTLY_FILES":
      if (!f.report) return trFormat("No backup was reported for the night of {night}.", { night: formatDate(f.nightOf) });
      if (c.state === "FAILED") return trFormat("The backup of the night of {night} failed.", { night: formatDate(f.nightOf) });
      if (c.state === "WARNING") return trFormat("The backup of the night of {night} finished with a warning.", { night: formatDate(f.nightOf) });
      return trFormat("The backup of the night of {night} succeeded.", { night: formatDate(f.nightOf) });
    case "WAL_ARCHIVE":
      if (f.archiveMode !== "on" && f.archiveMode !== "always") return tr("WAL archiving is switched off in PostgreSQL.");
      if (f.failing) return tr("PostgreSQL cannot write the WAL to the NAS.");
      if (f.minutesSinceLast === null || f.minutesSinceLast === undefined) return tr("No WAL segment has been archived since PostgreSQL started.");
      return trFormat("The last WAL segment reached the NAS {age} ago.", { age: minutesText(f.minutesSinceLast) });
    case "NAS2_COPY":
      if (!f.report) return tr("No copy to NAS2 has been reported.");
      if (f.report.status === "FAILED") return tr("The last copy to NAS2 failed.");
      if (c.state === "FAILED") return trFormat("NAS2 has not been brought up to date for more than {n} hours.", { n: f.maxAgeHours });
      return tr("NAS2 holds the same backups as NAS1.");
    case "NAS1_SPACE":
    case "NAS2_SPACE":
      if (f.usedPercent === null || f.usedPercent === undefined) return tr("No report has said how full this NAS is yet.");
      return trFormat("{used}% of the NAS is used.", { used: f.usedPercent });
    case "REHEARSAL":
      if (!f.last) return tr("No approved restore rehearsal is recorded yet.");
      if (c.state === "FAILED") return trFormat("The restore rehearsal was due on {due}.", { due: formatDate(f.dueOn) });
      return trFormat("The next restore rehearsal is due on {due}.", { due: formatDate(f.dueOn) });
    case "REPORT_KEY":
      if (!f.keySet) return tr("There is no report key: the backup server cannot send its reports.");
      if (!f.allowedSources) return tr("No sender address is allowed: the backup server cannot send its reports.");
      return tr("The backup server can send its reports.");
    case "RECORD_AWAITING_DECISION":
      return trFormat("Restore record {number} is waiting for a decision.", { number: c.subject });
    default:
      return "";
  }
};

const reportFacts = (r: ReportFacts | null | undefined, link: (n?: string | null) => React.ReactNode) =>
  r ? (
    <>
      {link(r.reportNumber)}
      <span className="font-normal text-slate-500"> · {formatDateTime(r.finishedAt)}</span>
    </>
  ) : (
    "—"
  );

const facts = (c: Check, report: (n?: string | null) => React.ReactNode, record: (n?: string | null) => React.ReactNode): React.ReactNode => {
  const f = c.facts;
  switch (c.code) {
    case "NIGHTLY_DB":
    case "NIGHTLY_FILES":
      return (
        <>
          <Fact label="Night of">{formatDate(f.nightOf)}</Fact>
          <Fact label="Report">{reportFacts(f.report, report)}</Fact>
          <Fact label="Size">{formatBytes(f.report?.sizeBytes)}</Fact>
          <Fact label="Stored in">{f.report?.location ?? "—"}</Fact>
          <Fact label="Last Successful">{reportFacts(f.lastGood, report)}</Fact>
        </>
      );
    case "WAL_ARCHIVE":
      return (
        <>
          <Fact label="Last Archived">{formatDateTime(f.lastArchivedAt)}</Fact>
          <Fact label="Last Segment">{f.lastArchivedWal ?? "—"}</Fact>
          <Fact label="Failed Attempts">{f.failedCount ?? 0}</Fact>
          <Fact label="Last Failure">{f.lastFailedAt ? `${formatDateTime(f.lastFailedAt)} · ${f.lastFailedWal}` : "—"}</Fact>
          <Fact label="Alert After">{minutesText(f.maxAgeMinutes)}</Fact>
        </>
      );
    case "NAS2_COPY":
      return (
        <>
          <Fact label="Last Copy">{reportFacts(f.report, report)}</Fact>
          <Fact label="Last Successful">{reportFacts(f.lastGood, report)}</Fact>
          <Fact label="Alert After">{trFormat("{n} hours", { n: f.maxAgeHours })}</Fact>
        </>
      );
    case "NAS1_SPACE":
    case "NAS2_SPACE":
      return (
        <>
          {typeof f.usedPercent === "number" && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${f.usedPercent}%`}>
              <div
                className={`h-full rounded-full ${f.usedPercent >= f.criticalPercent ? "bg-red-500" : f.usedPercent >= f.warningPercent ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${Math.min(100, f.usedPercent)}%` }}
              />
            </div>
          )}
          <Fact label="Free">{formatBytes(f.freeBytes)}</Fact>
          <Fact label="Total">{formatBytes(f.totalBytes)}</Fact>
          <Fact label="Measured">{formatDateTime(f.measuredAt)}</Fact>
          <Fact label="Alert Levels">{`${f.warningPercent}% / ${f.criticalPercent}%`}</Fact>
        </>
      );
    case "REHEARSAL":
      return (
        <>
          <Fact label="Last Rehearsal">{f.last ? <>{record(f.last.recordNumber)}<span className="font-normal text-slate-500"> · {formatDate(f.last.performedAt)}</span></> : "—"}</Fact>
          <Fact label="Result">{f.last ? statusText(f.last.result) : "—"}</Fact>
          <Fact label="Interval">{trFormat("{n} months", { n: f.intervalMonths })}</Fact>
          <Fact label="Next Due">{f.dueOn ? formatDate(f.dueOn) : tr("Now")}</Fact>
        </>
      );
    case "REPORT_KEY":
      return (
        <>
          <Fact label="Report Key">{f.keySet ? tr("Set") : tr("Not set")}</Fact>
          <Fact label="Allowed Senders">{f.allowedSources}</Fact>
        </>
      );
    case "RECORD_AWAITING_DECISION":
      return (
        <>
          <Fact label="Restore Record">{record(f.recordNumber)}</Fact>
          <Fact label="Restore Type">{modeLabel(f.mode)}</Fact>
          <Fact label="Result">{statusText(f.result)}</Fact>
          <Fact label="Recorded">{formatDateTime(f.recordedAt)}</Fact>
        </>
      );
    default:
      return null;
  }
};
