import { tr } from "@/i18n";
import type { AuditTrailRecord } from "@/types/auditTrail.types";
import { auditEntityType, formatWorkflowStatusLabel } from "@/components/audit-trail/utils/statusLabel";
import { listItems, splitItems } from "@/components/audit-trail/utils/listItems";
import { showIsoDay } from "@/utils/format";

/** A list that changed: the field, then one line for each item that was added (+) or removed (−). Null when the value is not a list, or only the order moved. */
const listLines = (field: string, oldValue?: string | null, newValue?: string | null): string | null => {
  if (!listItems(field, oldValue) && !listItems(field, newValue)) return null;
  const before = splitItems(oldValue);
  const after = splitItems(newValue);
  const lines = [...after.filter((item) => !before.includes(item)).map((item) => `+ ${item}`), ...before.filter((item) => !after.includes(item)).map((item) => `− ${item}`)];
  return lines.length ? [`${field}:`, ...lines].join("\n") : null;
};

/**
 * What changed in a record, one line for each field (shown with the line breaks kept): the fields with their old and new values (a status that did not move is left out; older rows kept a synthetic
 * "Obsoleted -> Obsoleted" for actions that change nothing), or else the description or the reason.
 */
export const buildChangeSummary = (record: AuditTrailRecord) => {
  if (record.changes && record.changes.length > 0) {
    const rendered = record.changes
      .filter((change) => {
        if (!/status|state/i.test(change.field || "")) return true;
        const o = (change.oldValue ?? "").trim();
        const n = (change.newValue ?? "").trim();
        return o !== "" && n !== "" && o.toLowerCase() !== n.toLowerCase();
      })
      .map((change) => {
        const field = change.field || "Field";
        const list = listLines(field, change.oldValue, change.newValue);
        if (list) return list;
        const isStatusField = /status|state/i.test(field);
        const oldValue = isStatusField ? tr(formatWorkflowStatusLabel(change.oldValue, auditEntityType(record))) : showIsoDay(change.oldValue || "-");
        const newValue = isStatusField ? tr(formatWorkflowStatusLabel(change.newValue, auditEntityType(record))) : showIsoDay(change.newValue || "-");
        // a value that was not there before is written as "Field: new value"; one line for each field, so that a long entry can be read
        const wasEmpty = !isStatusField && (!change.oldValue || ["-", "not specified"].includes(change.oldValue.trim().toLowerCase()));
        return wasEmpty ? `${field}: ${newValue}` : `${field}: ${oldValue} → ${newValue}`;
      })
      .join("\n");
    if (rendered) return rendered;
  }
  return record.description || record.reason || record.metadata?.reason || record.metadata?.comment || "-";
};

/** What the record is about: the name of the thing, else its type, else its module. */
export const buildEntityLabel = (record: AuditTrailRecord) =>
  record.entityName || record.metadata?.entityName || record.metadata?.entityType || record.module || "-";
