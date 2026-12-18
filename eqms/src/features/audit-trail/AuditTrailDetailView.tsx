import { trAuditText } from "@/components/audit-trail/utils/auditSentences";
import { AuditPathLabel } from "@/components/audit-trail/AuditPathLabel";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { auditActionVerb, formatAuditModuleLabel } from "@/components/audit-trail/utils/actionBadge";
import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeftRight, Download, Info, KeyRound, MessageSquareText, PenLine } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { auditTrailDetail } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { CollapsibleFormSection, FormSection } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge/Badge";
import { Avatar } from "@/components/ui/avatar";
import { formatDateTime, showIsoDay } from "@/utils/format";
import { AuditExportModal } from "@/components/audit-trail/AuditExportModal";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { auditTrailApi } from "@/api/auditTrail";
import { ROUTES } from "@/config/routes";
import { auditEntityType, formatWorkflowStatusLabel, isStatusValue } from "@/components/audit-trail/utils/statusLabel";
import type { AuditTrailDetailRecord, AuditTrailRecord } from "@/types/auditTrail.types";
import { objectHistoryPath } from "./utils/objectHistory";
import { CHANGE_KIND_LABEL, expandChange, formatAuditField, isBlank, isIdentifierChange, isTechnicalField, valueFieldOfAction, listItems, orderByDifference, splitItems, type ChangeRow } from "./utils/changeRows";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

/** One label and value of a card, in a <dl>: the label is muted, the value stands out. */
const DetailItem: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="grid gap-1 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
    <dt className="text-xs text-slate-500 sm:text-sm">{label}</dt>
    <dd className="min-w-0 text-xs font-medium text-slate-900 [overflow-wrap:anywhere] sm:text-sm">{value}</dd>
  </div>
);

const buildEntityLabel = (r: AuditTrailRecord): string => {
  if (r.entityName && r.entityName.trim()) return r.entityName.trim();
  if (r.entityLabel && r.entityLabel.trim()) return r.entityLabel.trim();
  if (r.objectCode && r.objectCode.trim()) return r.objectCode.trim();
  if (r.description && r.description.trim()) return r.description.trim();
  return "System Audit Record";
};

/** The reason the person gave, if any. A description the system wrote is not a reason and is shown on its own. */
const buildReason = (r: AuditTrailRecord): string => (r.reason && r.reason.trim() ? r.reason.trim() : "");

const isControlledCopyDestroyAction = (r: AuditTrailRecord): boolean => {
  const action = (r.actionType || r.action || "").toString().toUpperCase();
  const module = (r.module || r.entityType || "").toString().toUpperCase();
  return action === "DESTROY" || module === "CONTROLLED_COPY";
};

const getMetadataValue = (metadata: Record<string, any> | undefined, ...keys: string[]): string => {
  if (!metadata) return "";
  for (const key of keys) {
    const val = metadata[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
};

const toReadableText = (value: unknown): string => {
  if (value === null || value === undefined) return "-";
  const str = String(value).trim();
  return str || "-";
};

const BOOLEAN_AUDIT_FIELDS = new Set([
  "active", "enabled", "mandatory", "required", "locked", "read", "deleted",
  "published", "archived", "visible", "internal", "external", "emailenabled",
  "inappenabled", "mfaenabled", "twofactorenabled", "forcepasswordchange",
]);

const isBooleanAuditField = (field?: string | null): boolean => {
  const normalized = String(field || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  return BOOLEAN_AUDIT_FIELDS.has(normalized)
    || /^(is|has|can|allow|enable|disable|require|show|hide)/.test(normalized)
    || /(enabled|disabled|mandatory|required|locked|visible|archived|deleted|read)$/.test(normalized);
};

const formatStructuredAuditValue = (value: unknown, field?: string | null): string => {
  if (value === null || value === undefined) return "Not specified";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map((item) => formatStructuredAuditValue(item)).join(", ") : "None";
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.length
      ? entries.map(([key, item]) => `${formatAuditField(key)}: ${formatStructuredAuditValue(item, key)}`).join("; ")
      : "None";
  }
  const raw = String(value).trim();
  if (!raw || /^(null|undefined|n\/a)$/i.test(raw) || raw === "-") return "Not specified";
  if (showIsoDay(raw) !== raw) return showIsoDay(raw);
  if (/^(true|false)$/i.test(raw)) return /^true$/i.test(raw) ? "Yes" : "No";
  if (isBooleanAuditField(field) && /^(0|1)$/.test(raw)) return raw === "1" ? "Yes" : "No";
  if ((raw.startsWith("{") && raw.endsWith("}")) || (raw.startsWith("[") && raw.endsWith("]"))) {
    try { return formatStructuredAuditValue(JSON.parse(raw), field); } catch { /* preserve non-JSON text */ }
  }
  if (/file\s*size|size\s*bytes/i.test(field || "") && /^\d+$/.test(raw)) {
    const bytes = Number(raw);
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }
  if (/(date|time|\bat$)/i.test(field || "")) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime()) && /\d{4}-\d{2}-\d{2}/.test(raw)) return formatDateTime(raw) || raw;
  }
  return raw;
};

