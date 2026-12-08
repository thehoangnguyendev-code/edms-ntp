import type { BadgeColor } from "@/components/ui/badge/Badge";
import { knownStatusColor } from "@/components/ui/badge/statusColors";

/**
 * Status utilities — centralised colour mappings for all status strings
 * used across the QMS application.
 *
 * Two helper functions are provided:
 *
 * 1. `getStatusColorClass(status)` → Tailwind CSS classes for **inline badge**
 *    rendering (e.g. `<span className={getStatusColorClass(item.status)}>`)
 *
 * 2. `getDocumentTypeColorClass(type)` → Tailwind CSS classes for document
 *    type badges (SOP / Policy / Form / …)
 *
 * Adding a new status:
 *   - Extend the union type in the feature's `types.ts`
 *   - Add a matching `case` in the relevant switch below
 *   - Keep colours consistent with the app's shared palette
 */

/** The colour of a status from the shared table of the badges (the code the API sends, else the label); undefined when neither is known. */
export function getStatusBadgeColor(status?: string, statusCode?: string): BadgeColor | undefined {
  return knownStatusColor(statusCode) ?? knownStatusColor(status);
}

// ─── Common Status Color Classes ─────────────────────────────────────────────

// ─── Document Type Color Classes ─────────────────────────────────────────────

// ─── Priority Color Classes ───────────────────────────────────────────────────

// ─── Status Icon Identifier ──────────────────────────────────────────────────

// ─── Map Status String → StatusType (for StatusBadge component) ──────────────

/**
 * Converts a human-readable status string (e.g. "Pending Review")
 * to the `StatusType` key used by `<StatusBadge>`.
 *
 * ```tsx
 * import { mapStatusToStatusType } from "@/utils/status";
 * <StatusBadge status={mapStatusToStatusType(item.status)} />
 * ```
 */
// ─── Training Material File Type Color Classes ───────────────────────────────────

// ─── Training Method Config ─────────────────────────────────────────────────────────

export function mapStatusToStatusType(status: string): string {
  const normalized = status.trim();
  if (!normalized) return "draft";

  const mapping: Record<string, string> = {
    "Draft": "draft",
    "Pending Review": "pendingReview",
    "Pending Approval": "pendingApproval",
    "Approved": "approved",
    "Rejected": "rejected",
    "Pending Training": "pendingTraining",
    "Ready for Publishing": "readyForPublishing",
    "Published": "published",
    "Effective": "effective",
    "Active": "active",
    "Archive": "archived",
    "Archived": "archived",
    "Obsoleted": "obsoleted",
    "Obsolete": "obsoleted",
    "Closed - Cancelled": "closedCancelled",
    "Blocked": "blocked",
    "In Progress": "inProgress",
    "Current": "current",
    DRAFT: "draft",
    ACTIVE: "active",
    PENDING_REVIEW: "pendingReview",
    PENDING_APPROVAL: "pendingApproval",
    PENDING_TRAINING: "pendingTraining",
    READY_FOR_PUBLISHING: "readyForPublishing",
    EFFECTIVE: "effective",
    PUBLISHED: "published",
    OBSOLETE: "obsoleted",
    OBSOLETED: "obsoleted",
    CLOSED_CANCELLED: "closedCancelled",
    "CLOSED-CANCELLED": "closedCancelled",
    "CLOSED CANCELLED": "closedCancelled",
    CANCELLED: "cancelled",
    REJECTED: "rejected",
  };

  const direct = mapping[normalized] || mapping[normalized.toUpperCase().replace(/[-\s]+/g, "_")];
  if (direct) return direct;

  return mapping[status] || "draft";
}

/**
 * Colour of a badge that says whether something is on or off (Active/Inactive, Enabled/Disabled, Yes/No, On/Off, Online/Offline):
 * the "on" state is green and the "off" state is rose, so the two are told apart at a glance; grey is not used for a state.
 * Failure and suspension stay red, waiting stays amber.
 */
export const flagColor = (on: boolean): BadgeColor => (on ? "emerald" : "rose"); // as ACTIVE and INACTIVE in the shared table

