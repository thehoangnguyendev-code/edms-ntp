import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import type { DataTableColumn } from "@/components/ui/table";
import { TABLE_STYLES } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import { ROUTES } from "@/config/routes";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { ServerListPanel } from "@/components/backup-restore/ServerListPanel";
import { backupMonitoringApi, pickerDateToIso, type BackupReport } from "@/api/backupMonitoring";
import { formatBytes, formatDateTime, formatDuration } from "@/utils/backupFormat";
import { tr } from "@/i18n";
import { MonitoringPage } from "@/features/backup-monitoring/components/MonitoringPage";
import { KIND_CODES, REPORT_STATUS_CODES, errorOf, kindLabel, statusText } from "@/features/backup-monitoring/labels";

type SortKey = "startedAt" | "reportNumber" | "kind" | "status" | "sizeBytes" | "receivedAt";
const ALL = "ALL";
// getters, so the names follow a language switch
const KIND_OPTIONS = [{ label: "All", value: ALL }, ...KIND_CODES.map((code) => ({ get label() { return kindLabel(code); }, value: code }))];
const STATUS_OPTIONS = [{ label: "All", value: ALL }, ...REPORT_STATUS_CODES.map((code) => ({ get label() { return statusText(code); }, value: code }))];

/**
 * Backup History (DEC-BACKUP-2026-12-04-01): every report the server's backup jobs sent (database, files, copy to NAS2, restore), newest first. A report
 * is kept as it came and never changes. Search, filters, sorting and paging run on the server.
 */
export const BackupHistoryView: React.FC = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useViewState("BackupHistoryView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [kind, setKind] = useViewState("BackupHistoryView.kind", ALL);
  const [status, setStatus] = useViewState("BackupHistoryView.status", ALL);
  const [startedFrom, setStartedFrom] = useViewState("BackupHistoryView.startedFrom", "");
  const [startedTo, setStartedTo] = useViewState("BackupHistoryView.startedTo", "");
  const [page, setPage] = useViewState("BackupHistoryView.page", 1);
  const [pageSize, setPageSize] = useViewState("BackupHistoryView.pageSize", 10);
  const [sort, setSort] = useViewState<{ key: SortKey; direction: "asc" | "desc" }>("BackupHistoryView.sort", { key: "startedAt", direction: "desc" });
  const [rows, setRows] = useState<BackupReport[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    backupMonitoringApi
      .reports({
        search: debouncedSearch.trim() || undefined,
        kind: kind === ALL ? undefined : kind,
        status: status === ALL ? undefined : status,
        startedFrom: pickerDateToIso(startedFrom),
        startedTo: pickerDateToIso(startedTo),
        sortBy: sort.key,
        sortDirection: sort.direction,
        page,
        limit: pageSize,
      })
      .then((result) => {
        if (!active) return;
        setRows(result.data);
        setTotal(result.pagination.total);
        setTotalPages(result.pagination.totalPages || 1);
        if (result.pagination.page !== page) setPage(result.pagination.page);
      })
      .catch((e) => {
        if (!active) return;
        setRows([]);
        setTotal(0);
        setError(errorOf(e, "Unable to load the backup history."));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setHasLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [debouncedSearch, kind, status, startedFrom, startedTo, sort, page, pageSize]);

  useViewFilterChange(() => setPage(1), [debouncedSearch, kind, status, startedFrom, startedTo, pageSize]);

  const clearFilters = () => {
    setSearch("");
    setKind(ALL);
    setStatus(ALL);
    setStartedFrom("");
    setStartedTo("");
    setPage(1);
  };

  const sortFor = (key: SortKey) => ({
    direction: sort.key === key ? sort.direction : undefined,
    onSort: () => {
      setSort((prev) => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));
      setPage(1);
    },
  });

  const open = (reportNumber: string) => navigate(ROUTES.BACKUP_RESTORE.REPORT_DETAIL(reportNumber));

  const columns: DataTableColumn<BackupReport>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cellClassName: TABLE_STYLES.cell30, cell: (_r, i) => (page - 1) * pageSize + i + 1 },
    {
      id: "number",
      header: tr("Report Number"),
      label: tr("Report Number"),
      sort: sortFor("reportNumber"),
      cell: (r) => (
        <button type="button" className="text-left font-medium text-emerald-600 hover:underline" onClick={() => open(r.reportNumber)}>
          {r.reportNumber}
        </button>
      ),
    },
    { id: "kind", header: tr("Job"), label: tr("Job"), sort: sortFor("kind"), cell: (r) => kindLabel(r.kind) },
    { id: "status", header: "Status", label: "Status", sort: sortFor("status"), cell: (r) => <Badge color={statusColor(r.status)}>{statusText(r.status)}</Badge> },
    { id: "started", header: "Started", label: "Started", sort: sortFor("startedAt"), cell: (r) => formatDateTime(r.startedAt) },
    { id: "duration", header: "Duration", label: "Duration", cell: (r) => formatDuration(r.durationSeconds) },
    { id: "size", header: "Size", label: "Size", sort: sortFor("sizeBytes"), cell: (r) => (r.kind === "DB" || r.kind === "FILES" ? formatBytes(r.sizeBytes) : "—") },
    { id: "location", header: tr("Stored in"), label: tr("Stored in"), cell: (r) => <span className="font-mono text-xs">{r.location ?? "—"}</span> },
    { id: "message", header: tr("Message"), label: tr("Message"), cell: (r) => <span className="line-clamp-2 break-words">{r.message || "—"}</span> },
    { id: "host", header: tr("Server"), label: tr("Server"), cell: (r) => r.host ?? "—" },
    { id: "received", header: tr("Received"), label: tr("Received"), sort: sortFor("receivedAt"), cell: (r) => formatDateTime(r.receivedAt) },
  ];

  return (
    <MonitoringPage title={tr("Backup History")}>
      <ServerListPanel
        tableKey="backup-restore.reports"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.reportNumber}
        loading={loading}
        hasLoaded={hasLoaded}
        error={error}
        emptyTitle={tr("No Reports Found")}
        emptyDescription={tr("No backup report matches. Try changing your search or filters.")}
        search={search}
        onSearch={setSearch}
        searchLabel="Search backup reports"
        searchPlaceholder={tr("Report Number, place, message or server…")}
        filters={[
          { id: "kind", label: tr("Job"), value: kind, options: KIND_OPTIONS, defaultValue: ALL, placeholder: "All", onChange: setKind },
          { id: "status", label: "Status", value: status, options: STATUS_OPTIONS, defaultValue: ALL, placeholder: "All", onChange: setStatus },
        ]}
        dates={[{ id: "started", label: "Started", from: startedFrom, to: startedTo, onFromChange: setStartedFrom, onToChange: setStartedTo }]}
        onClear={clearFilters}
        page={page}
        totalPages={totalPages}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        onRowClick={(r) => open(r.reportNumber)}
      />
    </MonitoringPage>
  );
};
