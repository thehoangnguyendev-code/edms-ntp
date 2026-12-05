import { useViewState, useViewFilterChange } from "@/hooks/useViewState";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { Button } from "@/components/ui/button/Button";
import type { DataTableColumn } from "@/components/ui/table";
import { TABLE_STYLES } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { ServerListPanel } from "@/components/backup-restore/ServerListPanel";
import { backupMonitoringApi, pickerDateToIso, type RestoreRecord } from "@/api/backupMonitoring";
import { formatDateTime } from "@/utils/backupFormat";
import { tr } from "@/i18n";
import { MonitoringPage } from "@/features/backup-monitoring/components/MonitoringPage";
import { RecordRestoreModal } from "@/features/backup-monitoring/components/RecordRestoreModal";
import { MODE_CODES, RECORD_STATUS_CODES, RESULT_CODES, errorOf, modeLabel, restoredTo, statusText } from "@/features/backup-monitoring/labels";

type SortKey = "performedAt" | "recordNumber" | "mode" | "result" | "status" | "recordedAt" | "decidedAt";
const ALL = "ALL";
const MODE_OPTIONS = [{ label: "All", value: ALL }, ...MODE_CODES.map((code) => ({ get label() { return modeLabel(code); }, value: code }))];
const RESULT_OPTIONS = [{ label: "All", value: ALL }, ...RESULT_CODES.map((code) => ({ get label() { return statusText(code); }, value: code }))];
const STATUS_OPTIONS = [{ label: "All", value: ALL }, ...RECORD_STATUS_CODES.map((code) => ({ get label() { return statusText(code); }, value: code }))];

/**
 * Restore Records (DEC-BACKUP-2026-12-04-01): every restore rehearsal and production restore that restore.sh reported and a person recorded, with
 * the decision of QA. The rehearsal interval the Admin sets is counted from the last approved rehearsal that worked.
 */