const formatAuditChangeValue = (field: string | null | undefined, value: unknown, entityType?: string | null): string => {
  const formatted = formatStructuredAuditValue(value, field);
  return /status|state/i.test(field || "") && formatted !== "Not specified"
    ? tr(formatWorkflowStatusLabel(formatted, entityType))
    : formatted;
};

/**
 * An electronic signature writes its own particulars as "changes" from nothing. They are not changes to the object: the header and the signature card
 * already say them, and the rest is under "Show more".
 */
const SIGNATURE_PARTICULARS = new Set(["username", "fullname", "userid", "meaning", "reason", "signedat", "signatureid", "timestampdisplay",
  "authmethod", "ipaddress", "useragent", "oldstatus", "newstatus", "documentid", "revisionid"]);

const changeKey = (field?: string | null): string => String(field || "").replace(/[^a-z0-9]/gi, "").toLowerCase();

/** The system's own sentence about a signature; it is not a reason anybody gave. */
const SYSTEM_SIGNATURE_SENTENCE = /^electronic signature applied/i;

const ACTOR_LABEL: Record<string, string> = { SYSTEM: "System action", EXTERNAL: "External action", USER: "User action" };

const formatProcessingDuration = (seconds: number): string => {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  return `${seconds.toFixed(seconds < 10 ? 3 : 2)} sec`;
};

/** A before or after value as a chip; a missing value is a dash. */
const ValueChip: React.FC<{ field: string | null | undefined; value?: string | null; side: "before" | "after"; entityType?: string | null }> = ({ field, value, side, entityType }) =>
  isBlank(value) ? (
    // Nothing was there before: nothing is written. A value that was cleared is shown as a dash in "After".
    side === "before" ? null : <span className="italic text-slate-300">—</span>
  ) : side === "before" ? (
    <span className="break-words [overflow-wrap:anywhere] rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-500 line-through sm:text-sm">
      {formatAuditChangeValue(field, value, entityType)}
    </span>
  ) : (
    <span className="inline-block break-words [overflow-wrap:anywhere] rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 sm:text-sm">
      {formatAuditChangeValue(field, value, entityType)}
    </span>
  );

/** A list value, one item per line; what was removed or added is marked and comes first. */
const ValueList: React.FC<{ field: string; items: string[]; other: string[]; side: "before" | "after"; entityType?: string | null }> = ({ field, items, other, side, entityType }) => (
  <ul className="space-y-1 text-xs sm:text-sm">
    {orderByDifference(items, other).map(({ item, differs }, index) => (
      <li key={`${item}-${index}`} className={cn("flex gap-1.5 rounded px-2 py-0.5 [overflow-wrap:anywhere]",
        !differs && "text-slate-600",
        differs && side === "before" && "bg-rose-50 font-semibold text-rose-700",
        differs && side === "after" && "bg-emerald-50 font-semibold text-emerald-700")}>
        <span aria-hidden="true" className="w-2 shrink-0 text-center">{differs ? (side === "before" ? "−" : "+") : "·"}</span>
        <span>{formatAuditChangeValue(field, item, entityType)}</span>
      </li>
    ))}
  </ul>
);

