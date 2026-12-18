import { tr } from "@/i18n";
import { auditActionVerb, formatAuditModuleLabel } from "@/components/audit-trail/utils/actionBadge";
import { auditEntityType, formatWorkflowStatusLabel, isStatusValue } from "@/components/audit-trail/utils/statusLabel";
import type { AuditTrailRecord } from "@/types/auditTrail.types";

/**
 * How the columns of the Audit Trail table read a record (Module, Status Change, E-Signature, Progress Duration). One place, so the All Records screen and the
 * Audit Trail tab of every record show the same words in the same columns.
 */

export const hasESignature = (record: AuditTrailRecord) =>
  record.electronicSignatureApplied === true ||
  record.metadata?.electronicSignatureApplied === true ||
  Boolean(
    record.signatureId ||
    record.metadata?.signatureId ||
    record.metadata?.signature_id,
  );

/** The record types of the Reports module, as people read them (the stored value is a machine code). */
const REPORT_MODULE_LABEL: Record<string, string> = {
  REPORT_DEFINITION: "Report Template",
  REPORT_NAME_FORMAT: "Report Name Format",
  REPORT_PROPERTIES: "Report Properties",
  REPORT_APPEARANCE: "Report Appearance",
  REPORT_TEMPLATE_NUMBER_RULE: "Report Properties",
  REPORT_RUN: "Report Run",
  REPORT_ARTIFACT: "Report File",
  REPORT_SCHEDULE: "Report Schedule",
  REPORT_TEMPLATE: "Report Template",
};

export const mapModuleLabel = (module: string) => {
  switch (module) {
    case "Document":
      return "Document Control";
    case "Revision":
      return "Document Revision";
    case "Controlled Copy":
      return "Controlled Copy";
    default:
      return REPORT_MODULE_LABEL[module] ?? formatAuditModuleLabel(module);
  }
};

// A real transition: both sides present and actually different. Anything else -- a View,
// a Login, a metadata-only edit, "Obsoleted -> Obsoleted" -- is not a status change and
// must render "-" so an inspector isn't misled. (Backend also stopped emitting these, but
// older rows persist synthetic ones.)
const isRealTransition = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return isStatusValue(f) && isStatusValue(t) && f !== "" && t !== "" && f.toLowerCase() !== t.toLowerCase();
};

// A blank "from" with a real "to" is a creation (e.g. Controlled Copy REQUEST) -- the record
// simply didn't exist before, which is itself meaningful ("None -> Ready for Distribution"),
// not the same as no status concept applying at all (Login/View, where "to" is blank too).
const isCreation = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return isStatusValue(f) && isStatusValue(t) && f === "" && t !== "";
};

// Symmetric to isCreation: a real "from" with a blank "to" is a deletion (e.g. Access Profile
// DELETE) -- also meaningful ("Active -> None"), not something to collapse to "-".
const isDeletion = (from?: string | null, to?: string | null) => {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  return isStatusValue(f) && isStatusValue(t) && f !== "" && t === "";
};

/** Looking at, printing, downloading or signing in leaves the status as it was: the status a record carries then is its current one, not a change. */
const LEAVES_STATUS = new Set(["View", "Download", "Export", "Login"]);

export const buildStatusChange = (record: AuditTrailRecord) => {
  const startsFromNothing = (from?: string | null, to?: string | null) => isCreation(from, to) && !LEAVES_STATUS.has(auditActionVerb(record));
  const statusChange = record.changes?.find(
    (c) =>
      c.field?.toLowerCase() === "status" || c.field?.toLowerCase() === "state",
  );
  if (statusChange) {
    if (isRealTransition(statusChange.oldValue, statusChange.newValue)) {
      return `${tr(formatWorkflowStatusLabel(statusChange.oldValue, auditEntityType(record)))} → ${tr(formatWorkflowStatusLabel(statusChange.newValue, auditEntityType(record)))}`;
    }
    if (startsFromNothing(statusChange.oldValue, statusChange.newValue)) {
      return `${tr("None")} → ${tr(formatWorkflowStatusLabel(statusChange.newValue, auditEntityType(record)))}`;
    }
    if (isDeletion(statusChange.oldValue, statusChange.newValue)) {
      return `${tr(formatWorkflowStatusLabel(statusChange.oldValue, auditEntityType(record)))} → ${tr("None")}`;
    }
  }
  const oldStatus =
    record.metadata?.oldStatus ||
    record.metadata?.old_status ||
    record.metadata?.fromStatus;
  const newStatus =
    record.metadata?.newStatus ||
    record.metadata?.new_status ||
    record.metadata?.toStatus;
  if (isRealTransition(oldStatus as string, newStatus as string)) {
    return `${tr(formatWorkflowStatusLabel(oldStatus, auditEntityType(record)))} → ${tr(formatWorkflowStatusLabel(newStatus, auditEntityType(record)))}`;
  }
  if (startsFromNothing(oldStatus as string, newStatus as string)) {
    return `${tr("None")} → ${tr(formatWorkflowStatusLabel(newStatus as string, auditEntityType(record)))}`;
  }
  if (isDeletion(oldStatus as string, newStatus as string)) {
    return `${tr(formatWorkflowStatusLabel(oldStatus as string, auditEntityType(record)))} → ${tr("None")}`;
  }
  return "-";
};

export const formatProgressDuration = (seconds?: number | null) => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "-";
  }
  if (seconds < 60) {
    return `${seconds.toFixed(seconds < 10 ? 2 : 1)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}m ${remainingSeconds.toString().padStart(2, "0")}s`;
};
