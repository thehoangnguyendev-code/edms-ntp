import { api } from "@/lib/api-client";

/**
 * Backup monitoring (DEC-BACKUP-2026-12-04-01): the server backs up and restores; EQMS keeps the reports its jobs send, shows the state of the
 * backup, keeps the restore records and their QA decision, and holds the monitoring settings. Every code (kind, status, state, mode, result) is a
 * machine value; the screens translate it for display only.
 */
const BASE = "/backup-monitoring";

export type ReportKind = "DB" | "FILES" | "REPLICATE" | "RESTORE";
export type CheckState = "OK" | "WARNING" | "FAILED" | "UNKNOWN";
export type RestoreMode = "REHEARSAL" | "PRODUCTION";
export type RestoreResult = "PASSED" | "PASSED_WITH_EXCEPTIONS" | "FAILED";
export type RecordStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BackupReport {
  reportNumber: string;
  kind: ReportKind;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationSeconds: number | null;
  location: string | null;
  sizeBytes: number | null;
  fileCount: number | null;
  message: string | null;
  host: string | null;
  receivedAt: string;
  restoreRecordNumber: string | null;
}

export interface BackupReportDetail extends BackupReport {
  checksum: string | null;
  nasFreeBytes: number | null;
  nasTotalBytes: number | null;
  receivedFrom: string;
  details: Record<string, unknown>;
}

export interface ReportFacts {
  reportNumber: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  sizeBytes: number | null;
  fileCount: number | null;
  location: string | null;
  message: string | null;
}

export interface Check {
  code: string;
  state: CheckState;
  subject: string;
  detail: string;
  facts: Record<string, any>;
}

export interface OpenAlert {
  code: string;
  subject: string;
  severity: "HIGH" | "MEDIUM";
  detail: string;
  openedAt: string;
  notifiedAt: string | null;
}

export interface Overview {
  checkedAt: string;
  checks: Check[];
  openAlerts: OpenAlert[];
}

export interface RestoreRecord {
  recordNumber: string;
  reportNumber: string;
  mode: RestoreMode;
  result: RestoreResult;
  status: RecordStatus;
  performedAt: string;
  database: string | null;
  targetTime: string | null;
  reason: string;
  recordedBy: string | null;
  recordedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface RestoreRecordDetail extends RestoreRecord {
  notes: string | null;
  decisionComment: string | null;
  signatureId: string | null;
  version: number;
  finishedAt: string | null;
  evidence: string | null;
  host: string | null;
  files: string | null;
  serverVersion: string | null;
  lastAuditEntry: string | null;
  referenced: number | null;
  missing: number | null;
  acceptedMissing: number | null;
  contentChecked: number | null;
  differs: number | null;
  rowCounts: Record<string, number> | null;
  canDecide: boolean;
  ownRecord: boolean;
}

export interface RestoreCandidate {
  reportNumber: string;
  result: RestoreResult;
  mode: RestoreMode | "";
  startedAt: string | null;
  finishedAt: string | null;
  database: string | null;
  targetTime: string | null;
  files: string | null;
  evidence: string | null;
}

export interface MonitoringSettings {
  rehearsalIntervalMonths: number;
  nightlyDeadline: string;
  walMaxAgeMinutes: number;
  replicationMaxAgeHours: number;
  nasWarningPercent: number;
  nasCriticalPercent: number;
  allowedSources: string[];
  keySet: boolean;
  keyHint: string | null;
  keyCreatedAt: string | null;
  keyCreatedBy: string | null;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
  /** Only in the answer that made a new key: shown once, never again. */
  key?: string;
}

export interface SettingsWrite {
  rehearsalIntervalMonths: number;
  nightlyDeadline: string;
  walMaxAgeMinutes: number;
  replicationMaxAgeHours: number;
  nasWarningPercent: number;
  nasCriticalPercent: number;
  allowedSources: string[];
  version: number;
  reason: string;
}

export interface ReportListParams {
  search?: string;
  kind?: string;
  status?: string;
  startedFrom?: string;
  startedTo?: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface RecordListParams {
  search?: string;
  mode?: string;
  result?: string;
  status?: string;
  performedFrom?: string;
  performedTo?: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page?: number;
  limit?: number;
}

/** The date pickers give dd/MM/yyyy; the server takes yyyy-MM-dd (a whole day in UTC+7). */
export const pickerDateToIso = (value: string): string | undefined => {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : undefined;
};

export const backupMonitoringApi = {
  overview: async (): Promise<Overview> => (await api.get<Overview>(`${BASE}/overview`)).data,
  reports: async (params: ReportListParams): Promise<{ data: BackupReport[]; pagination: Pagination }> =>
    (await api.get<{ data: BackupReport[]; pagination: Pagination }>(`${BASE}/reports`, { params })).data,
  report: async (reportNumber: string): Promise<BackupReportDetail> =>
    (await api.get<BackupReportDetail>(`${BASE}/reports/${encodeURIComponent(reportNumber)}`)).data,
  records: async (params: RecordListParams): Promise<{ data: RestoreRecord[]; pagination: Pagination }> =>
    (await api.get<{ data: RestoreRecord[]; pagination: Pagination }>(`${BASE}/restore-records`, { params })).data,
  record: async (recordNumber: string): Promise<RestoreRecordDetail> =>
    (await api.get<RestoreRecordDetail>(`${BASE}/restore-records/${encodeURIComponent(recordNumber)}`)).data,
  candidates: async (): Promise<RestoreCandidate[]> =>
    (await api.get<{ data: RestoreCandidate[] }>(`${BASE}/restore-records/candidates`)).data.data,
  createRecord: async (body: { reportNumber: string; reason: string; notes?: string }): Promise<RestoreRecordDetail> =>
    (await api.post<RestoreRecordDetail>(`${BASE}/restore-records`, body)).data,
  decide: async (recordNumber: string, body: { decision: "APPROVED" | "REJECTED"; comment?: string; version: number; signatureToken: string }): Promise<RestoreRecordDetail> =>
    (await api.post<RestoreRecordDetail>(`${BASE}/restore-records/${encodeURIComponent(recordNumber)}/decision`, body)).data,
  settings: async (): Promise<MonitoringSettings> => (await api.get<MonitoringSettings>(`${BASE}/settings`)).data,
  saveSettings: async (body: SettingsWrite): Promise<MonitoringSettings> => (await api.put<MonitoringSettings>(`${BASE}/settings`, body)).data,
  newKey: async (body: { version: number; reason: string }): Promise<MonitoringSettings> =>
    (await api.post<MonitoringSettings>(`${BASE}/settings/report-key`, body)).data,
  revokeKey: async (body: { version: number; reason: string }): Promise<MonitoringSettings> =>
    (await api.post<MonitoringSettings>(`${BASE}/settings/report-key/revoke`, body)).data,
};
