import { tr } from "@/i18n";
import { getApiErrorMessage } from "@/utils/apiError";

/**
 * Display names of the machine codes of backup monitoring (DEC-BACKUP-2026-12-04-01). The server sends codes; a screen shows these names, in the
 * language of the person, and never sends a name back.
 */
const KIND: Record<string, string> = { DB: "Database", FILES: "Files", REPLICATE: "Copy to NAS2", RESTORE: "Restore" };
const STATUS: Record<string, string> = {
  SUCCESS: "Succeeded", WARNING: "Warning", FAILED: "Failed", PASSED: "Passed", PASSED_WITH_EXCEPTIONS: "Passed with Exceptions",
  PENDING_APPROVAL: "Pending Approval", APPROVED: "Approved", REJECTED: "Rejected", OK: "OK", UNKNOWN: "Unknown",
};
const MODE: Record<string, string> = { REHEARSAL: "Rehearsal", PRODUCTION: "Production Restore" };
const CHECK: Record<string, string> = {
  NIGHTLY_DB: "Nightly Database Backup", NIGHTLY_FILES: "Nightly Files Backup", WAL_ARCHIVE: "WAL Archive", NAS2_COPY: "Copy to NAS2",
  NAS1_SPACE: "NAS1 Space", NAS2_SPACE: "NAS2 Space", REHEARSAL: "Restore Rehearsal", REPORT_KEY: "Report Key",
  RECORD_AWAITING_DECISION: "Restore Record Awaiting Decision",
};

/** The tables whose row counts a restore check reports (verify-restore.sh), by the name of the screen that shows them. */
const ROW_TABLE: Record<string, string> = {
  documents: "Documents", document_revisions: "Document Revisions", controlled_copies: "Controlled Copies", audit_logs: "Audit Trail",
  electronic_signatures: "Electronic Signatures", app_users: "Users",
};

const pick = (table: Record<string, string>, code?: string | null) => (code ? tr(table[code] ?? code) : "—");

export const kindLabel = (code?: string | null) => pick(KIND, code);
export const statusText = (code?: string | null) => pick(STATUS, code);
export const modeLabel = (code?: string | null) => pick(MODE, code);
export const rowTableLabel = (code: string) => pick(ROW_TABLE, code);
export const checkLabel = (code?: string | null) => pick(CHECK, code);

/** A local time the backup scripts write ("2026-12-04 21:13:43", already UTC+7) in the dd/MM/yyyy HH:mm:ss of every screen. */
export const localStamp = (value?: string | null): string => {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(value.trim()) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : value || "—";
};

/** The point a restore went to: the time asked for, the latest WAL on the NAS, or the end of the chosen backup. */
export const restoredTo = (targetTime?: string | null): string =>
  !targetTime ? tr("End of the backup") : targetTime === "end" ? tr("Latest on the NAS") : localStamp(targetTime);

export const KIND_CODES = ["DB", "FILES", "REPLICATE", "RESTORE"] as const;
export const REPORT_STATUS_CODES = ["SUCCESS", "WARNING", "FAILED", "PASSED", "PASSED_WITH_EXCEPTIONS"] as const;
export const MODE_CODES = ["REHEARSAL", "PRODUCTION"] as const;
export const RESULT_CODES = ["PASSED", "PASSED_WITH_EXCEPTIONS", "FAILED"] as const;
export const RECORD_STATUS_CODES = ["PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;

/** Server error codes of this module, as a sentence for the person. */
const ERRORS: Record<string, string> = {
  RESTORE_RECORD_SELF_DECISION: "You recorded this restore, so another person must decide on it.",
  RESTORE_RECORD_ALREADY_DECIDED: "This restore record has already been decided.",
  RESTORE_RECORD_CHANGED: "This restore record was changed by someone else. Reload it and try again.",
  RESTORE_RECORD_ALREADY_RECORDED: "This restore report is already recorded.",
  RESTORE_RECORD_COMMENT_REQUIRED: "Give the reason for the rejection.",
  RESTORE_RECORD_REASON_REQUIRED: "Give the reason for the restore.",
  BACKUP_SETTINGS_CHANGED: "The settings were changed by someone else. Reload them and try again.",
  BACKUP_SETTINGS_REASON_REQUIRED: "Give the reason for the change.",
  BACKUP_SETTINGS_SOURCE_INVALID: "Each allowed sender must be an IP address or a range such as 172.19.0.0/16.",
  BACKUP_SETTINGS_NAS_LEVEL_ORDER: "The warning level must be lower than the critical level.",
  BACKUP_SETTINGS_DEADLINE_INVALID: "The deadline must be between 01:00 and 12:00.",
  BACKUP_REPORT_KEY_NOT_SET: "There is no report key to withdraw.",
};

export const errorText = (code?: string | null, fallback = "The request was refused.") => tr(code && ERRORS[code] ? ERRORS[code] : fallback);

/** The message of a refused request: this module's code as a sentence, otherwise what the server said. */
export const errorOf = (error: unknown, fallback: string): string => {
  const data = (error as { response?: { data?: { code?: string; message?: string; error?: { code?: string; message?: string } } } })?.response?.data;
  // the shared Forbidden answer carries this module's code as its message, so every place a code can be is tried
  const code = [data?.error?.code, data?.code, data?.error?.message, data?.message].find((c) => c && ERRORS[c]);
  if (code) return tr(ERRORS[code]);
  return getApiErrorMessage(error, fallback);
};
