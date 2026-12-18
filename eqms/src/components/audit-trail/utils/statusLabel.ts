import { tr } from "@/i18n";

const STATUS_LABEL_MAP: Record<string, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  EFFECTIVE: "Effective",
  OBSOLETED: "Obsoleted",
  CLOSED: "Closed",
  CLOSED_CANCELLED: "Closed - Cancelled",
  "CLOSED-CANCELLED": "Closed - Cancelled",
  PENDING_REVIEW: "Pending Review",
  PENDING_APPROVAL: "Pending Approval",
  PENDING_TRAINING: "Pending Training",
  READY_FOR_PUBLISHING: "Ready for Publishing",
  READY_FOR_DISTRIBUTION: "Ready for Distribution",
  DISTRIBUTED: "Distributed",
};

/**
 * The words of a status on the screen of its own kind of record, by the entity type of the audit record and the stored code. A status that is not here keeps the common words above
 * (the same code reads the same on every other screen). Display only: the code stays what the filters and the lifecycle use.
 */
const ENTITY_STATUS_LABEL: Record<string, Record<string, string>> = {
  TRAINING_ACTIVITY: {
    RESERVED: "Pending Document Approval", PLANNED: "Planned", PENDING_APPROVAL: "Pending Approval", NOTIFIED: "Notified", IN_PROGRESS: "In Progress",
    PENDING_QA_CONFIRMATION: "Pending QA Confirmation", COMPLETED: "Completed", CANCELLED: "Closed - Cancelled",
    // the state of a person in the training (PARTICIPANT_STATE_LABEL), of a work suspension and of a transcribed paper record
    ATTENDED: "Attended", INVITED: "Invited", ABSENT: "Absent", ONLINE: "Online", READ_CONFIRMED: "Read and confirmed",
    OPEN: "Work suspended", CLEARED: "Cleared", ENTERED: "Waiting to be checked", VERIFIED: "Verified",
  },
  ONLINE_RECORD: { EDITING: "Being updated", SUPERSEDED: "Superseded", DISCARDED: "Discarded" },
  TRAINING_JOB_ASSIGNMENT: { PENDING_RECEIVER: "Pending Employee Acceptance", CANCELLED: "Cancelled" },
  TRAINING_SPECIMEN_SIGNATURE: { PENDING_CONFIRMATION: "Not confirmed (earlier workflow)", APPROVED: "Current", OBSOLETED: "Superseded" },
  TRAINING_PERSONNEL_REVIEW: { OPEN: "Open", CLOSED: "Closed", CANCELLED: "Cancelled", HANDLED: "Handled", DISMISSED: "Dismissed" },
  REPORT_RUN: { QUEUED: "Queued", PROCESSING: "Processing", COMPLETED: "Completed", FAILED: "Failed" },
  // a report template: the states of its screen (Draft, Pending Approval, Effective, Inactive, Obsoleted, Closed - Cancelled); older records wrote APPROVED_REV1, EFFECTIVE_REV2, DRAFT_REV3
  // and DISCARDED, which are the same states with the number of the revision (the number is a change of the record)
  REPORT_DEFINITION: { ACTIVE: "Effective", EFFECTIVE: "Effective", APPROVED: "Effective", INACTIVE: "Inactive", CANCELLED: "Closed - Cancelled", DISCARDED: "Closed - Cancelled", OBSOLETE: "Obsoleted" },
  TRAINING_REQUIREMENT: { APPROVED: "Effective" },
  REPORT_SCHEDULE: { ACTIVE: "Active", PAUSED: "Paused" },
  BACKUP_RESTORE: { PENDING_APPROVAL: "Pending Approval", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled", LOCKED_RESTORING: "Locked (restoring)" },
};

/** Older report template records wrote the number of the revision into the status (APPROVED_REV1, DRAFT_REV3, APPROVED_V2): the status is what comes before it. */
const REVISION_STATUS = /^([A-Z_]+?)_(?:REV|V)\d+$/;

const ACRONYMS = new Set(["mfa", "qa", "sso", "otp"]);

const SMALL_WORDS = new Set(["and", "or", "of", "the", "to", "for", "by", "from", "in", "on", "at"]);

export const formatWorkflowStatusLabel = (value?: string | null, entityType?: string | null): string => {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "-";
  }

  const normalizedKey = raw.replace(/[\s-]+/g, "_").toUpperCase();
  const entityWords = ENTITY_STATUS_LABEL[String(entityType ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_")];
  if (entityWords?.[normalizedKey]) {
    return entityWords[normalizedKey];
  }
  const revisioned = String(entityType ?? "").trim().toUpperCase() === "REPORT_DEFINITION" ? normalizedKey.match(REVISION_STATUS) : null;
  if (revisioned) {
    return formatWorkflowStatusLabel(revisioned[1], entityType);
  }
  const exact = STATUS_LABEL_MAP[normalizedKey] || STATUS_LABEL_MAP[raw.toUpperCase()];
  if (exact) {
    return exact;
  }

  // a value that is a name or a number (APD.0117 1.0.5, 2026-10-30) and not a status code is shown as stored
  if (/[./]/.test(raw)) {
    return raw;
  }

  // a value already written in words (small letters, no underscore: "Not verified", "MFA enrolled", a name) is shown as it was written, with a capital to start;
  // only a code (IN_PROGRESS, in_progress, PLANNED) is turned into words
  if (/\p{Ll}/u.test(raw) && !raw.includes("_")) {
    const spaced = raw.replace(/\s+/g, " ");
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }

  const cleaned = raw.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "-";
  }

  return cleaned
    .split(" ")
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) {
        return lower;
      }
      if (ACRONYMS.has(lower)) {
        return lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
};

/** The kind of record an audit record is about, as the list and the detail both carry it. */
export const auditEntityType = (record: { entityType?: string | null; metadata?: Record<string, any> | null }): string | undefined =>
  record.entityType || (typeof record.metadata?.entityType === "string" ? record.metadata.entityType : undefined) || undefined;

/**
 * Whether a stored from/to value is a status at all. Some records kept other things there: a training number, a form number (APD.0024/7b40…/P14), a date, a code pattern, a
 * checksum, a list of settings. Those are not shown as a status change.
 */
export const isStatusValue = (value?: string | null): boolean => {
  const text = String(value ?? "").trim();
  if (!text) return true;
  if (text.length > 40) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return false; // an identifier
  if (/^CHANGED$/i.test(text)) return false; // a word that says something changed, not a status
  if (/[=/{}]/.test(text)) return false; // a setting, a path, a code pattern, a training number
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return false; // a date
  if (/^[0-9a-f]{16,}$/i.test(text)) return false; // a checksum
  if (/\d+\.\d+/.test(text)) return false; // a number of a version or a form (APD.0117 1.0.5)
  // a status never carries a digit, except a report template's revision number (APPROVED_REV1); a form or session code (TAS-0002 v1, S1) is not a status
  if (/\d/.test(text) && !REVISION_STATUS.test(text.replace(/[\s-]+/g, "_").toUpperCase())) return false;
  return true;
};
