import { tr } from "@/i18n";

const ACTION_BADGE_CLASS_MAP: Array<{ actions: string[]; className: string }> = [
  {
    actions: ["create", "submit", "publish", "publish to effective", "approve", "review", "login", "online record created", "online record submitted", "online record approved", "online record signed", "online record chain activated"],
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    actions: ["update", "view", "open", "preview", "open preview", "view page", "open edit online", "open publishing workspace", "generate publishing preview", "edit online synced back to minio", "edit online session closed", "placeholder style updated", "placeholder style copied to new version", "online record opened for update", "online record settings updated", "online record settings applied", "online record chain setup started", "online record chain configured", "online record pdf exported"],
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    actions: ["delete", "reject", "failed login", "cancel", "destroy", "placeholder style deleted", "account locked", "online record rejected", "online record discarded", "online record settings discarded", "online record signer replaced"],
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  {
    actions: ["archive", "disable", "obsoleted"],
    className: "bg-slate-50 text-slate-700 border-slate-200",
  },
  {
    actions: ["upload", "download", "export", "download evidence", "upload to office online", "revision file uploaded to office online"],
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    actions: ["replace", "restore", "assign", "unassign", "add working note", "delete working note"],
    className: "bg-violet-50 text-violet-700 border-violet-200",
  },
];

export const getAuditActionBadgeClass = (action: string) => {
  const normalized = action.trim().toLowerCase().replace(/[_\s-]+/g, " ");
  const matched = ACTION_BADGE_CLASS_MAP.find((group) => group.actions.includes(normalized));
  return matched?.className ?? "bg-slate-50 text-slate-700 border-slate-200";
};

const ACTION_LABEL_MAP: Record<string, string> = {
  open_publishing_workspace: "Open Publishing Workspace",
  generate_publishing_preview: "Generate Publishing Preview",
  publish_to_effective: "Publish to Effective",
  placeholder_style_updated: "Placeholder Style Updated",
  placeholder_style_deleted: "Placeholder Style Deleted",
  placeholder_style_copied_to_new_version: "Placeholder Style Copied to New Version",
  // The same event was written twice under two codes (the revision history and the document audit): one name for both (AUDIT-DETAIL-2026-11-17).
  legacy_import: "Legacy Import",
  legacy_imported: "Legacy Import",
  legacy_import_effective: "Legacy Import Effective",
  legacy_batch_superseded: "Legacy Batch Superseded",
};

/** Words that keep their own spelling in a label (an acronym or a product name), by their lower-case form. */
const LABEL_WORDS: Record<string, string> = {
  pdf: "PDF", sop: "SOP", id: "ID", ip: "IP", url: "URL", api: "API", otp: "OTP", mfa: "MFA", sso: "SSO", qr: "QR", ai: "AI", minio: "MinIO", onlyoffice: "OnlyOffice",
};

/**
 * The label of an audit action. The server sends the action as a code (TRAINING_ACTIVITY_CREATED, or Training_activity_created once normalised); every audit
 * screen shows the same words in Title Case without the underscores: "Training Activity Created".
 */
export const formatAuditActionLabel = (action: string) => {
  const normalized = action.trim().toLowerCase().replace(/^document_(?=legacy_)/, "");
  const mapped = ACTION_LABEL_MAP[normalized];
  if (mapped) {
    return tr(mapped);
  }
  return tr(normalized
    .replace(/[_\s-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word, index) => (word === "for" && index > 0 ? word : LABEL_WORDS[word] ?? word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" "));
};

/**
 * The label of the module of an audit record. A module the screens already name ("Document", "Controlled Copy") is shown as it is; a machine code
 * (TRAINING_ACTIVITY) is shown as words ("Training Activity").
 */
/** The Module of a record: the level-1 menu the server places it under; the record type in words only when the server sent none. */
export const auditMenuModule = (record: { module?: string | null; metadata?: Record<string, any> }) =>
  String(record.metadata?.menuModule || formatAuditModuleLabel(record.module));

export const formatAuditModuleLabel = (module?: string | null) => {
  const value = (module ?? "").trim();
  if (!value) return "-";
  return /_/.test(value) || value === value.toUpperCase() ? formatAuditActionLabel(value) : value;
};

/** The Action of a record in one short word: the server's verb (AuditActionVerb) when the record carries it, else the words of the code. */
export const auditActionVerb = (record: { action?: string | null; actionType?: string | null; metadata?: Record<string, any> | null }): string => {
  const verb = record.metadata?.actionLabel;
  return typeof verb === "string" && verb.trim() ? verb.trim() : formatAuditActionLabel((record.actionType || record.action || "").toString());
};