export const RestoreRecordsView: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const canRecord = hasPermission("backup.rehearsal.record");
  const [search, setSearch] = useViewState("RestoreRecordsView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [mode, setMode] = useViewState("RestoreRecordsView.mode", ALL);
  const [result, setResult] = useViewState("RestoreRecordsView.result", ALL);
  const [status, setStatus] = useViewState("RestoreRecordsView.status", ALL);
  const [performedFrom, setPerformedFrom] = useViewState("RestoreRecordsView.performedFrom", "");
  const [performedTo, setPerformedTo] = useViewState("RestoreRecordsView.performedTo", "");
  const [page, setPage] = useViewState("RestoreRecordsView.page", 1);
  const [pageSize, setPageSize] = useViewState("RestoreRecordsView.pageSize", 10);
  const [sort, setSort] = useViewState<{ key: SortKey; direction: "asc" | "desc" }>("RestoreRecordsView.sort", { key: "performedAt", direction: "desc" });
  const [rows, setRows] = useState<RestoreRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    backupMonitoringApi
      .records({
        search: debouncedSearch.trim() || undefined,
        mode: mode === ALL ? undefined : mode,
        result: result === ALL ? undefined : result,
        status: status === ALL ? undefined : status,
        performedFrom: pickerDateToIso(performedFrom),
        performedTo: pickerDateToIso(performedTo),
        sortBy: sort.key,
        sortDirection: sort.direction,
        page,
        limit: pageSize,
      })
      .then((r) => {
        if (!active) return;
        setRows(r.data);
        setTotal(r.pagination.total);
        setTotalPages(r.pagination.totalPages || 1);
        if (r.pagination.page !== page) setPage(r.pagination.page);
      })
      .catch((e) => {
        if (!active) return;
        setRows([]);
        setTotal(0);
        setError(errorOf(e, "Unable to load the restore records."));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setHasLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [debouncedSearch, mode, result, status, performedFrom, performedTo, sort, page, pageSize, reloadKey]);

  useViewFilterChange(() => setPage(1), [debouncedSearch, mode, result, status, performedFrom, performedTo, pageSize]);

  const clearFilters = () => {
    setSearch("");
    setMode(ALL);
    setResult(ALL);
    setStatus(ALL);
    setPerformedFrom("");
    setPerformedTo("");
    setPage(1);
  };

  const sortFor = (key: SortKey) => ({
    direction: sort.key === key ? sort.direction : undefined,
    onSort: () => {
      setSort((prev) => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));
      setPage(1);
    },
  });

  const open = (recordNumber: string) => navigate(ROUTES.BACKUP_RESTORE.RESTORE_RECORD_DETAIL(recordNumber));

  const columns: DataTableColumn<RestoreRecord>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell35, cellClassName: TABLE_STYLES.cell30, cell: (_r, i) => (page - 1) * pageSize + i + 1 },
    {
      id: "number",
      header: tr("Record Number"),
      label: tr("Record Number"),
      sort: sortFor("recordNumber"),
      cell: (r) => (
        <button type="button" className="text-left font-medium text-emerald-600 hover:underline" onClick={() => open(r.recordNumber)}>
          {r.recordNumber}
        </button>
      ),
    },
    { id: "mode", header: tr("Restore Type"), label: tr("Restore Type"), sort: sortFor("mode"), cell: (r) => modeLabel(r.mode) },
    { id: "result", header: tr("Result"), label: tr("Result"), sort: sortFor("result"), cell: (r) => <Badge color={statusColor(r.result)}>{statusText(r.result)}</Badge> },
    { id: "status", header: "Status", label: "Status", sort: sortFor("status"), cell: (r) => <Badge color={statusColor(r.status)}>{statusText(r.status)}</Badge> },
    { id: "performed", header: tr("Performed"), label: tr("Performed"), sort: sortFor("performedAt"), cell: (r) => formatDateTime(r.performedAt) },
    { id: "database", header: tr("Database Backup"), label: tr("Database Backup"), cell: (r) => <span className="font-mono text-xs">{r.database ?? "—"}</span> },
    { id: "target", header: tr("Restored To"), label: tr("Restored To"), cell: (r) => restoredTo(r.targetTime) },
    { id: "reason", header: "Reason", label: "Reason", cell: (r) => <span className="line-clamp-2 break-words">{r.reason}</span> },
    { id: "recordedBy", header: tr("Recorded by"), label: tr("Recorded by"), cell: (r) => r.recordedBy ?? "—" },
    { id: "decidedBy", header: tr("Decided by"), label: tr("Decided by"), sort: sortFor("decidedAt"), cell: (r) => (r.decidedBy ? `${r.decidedBy} · ${formatDateTime(r.decidedAt)}` : "—") },
  ];

  return (
    <MonitoringPage
      title={tr("Restore Records")}
      actions={
        canRecord ? (
          <Button size="sm" className="gap-2 whitespace-nowrap" onClick={() => setRecording(true)}>
            <Plus className="h-4 w-4" />
            {tr("Record Restore")}
          </Button>
        ) : undefined
      }
    >
      <ServerListPanel
        tableKey="backup-restore.restore-records"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.recordNumber}
        loading={loading}
        hasLoaded={hasLoaded}
        error={error}
        emptyTitle={tr("No Restore Records Found")}
        emptyDescription={tr("No restore record matches. Try changing your search or filters.")}
        search={search}
        onSearch={setSearch}
        searchLabel="Search restore records"
        searchPlaceholder={tr("Record Number, report, reason or person…")}
        filters={[
          { id: "mode", label: tr("Restore Type"), value: mode, options: MODE_OPTIONS, defaultValue: ALL, placeholder: "All", onChange: setMode },
          { id: "result", label: tr("Result"), value: result, options: RESULT_OPTIONS, defaultValue: ALL, placeholder: "All", onChange: setResult },
          { id: "status", label: "Status", value: status, options: STATUS_OPTIONS, defaultValue: ALL, placeholder: "All", onChange: setStatus },
        ]}
        dates={[{ id: "performed", label: tr("Performed"), from: performedFrom, to: performedTo, onFromChange: setPerformedFrom, onToChange: setPerformedTo }]}
        onClear={clearFilters}
        page={page}
        totalPages={totalPages}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        onRowClick={(r) => open(r.recordNumber)}
      />
      <RecordRestoreModal
        isOpen={recording}
        onClose={() => setRecording(false)}
        onRecorded={(record) => {
          setRecording(false);
          reload();
          open(record.recordNumber);
        }}
      />
    </MonitoringPage>
  );
};