/** The before or after cell of a change: a list is shown as a list, anything else as a chip. */
const ChangeValue: React.FC<{ change: ChangeRow; side: "before" | "after"; entityType?: string | null }> = ({ change, side, entityType }) => {
  const mine = side === "before" ? change.oldValue : change.newValue;
  const theirs = side === "before" ? change.newValue : change.oldValue;
  const items = listItems(change.field, mine);
  if (!items) return <ValueChip field={change.valueField} value={mine} side={side} entityType={entityType} />;
  // the other side may hold a single item, which alone does not look like a list
  const other = splitItems(theirs);
  return <ValueList field={change.valueField} items={items} other={other} side={side} entityType={entityType} />;
};

const eventLabel = (record: AuditTrailRecord): string =>
  auditActionVerb(record);

export const AuditTrailDetailView: React.FC<{
  /** Present when embedded by the All Records view; omitted for the standalone route. */
  record?: AuditTrailRecord;
  onBack?: () => void;
}> = ({ record, onBack }) => {
  const navigate = useNavigate();
  const { recordId } = useParams<{ recordId: string }>();
  const resolvedRecordId = record?.id ?? recordId;
  const [detailRecord, setDetailRecord] = useState<AuditTrailDetailRecord | null>(null);
  const denyAccess = useDenyAccess();
  const [isLoadingDetail, setIsLoadingDetail] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    let alive = true;
    setIsLoadingDetail(true);
    setDetailRecord(null);
    setIsExportModalOpen(false);
    setDetailError(null);

    if (!resolvedRecordId) {
      setDetailError("An audit trail record was not specified.");
      setIsLoadingDetail(false);
      return () => { alive = false; };
    }

    auditTrailApi
      .getAuditRecordById(resolvedRecordId)
      .then((response) => { if (alive) setDetailRecord(response); })
      .catch((error) => {
        if (!alive || denyAccess(error)) return;
        setDetailError(error instanceof Error ? error.message : tr("Unable to load audit trail detail."));
        setDetailRecord(null);
      })
      .finally(() => { if (alive) setIsLoadingDetail(false); });

    return () => { alive = false; };
  }, [resolvedRecordId]);

  const handleBack = () => {
    setIsNavigating(true);
    setTimeout(() => {
      if (onBack) {
        onBack();
      } else {
        navigateBack(navigate, null, ROUTES.AUDIT_TRAIL);
      }
    }, 400);
  };

  const canExport = !!detailRecord && detailRecord.id === resolvedRecordId && !isLoadingDetail && !detailError;
  const r = (detailRecord ?? record) as AuditTrailDetailRecord | null;
  const isSigned = Boolean(r && (r.electronicSignatureApplied || r.signatureId));
  const changes = r?.changes || [];
  const entityLabel = r ? buildEntityLabel(r) : tr("Audit Record");
  const description = r?.description?.trim() ?? "";
  // The reason is what a person typed. The server keeps it apart as `userReason`; a signature always carries the reason its signer typed.
  // The stored reason/comment of anything else is the system's own text ("Document draft updated | Co-authors=0, ...") and is never shown.
  const typedReason = r ? getMetadataValue(r.metadata, "userReason") : "";
  const signedReason = isSigned && r ? [getMetadataValue(r.metadata, "signatureReason"), typedReason, buildReason(r)] : [typedReason];
  const reason = signedReason.find((text) => text && !SYSTEM_SIGNATURE_SENTENCE.test(text)) ?? "";
  // The specific action (SUBMIT_FOR_REVIEW -> "Submit for Review"), not the family it is filed under ("Submit").
  const actionLabel = (r?.actionType || r?.action || "").toString().toUpperCase() === "DESTROY"
    ? "Destroy"
    : r ? eventLabel(r) : "-";
  // The module is the name of the sidebar menu the object belongs to (sent by the server).
  const moduleLabel = r ? getMetadataValue(r.metadata, "menuModule") || formatAuditModuleLabel(r.module) : "";
  const recordObjectType = r ? getMetadataValue(r.metadata, "objectTypeLabel") || formatAuditModuleLabel(r.entityType || r.module) : "-";
  const recordObjectCode = r ? getMetadataValue(r.metadata, "objectCodeLabel") || r.objectCode || "-" : "-";
  const recordAction = r ? eventLabel(r) : "-";
  const recordActionCode = r ? (r.actionType || r.action || "").toString() : "";
  const profileId = r?.user?.id || "";
  const userName = r?.user?.fullName || r?.fullName || "System User";
  const actorType = getMetadataValue(r?.metadata, "actorType") || (/^system(\b|$)/i.test(userName) ? "SYSTEM" : "USER");
  const isDestroyAction = r ? isControlledCopyDestroyAction(r) : false;

  const destructionDetails = isDestroyAction && r ? [
    { label: tr("Document Number"), value: getMetadataValue(r.metadata, "controlledCopyNumber", "copyNumber", "objectCode", "entityLabel", "entityName") },
    { label: "Document", value: getMetadataValue(r.metadata, "documentNumber", "document_number", "documentDisplayLabel", "documentName") },
    { label: "Revision", value: getMetadataValue(r.metadata, "revisionNumber", "revision_number", "revisionName") },
    { label: tr("Destruction Type"), value: getMetadataValue(r.metadata, "destructionType", "destruction_type") },
    { label: tr("Destruction Method"), value: getMetadataValue(r.metadata, "destructionMethod", "destruction_method") },
    { label: tr("Destroy Reason"), value: getMetadataValue(r.metadata, "destroyReason", "destroy_reason", "reason") || reason },
    { label: "Witness", value: getMetadataValue(r.metadata, "witnessName", "witnessedBy", "witnessed_by") },
    { label: tr("Destroyed By"), value: getMetadataValue(r.metadata, "destroyedBy", "destroyed_by") || r.user?.fullName || r.fullName },
    { label: tr("Destroyed At"), value: getMetadataValue(r.metadata, "destroyedAt", "destroyed_at") || r.timestamp },
  ].filter((item) => item.value && item.value !== "-" && item.value !== reason) : [];

  const evidenceFiles = isDestroyAction && Array.isArray(r?.metadata?.evidenceFiles) ? r.metadata.evidenceFiles : [];
  const evidenceCount = isDestroyAction
    ? (evidenceFiles.length || Number(getMetadataValue(r?.metadata, "evidenceCount", "evidence_count")) || 0)
    : 0;

  // Drop a genuinely no-op "status"/"state" entry (old === new, or no destination value at all). Older audit rows
  // persisted a synthetic "Obsoleted -> Obsoleted" for non-mutating actions (View, Login), which would otherwise
  // surface here as a meaningless row. A blank OLD value with a real NEW one is a creation and stays.
  const isNoOpStatusChange = (c: { field?: string | null; oldValue?: string | null; newValue?: string | null }) => {
    if (!/status|state/i.test(c.field || "")) return false;
    const o = (c.oldValue ?? "").trim();
    const n = (c.newValue ?? "").trim();
    return n === "" || (o !== "" && o.toLowerCase() === n.toLowerCase());
  };
  // An older record named a date, a number or a code "Status" when it was not one: it is named by what it is
  const notAStatus = (c: { field?: string | null; oldValue?: string | null; newValue?: string | null }) =>
    /^(status|state)$/i.test((c.field || "").trim()) && !(isStatusValue(c.oldValue) && isStatusValue(c.newValue));
  const fieldChanges = changes.filter(
    (c) => c.field !== "Permission Granted" && c.field !== "Permission Revoked" && !isNoOpStatusChange(c) && !(isBlank(c.oldValue) && isBlank(c.newValue)),
  ).map((c) => (notAStatus(c) ? { ...c, field: valueFieldOfAction(r?.actionType || r?.action) } : c));
  const permissionChanges = changes.filter((c) => c.field === "Permission Granted" || c.field === "Permission Revoked");

  // The status transition of the record is the first row of "What changed" unless the change list already has it.
  // Blank before = created; blank after = removed; both blank (Login, View) or equal = nothing changed.
  const particular = (name: string) => (fieldChanges.find((c) => changeKey(c.field) === name)?.newValue ?? "").trim();
  const isSignatureEntry = fieldChanges.some((c) => changeKey(c.field) === "signatureid");
  const fromStatus = (r?.fromStatus ?? "").trim() || (isSignatureEntry ? particular("oldstatus") : "");
  const toStatus = (r?.toStatus ?? "").trim() || (isSignatureEntry ? particular("newstatus") : "");
  const isSignatureParticular = (c: { field?: string | null; oldValue?: string | null; newValue?: string | null }) => {
    if (!isSignatureEntry || !isBlank(c.oldValue)) return false;
    const key = changeKey(c.field);
    const value = (c.newValue ?? "").trim();
    if (key === "comment") return value === reason;
    if (key === "documentnumber" || key === "revisionnumber") return recordObjectCode.includes(value.replace(/\.+$/, ""));
    return SIGNATURE_PARTICULARS.has(key);
  };
  const authMethod = isSignatureEntry ? particular("authmethod") : "";
  const hasStatusRow = fieldChanges.some((c) => /^(status|state)$/i.test((c.field || "").trim()));
  const readOnlyEvent = /^(view|login|logout|failed[ _]login|preview|open|download|export|send[ _]email)/i.test((r?.actionType || r?.action || "").toString().trim());
  const fromToMoved = !readOnlyEvent && !(fromStatus === "" && toStatus === "") && fromStatus.toLowerCase() !== toStatus.toLowerCase();
  // Some older records kept a date, a number or a code where the status goes: that is a value of its own, named by the action, not a status
  const fromToIsStatus = isStatusValue(fromStatus) && isStatusValue(toStatus);
  const statusMoved = fromToMoved && fromToIsStatus;
  const valueMoved = fromToMoved && !fromToIsStatus && !fieldChanges.some((c) => (c.newValue ?? "").trim() === toStatus && toStatus !== "");
  // File internals (checksum, storage keys, paths) are for an investigator: they are listed under "Technical details", not here.
  const userFieldChanges = fieldChanges.filter((c) => !isTechnicalField(c.field) && !isSignatureParticular(c) && !isIdentifierChange(c));
  const technicalChanges = fieldChanges.filter((c) => isTechnicalField(c.field) && !isIdentifierChange(c));
  const changeRows: ChangeRow[] = [
    ...(statusMoved && !hasStatusRow ? expandChange({ field: "Status", oldValue: fromStatus, newValue: toStatus }) : []),
    ...(valueMoved ? expandChange({ field: valueFieldOfAction(r?.actionType || r?.action), oldValue: fromStatus, newValue: toStatus }) : []),
    ...userFieldChanges.flatMap(expandChange),
  ];
  // A record that was just created has nothing "before": that column is left out.
  const hasBefore = changeRows.some((c) => !isBlank(c.oldValue));

  type TechnicalItem = { label: string; value: React.ReactNode };
  const technicalItems: TechnicalItem[] = [];
  if (r) {
    if (r.severity) technicalItems.push({ label: tr("Severity"), value: tr(r.severity) });
    if (r.ipAddress) technicalItems.push({ label: tr("IP Address"), value: r.ipAddress });
    if (authMethod) technicalItems.push({ label: tr("Auth Method"), value: authMethod });
    if (r.userAgent || r.device) technicalItems.push({ label: tr("Client Device / Agent"), value: r.device || r.userAgent });
    if (r.progressDurationSeconds !== undefined && r.progressDurationSeconds !== null) {
      technicalItems.push({ label: tr("Processing Duration"), value: formatProcessingDuration(r.progressDurationSeconds) });
    }
    for (const row of technicalChanges.flatMap(expandChange)) {
      const after = isBlank(row.newValue) ? tr("(cleared)") : formatAuditChangeValue(row.valueField, row.newValue, auditEntityType(r));
      technicalItems.push({
        label: row.field,
        value: <span className="font-mono text-xs">{isBlank(row.oldValue) ? after : `${formatAuditChangeValue(row.valueField, row.oldValue, auditEntityType(r))} → ${after}`}</span>,
      });
    }
  }

  const userEmail = r ? getMetadataValue(r.metadata, "userEmail") : "";
  const userCode = r?.user?.employeeCode;
  const userCodeNode = userCode
    ? profileId
      ? (
        <button type="button" onClick={() => navigate(ROUTES.SETTINGS.USERS_PROFILE(profileId))} className="font-medium text-emerald-600 hover:text-emerald-700 hover:underline">
          {userCode}
        </button>
      )
      : <span className="font-medium text-slate-500">{userCode}</span>
    : null;

  return (
    <div className="w-full min-w-0 space-y-5 md:space-y-6">
      <PageHeader
        title={tr("Audit Trail Detail")}
        breadcrumbItems={auditTrailDetail(navigate)}
        actions={
          <div className="flex items-center gap-2">
            <Button onClick={handleBack} size="sm" variant="outline-emerald" className="whitespace-nowrap">
              {tr("Back")}
            </Button>
            <Button disabled={!canExport} onClick={() => setIsExportModalOpen(true)} size="sm" variant="outline" className="gap-2 whitespace-nowrap">
              <Download className="h-4 w-4" />
              {tr("Export")}
            </Button>
          </div>
        }
      />

      {isLoadingDetail && (
        <SectionLoading text="Loading audit record details..." minHeight="200px" />
      )}

      {detailError && !isLoadingDetail && (
        <WarningBanner variant="error" className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-500" />
          <span>{detailError}</span>
        </WarningBanner>
      )}

      {!isLoadingDetail && r && (
        <div className="min-w-0 space-y-5 md:space-y-6">
            {/* The event: what was done, to which object, under which audit number, when and by whom. */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <h2 className="min-w-0 text-base font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere] md:text-lg">
                  {tr(actionLabel)}
                  {recordObjectCode !== "-" && <> <AuditPathLabel text={recordObjectCode} /></>}
                </h2>
                {getMetadataValue(r.metadata, "auditNumber") && (
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-500 sm:text-sm">{getMetadataValue(r.metadata, "auditNumber")}</span>
                )}
              </div>
              {entityLabel !== recordObjectCode && (
                <p className="mt-0.5 break-words text-sm text-slate-600">{entityLabel}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500 sm:text-sm">
                <span className="tabular-nums text-slate-700">{formatDateTime(r.timestamp) || "-"}</span>
                <Badge color={actorType === "SYSTEM" ? "purple" : actorType === "EXTERNAL" ? "amber" : "blue"} size="sm">{tr(ACTOR_LABEL[actorType] ?? ACTOR_LABEL.USER)}</Badge>
                {actorType !== "SYSTEM" && (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <Avatar name={userName} src={r.user?.avatar || r.metadata?.userAvatar} tone="solid" className="h-5 w-5 text-[9px] font-bold" />
                    <span className="font-medium text-slate-700">{userName}</span>
                    {userCodeNode}
                  </span>
                )}
                {isSigned && <Badge color="emerald" size="sm">{tr("Signed")}</Badge>}
                {recordObjectCode !== "-" && (
                  <button type="button" onClick={() => navigate(objectHistoryPath(recordObjectCode))} className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline sm:ml-auto">
                    {tr("View all records of this object")}
                  </button>
                )}
              </div>
              {description && description !== entityLabel && changeRows.length === 0 && permissionChanges.length === 0 && (
                <p className="mt-3 break-words border-t border-slate-100 pt-3 text-xs text-slate-600 sm:text-sm">{trAuditText(description)}</p>
              )}
            </div>

            {changeRows.length > 0 && (
              <FormSection
                title={tr("What changed")}
                icon={<ArrowLeftRight className="h-4 w-4" />}
                contentClassName="p-0"
                headerRight={changeRows.length > 0 ? <span className="text-xs text-slate-400">{changeRows.length} {tr(changeRows.length === 1 ? "field" : "fields")}</span> : undefined}
              >
                {changeRows.length > 0 ? (
                  <div className="overflow-x-auto">
                    <TableMarkup.Root className="block w-full sm:table">
                      <TableMarkup.Head className="hidden border-b border-slate-200 bg-slate-50/90 sm:table-header-group">
                        <TableMarkup.Row>
                          <TableMarkup.HeaderCell className={cn(hasBefore ? "w-[28%]" : "w-[40%]", "px-3 py-2.5 sm:px-4 text-left text-2xs font-semibold uppercase tracking-wider text-slate-500 md:px-5 md:text-xs")}>{tr("Field")}</TableMarkup.HeaderCell>
                          {hasBefore && (
                            <TableMarkup.HeaderCell className="w-[36%] px-3 py-2.5 text-left sm:px-4 text-2xs font-semibold uppercase tracking-wider text-slate-500 md:text-xs">{tr("Before")}</TableMarkup.HeaderCell>
                          )}
                          <TableMarkup.HeaderCell className="px-3 py-2.5 text-left sm:px-4 text-2xs font-semibold uppercase tracking-wider text-slate-500 md:pr-5 md:text-xs">{tr("After")}</TableMarkup.HeaderCell>
                        </TableMarkup.Row>
                      </TableMarkup.Head>
                      <TableMarkup.Body className="block divide-y divide-slate-100 bg-white sm:table-row-group">
                        {changeRows.map((change, i) => (
                          <TableMarkup.Row key={`${change.field}-${i}`} className="block px-4 py-3 sm:table-row sm:p-0">
                            <TableMarkup.Cell className="block align-top max-sm:!border-0 text-xs font-semibold text-slate-900 sm:table-cell sm:px-4 sm:py-3 md:px-5 md:text-sm">
                              <span className="[overflow-wrap:anywhere]">{change.field}</span>
                              {change.kind !== "set" && (
                                <span className={cn("ml-2 inline-block rounded px-1.5 py-0.5 align-middle text-2xs font-medium",
                                  change.kind === "changed" && "bg-amber-50 text-amber-700",
                                  change.kind === "cleared" && "bg-rose-50 text-rose-700")}>
                                  {tr(CHANGE_KIND_LABEL[change.kind])}
                                </span>
                              )}
                            </TableMarkup.Cell>
                            {hasBefore && (
                              <TableMarkup.Cell className={cn("mt-2 items-start gap-3 align-top max-sm:!border-0 sm:mt-0 sm:table-cell sm:px-4 sm:py-3", isBlank(change.oldValue) ? "hidden" : "flex")}>
                                <span className="w-12 shrink-0 pt-1 text-2xs uppercase tracking-wider text-slate-400 sm:hidden">{tr("Before")}</span>
                                <div className="min-w-0"><ChangeValue change={change} side="before" entityType={auditEntityType(r)} /></div>
                              </TableMarkup.Cell>
                            )}
                            <TableMarkup.Cell className="mt-2 flex items-start gap-3 align-top max-sm:!border-0 sm:mt-0 sm:table-cell sm:px-4 sm:py-3 md:pr-5">
                              <span className="w-12 shrink-0 pt-1 text-2xs uppercase tracking-wider text-slate-400 sm:hidden">{tr("After")}</span>
                              <div className="min-w-0"><ChangeValue change={change} side="after" entityType={auditEntityType(r)} /></div>
                            </TableMarkup.Cell>
                          </TableMarkup.Row>
                        ))}
                      </TableMarkup.Body>
                    </TableMarkup.Root>
                  </div>
                ) : null}
              </FormSection>
            )}

            {reason && (
              <FormSection title={tr("Reason")} icon={<MessageSquareText className="h-4 w-4" />} contentClassName="px-4 py-4 md:px-5">
                <div className="space-y-1">
                  {reason.split("; ").map((segment, index) => (
                    <p key={index} className="whitespace-pre-wrap break-words text-sm text-slate-800">{segment}</p>
                  ))}
                </div>
              </FormSection>
            )}

            {permissionChanges.length > 0 && (
              <FormSection title={tr("Permission changes")} icon={<KeyRound className="h-4 w-4" />} contentClassName="p-0" headerRight={<span className="text-xs text-slate-400">{permissionChanges.length}</span>}>
                <div className="overflow-x-auto">
                  <TableMarkup.Root className="w-full min-w-[360px]">
                    <TableMarkup.Head className="border-b border-slate-200 bg-slate-50/90">
                      <TableMarkup.Row>
                        <TableMarkup.HeaderCell className="w-32 px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-wider text-slate-500 md:px-5 md:text-xs">{tr("Change")}</TableMarkup.HeaderCell>
                        <TableMarkup.HeaderCell className="px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-wider text-slate-500 md:pr-5 md:text-xs">{tr("Permission")}</TableMarkup.HeaderCell>
                      </TableMarkup.Row>
                    </TableMarkup.Head>
                    <TableMarkup.Body className="divide-y divide-slate-100 bg-white">
                      {permissionChanges.map((change, i) => {
                        const isGranted = change.field === "Permission Granted";
                        return (
                          <TableMarkup.Row key={i}>
                            <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 md:px-5">
                              <Badge color={isGranted ? "emerald" : "red"} size="sm">{isGranted ? "Granted" : "Revoked"}</Badge>
                            </TableMarkup.Cell>
                            <TableMarkup.Cell className="px-4 py-3 text-xs font-medium text-slate-900 sm:text-sm md:pr-5">
                              {formatAuditChangeValue(change.field, change.newValue ?? change.oldValue, auditEntityType(r))}
                            </TableMarkup.Cell>
                          </TableMarkup.Row>
                        );
                      })}
                    </TableMarkup.Body>
                  </TableMarkup.Root>
                </div>
              </FormSection>
            )}

            {isDestroyAction && destructionDetails.length > 0 && (
              <FormSection title={tr("Controlled Copy Destruction Record")} icon={<AlertTriangle className="h-4 w-4 text-red-500" />}>
                <div className="space-y-3">
                  <dl className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {destructionDetails.map((item) => (
                      <div key={item.label} className="flex flex-col gap-1 rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <dt className="text-xs text-slate-500">{item.label}</dt>
                        <dd className="break-words text-xs font-medium text-slate-900 sm:text-sm">{toReadableText(item.value)}</dd>
                      </div>
                    ))}
                  </dl>
                  {evidenceCount > 0 && (
                    <div className="border-t border-slate-100 pt-2">
                      <span className="mb-2 block text-xs font-semibold text-slate-700">{trFormat("Evidence Files ({count})", { count: evidenceCount })}</span>
                      <div className="flex flex-wrap gap-2">
                        {evidenceFiles.map((file: any, index: number) => (
                          <Badge key={file.id || file.fileName || index} color="rose" size="sm">
                            {file.fileName || file.name || file.originalFileName || `Evidence File ${index + 1}`}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </FormSection>
            )}

            {/* What the signature means, who gave it and when, as recorded at signing. */}
            {isSigned && (
              <FormSection title={tr("Electronic signature")} icon={<PenLine className="h-4 w-4" />} contentClassName="px-4 py-4 md:px-5">
                <dl className="space-y-3">
                  {([["Meaning", "signatureMeaning"], ["Signed by", "signatureSignerName"], ["Signed at", "signatureSignedAt"], ["Signature ID", "signatureCode"]] as const)
                    .filter(([, key]) => getMetadataValue(r.metadata, key))
                    .map(([label, key]) => <DetailItem key={key} label={tr(label)} value={<span className="tabular-nums">{getMetadataValue(r.metadata, key)}</span>} />)}
                </dl>
              </FormSection>
            )}

            {/* Needed by an investigator, not by every reader. */}
            <CollapsibleFormSection title={tr("Show more")} className="[&>button[aria-expanded=false]]:border-b-0" icon={<Info className="h-4 w-4" />} contentClassName="px-4 py-4 md:px-5">
              <dl className="space-y-3">
                <DetailItem label={tr("Module")} value={tr(moduleLabel || "General")} />
                {recordObjectType !== "-" && <DetailItem label={tr("Object Type")} value={tr(recordObjectType)} />}
                <DetailItem label={tr("Action")} value={tr(recordAction)} />
                {recordActionCode && <DetailItem label={tr("Action code")} value={<span className="font-mono text-xs">{recordActionCode}</span>} />}
                {r.user?.position && <DetailItem label={tr("Position")} value={r.user.position} />}
                {r.user?.department && <DetailItem label={tr("Department")} value={r.user.department} />}
                {userEmail && (
                  <DetailItem label={tr("Email")} value={<a href={`mailto:${userEmail}`} className="text-emerald-600 hover:text-emerald-700 hover:underline">{userEmail}</a>} />
                )}
                {technicalItems.map((item) => (
                  <DetailItem key={item.label} label={item.label} value={item.value} />
                ))}
              </dl>
            </CollapsibleFormSection>
        </div>
      )}

      {isExportModalOpen && canExport && detailRecord && (
        <AuditExportModal isOpen={isExportModalOpen} onClose={() => setIsExportModalOpen(false)} record={detailRecord} />
      )}

      {isNavigating && <div className="fixed inset-0 z-50 bg-white/70 backdrop-blur-sm" />}
    </div>
  );
};
