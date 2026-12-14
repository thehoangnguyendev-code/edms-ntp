import React from "react";
import { Info, Plus, RotateCcw, Save } from "lucide-react";
import { getApiErrorMessage } from '@/utils/apiError';
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav } from "@/components/ui/tabs";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Button } from "@/components/ui/button/Button";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { Popover } from "@/components/ui/popover/Popover";
import { Select } from "@/components/ui/select/Select";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { settingsApi, type DocumentDutyReminderOverview } from "@/api/settings";
import { displayDate } from "@/utils/format";
import { documentNameFormatApi } from "@/features/settings/api/documentNameFormats";
import { documentProperties } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { ROUTES } from "@/config/routes";
import type { DocumentNameFormatItem } from "@/features/settings/document-administration/document-name-formats/documentNameFormat.types";
import { IconApiBook, IconTrash } from "@tabler/icons-react";
import { DataTable, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { tr } from "@/i18n";
import { removeRow } from "@/lib/rowRemoval";
import { useSearchParams } from "react-router-dom";

type RevisionSeed = "0.0.1" | "0.1";
/** Stable machine values stored by the server -- never the translated labels below. */
/** How the Knowledge Base decides who sees a document: the Effective documents of the user's own Department, or what the Department Heads shared. */
type KnowledgeVisibilityMode = "OWN_DEPARTMENT" | "OWN_BUSINESS_UNIT" | "ALL" | "SHARING";
/** How a Document Number / Training Number is given: the system generates it, or the person who creates the document types it. */
type NumberEntryMode = "AUTO" | "MANUAL";
type EffectiveDateBasis = "AFTER_APPROVAL" | "AFTER_TRAINING" | "AFTER_PUBLISH";
type EffectiveDateBasisNoTraining = "AFTER_APPROVAL" | "AFTER_PUBLISH";

/** Offered only for documents flagged "Requires Training" at creation -- that flag is the user's own
 *  choice when the document is first created (Author/DCO decide it then; it is not editable per revision
 *  afterward), so a document without it never has a training completion event to count from. */
const EFFECTIVE_DATE_BASIS_OPTIONS: { value: EffectiveDateBasis; label: string }[] = [
  { value: "AFTER_APPROVAL", get label() { return tr("After Approval (last Approver completes)"); } },
  { value: "AFTER_TRAINING", get label() { return tr("After Training completion"); } },
  { value: "AFTER_PUBLISH", get label() { return tr("After DCO Publish"); } },
];

const EFFECTIVE_DATE_BASIS_NO_TRAINING_OPTIONS: { value: EffectiveDateBasisNoTraining; label: string }[] = [
  { value: "AFTER_APPROVAL", get label() { return tr("After Approval (last Approver completes)"); } },
  { value: "AFTER_PUBLISH", get label() { return tr("After DCO Publish"); } },
];

type ReviewReminderUnit = "MONTHS" | "DAYS";
interface ReviewReminder {
  value: number;
  unit: ReviewReminderUnit;
}
/** What the system does until the Admin changes it. */
const DEFAULT_REVIEW_REMINDERS: ReviewReminder[] = [
  { value: 3, unit: "MONTHS" },
  { value: 7, unit: "DAYS" },
  { value: 1, unit: "DAYS" },
];

/** The recurring duties of Document Control that are told to the Document Control Officers (SOP.0001 5.3.3, 5.3.4, 5.3.6); the codes are the server's. */
type DutyCode = "REVIEW_PLAN" | "EFFECTIVE_LIST" | "CONTROLLED_COPY_LIST";
interface DutySetting {
  enabled: boolean;
  value: number;
  unit: ReviewReminderUnit;
  lookaheadMonths?: number;
}
const DUTY_CODES: DutyCode[] = ["REVIEW_PLAN", "EFFECTIVE_LIST", "CONTROLLED_COPY_LIST"];
/** What the system does until the Admin changes it. */
const DEFAULT_DUTIES: Record<DutyCode, DutySetting> = {
  REVIEW_PLAN: { enabled: true, value: 3, unit: "MONTHS", lookaheadMonths: 3 },
  EFFECTIVE_LIST: { enabled: true, value: 12, unit: "MONTHS" },
  CONTROLLED_COPY_LIST: { enabled: true, value: 1, unit: "MONTHS" },
};
const dutyTitle = (code: DutyCode) =>
  code === "REVIEW_PLAN" ? tr("Document review plan") : code === "EFFECTIVE_LIST" ? tr("List of Effective documents") : tr("List of all Controlled Copies");
const dutyHint = (code: DutyCode) =>
  code === "REVIEW_PLAN"
    ? tr("Lists the documents whose periodic review falls in the coming months, so that the Document Control Officer can prepare the review plan.")
    : code === "EFFECTIVE_LIST"
      ? tr("Reminds the Document Control Officer to export the list of Effective documents from Reports.")
      : tr("Reminds the Document Control Officer to export the list of all Controlled Copies from Reports.");

interface DocumentPolicy {
  maxFileSizeMB: number;
  /** Document Control duties told by e-mail on an interval, one setting for each duty code. */
  documentDutyReminders?: Partial<Record<DutyCode, DutySetting>>;
  enableWatermark: boolean;
  allowDownload: boolean;
  revisionNumberSeed?: RevisionSeed;
  /** Fallback Document Name Format used when a Document Type has none of its own assigned. */
  defaultDocumentNameFormatId?: string | null;
  /** Zero-padding width for the Serial Number component (e.g. 4 → "0007"). Defaults to 4 when
   *  unset. Only affects new document numbers generated going forward. */
  serialNumberDigits?: number;
  /** Who gives the Document Number: the system (default) or the creator. Manual numbers follow the Document Type's code and the digits above. */
  documentNumberEntryMode?: NumberEntryMode;
  /** When true, every assigned Reviewer may act in any order instead of the default
   *  one-at-a-time sequence. The mode is frozen on each Revision when it is submitted, so
   *  toggling it only affects Revisions submitted afterwards. */
  parallelReviewEnabled?: boolean;
  /** Days a pending Review/Approval may wait before the assignee is reminded (0 = off, default 3). */
  workflowReminderAfterDays?: number;
  /** Days a pending Review/Approval may wait before Document Control is told (0 = off, default 7). */
  workflowEscalationAfterDays?: number;
  /** How many documents each Knowledge portal card (Featured / Most Useful / Most Viewed) lists (default 5). */
  knowledgePortalTopCount?: number;
  /** Days of views counted for "Most Viewed" in the Knowledge portal (default 30). */
  knowledgePortalViewsWindowDays?: number;
  /** Legacy single Effective Date rule (default AFTER_APPROVAL), superseded by the Required/Non-Required
   *  Training split below. Kept only as the read-time fallback for installs saved before the split. */
  effectiveDateBasis?: EffectiveDateBasis;
  /** @deprecated superseded by effectiveDateOffsetDaysTrainingRequired/TrainingNotRequired. */
  effectiveDateOffsetDays?: number;
  /** Effective Date rule for documents flagged "Requires Training" at creation. */
  effectiveDateBasisTrainingRequired?: EffectiveDateBasis;
  effectiveDateOffsetDaysTrainingRequired?: number;
  /** Effective Date rule for documents NOT flagged "Requires Training" -- AFTER_TRAINING is never offered here. */
  effectiveDateBasisTrainingNotRequired?: EffectiveDateBasisNoTraining;
  effectiveDateOffsetDaysTrainingNotRequired?: number;
  /** Document Review: when the Author is told, before the review date of a document (default 3 months, 7 days and 1 day before). An empty list means no reminder before the date. */
  periodicReviewReminders?: ReviewReminder[];
  /** One independent on/off setting per Document Master participant role: when true, a user
   *  REMOVED from that specific role (e.g. via "Edit Revision for Upgrade") keeps read-only
   *  visibility of the Document afterwards, based on a permanent record of everyone who was ever
   *  assigned it. Each off by default -- matches existing behavior where a removed participant with
   *  no other footprint on the Document loses visibility immediately. */
  retainVisibilityForRemovedAuthor?: boolean;
  retainVisibilityForRemovedCoAuthor?: boolean;
  retainVisibilityForRemovedReviewer?: boolean;
  retainVisibilityForRemovedApprover?: boolean;
  /** Who may see Document Control records. Missing/unknown values behave as PARTICIPANTS_ONLY. */
  /** Knowledge Base visibility; a separate setting from Record Visibility. */
  knowledgeVisibilityMode?: KnowledgeVisibilityMode;
  [key: string]: unknown;
}


const KNOWLEDGE_VISIBILITY_OPTIONS: { value: KnowledgeVisibilityMode; label: string }[] = [
  { value: "OWN_DEPARTMENT", get label() { return tr("Own Department (a user sees the Effective documents of their Department)"); } },
  { value: "OWN_BUSINESS_UNIT", get label() { return tr("Own Business Unit (a user sees the Effective documents of their whole Business Unit)"); } },
  { value: "ALL", get label() { return tr("Everything (a user sees every Effective document of the system)"); } },
  { value: "SHARING", get label() { return tr("Sharing (the Heads share folders and documents)"); } },
];
const RETAIN_VISIBILITY_ROLE_FIELDS = [
  "retainVisibilityForRemovedAuthor",
  "retainVisibilityForRemovedCoAuthor",
  "retainVisibilityForRemovedReviewer",
  "retainVisibilityForRemovedApprover",
] as const satisfies readonly (keyof DocumentPolicy)[];

const RETAIN_VISIBILITY_ROLE_OPTIONS: { field: (typeof RETAIN_VISIBILITY_ROLE_FIELDS)[number]; label: string }[] = [
  { field: "retainVisibilityForRemovedAuthor", label: "Author" },
  { field: "retainVisibilityForRemovedCoAuthor", label: "Co-Author" },
  { field: "retainVisibilityForRemovedReviewer", label: "Reviewer" },
  { field: "retainVisibilityForRemovedApprover", label: "Approver" },
];

const REVISION_SEED_OPTIONS = [
  { value: "0.0.1", get label() { return tr("0.0.1  — three-part (0.0.1 → 0.0.2 … approve → 1.0.0)"); } },
  { value: "0.1", get label() { return tr("0.1  — two-part (0.1 → 0.2 … approve → 1.0)"); } },
];

/** One short grey line; the full explanation sits behind the (i) next to it. */
const Details: React.FC<{ summary: React.ReactNode; children: React.ReactNode }> = ({ summary, children }) => (
  <p className="text-xs leading-5 text-slate-500">
    {summary}{" "}
    <span className="inline-flex align-middle leading-none">
      <Popover content={<div className="space-y-2 text-xs leading-relaxed">{children}</div>} contentClassName="w-96" trigger={<Info className="h-4 w-4" aria-hidden="true" />} triggerClassName="h-4 w-4 rounded-none border-0 bg-transparent p-0 leading-none text-emerald-600 hover:text-emerald-700" triggerAriaLabel={tr("More details")} />
    </span>
  </p>
);

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-3.5">
    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{title}</p>
    {children}
  </div>
);

/** Whole-number input that clamps to [min, max] and falls back when the field is emptied. */
const NumberField: React.FC<{
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  fallback: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ label, hint, value, min, max, fallback, disabled, onChange }) => (
  <div className="min-w-0">
    <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{label}</label>
    <input
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        const parsed = parseInt(e.target.value, 10);
        onChange(Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback);
      }}
      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-50"
    />
    {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
  </div>
);

export const DocumentPropertiesView: React.FC = () => {
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("documents.admin.properties.manage");

  const [documents, setDocuments] = React.useState<DocumentPolicy | null>(null);
  const [original, setOriginal] = React.useState<DocumentPolicy | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [showSaveModal, setShowSaveModal] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = [
    { id: "visibility", label: tr("Visibility"), fields: ["knowledgeVisibilityMode", ...RETAIN_VISIBILITY_ROLE_FIELDS] },
    { id: "numbering", label: tr("Numbering & Effective Date"), fields: [
      "defaultDocumentNameFormatId", "serialNumberDigits", "documentNumberEntryMode", "revisionNumberSeed",
      "effectiveDateBasisTrainingRequired", "effectiveDateOffsetDaysTrainingRequired",
      "effectiveDateBasisTrainingNotRequired", "effectiveDateOffsetDaysTrainingNotRequired",
    ] },
    { id: "workflow", label: tr("Review & Approval Workflow"), fields: ["parallelReviewEnabled", "workflowReminderAfterDays", "workflowEscalationAfterDays"] },
    { id: "review", label: tr("Document Review"), fields: ["periodicReviewReminders"] },
    { id: "duties", label: tr("Duty Reminders"), fields: ["documentDutyReminders"] },
    { id: "storage", label: tr("Storage & Knowledge Base"), fields: ["maxFileSizeMB", "knowledgePortalTopCount", "knowledgePortalViewsWindowDays"] },
  ].map(({ fields, ...tab }) => ({
    ...tab,
    dot: !!documents && !!original && fields.some((field) => JSON.stringify(documents[field]) !== JSON.stringify(original[field])),
    dotLabel: tr("Not saved yet"),
  }));
  const activeTab = tabs.find((item) => item.id === searchParams.get("tab"))?.id ?? "visibility";
  const changeTab = (id: string) => {
    if (id === activeTab) return;
    const next = new URLSearchParams(searchParams);
    if (id === "visibility") next.delete("tab");
    else next.set("tab", id);
    setSearchParams(next, { replace: true });
  };
  const [eligibleFormats, setEligibleFormats] = React.useState<DocumentNameFormatItem[]>([]);
  // The people who receive each duty and when it was last told and is next due: what is saved, so it is read again after a save.
  const [dutyOverview, setDutyOverview] = React.useState<DocumentDutyReminderOverview | null>(null);
  const [dutyOverviewFailed, setDutyOverviewFailed] = React.useState(false);
  const loadDutyOverview = React.useCallback(() => {
    settingsApi.getDocumentDutyReminders().then((overview) => { setDutyOverview(overview); setDutyOverviewFailed(false); }).catch(() => setDutyOverviewFailed(true));
  }, []);

  React.useEffect(() => {
    documentNameFormatApi
      .getFormats()
      .then((items) => setEligibleFormats(items.filter((f) => f.isActive && f.eligibleForDocumentNumber)))
      .catch(() => setEligibleFormats([]));
  }, []);

  const load = React.useCallback(() => {
    setLoading(true);
    setError(false);
    settingsApi
      .getDocumentPropertiesConfig()
      .then((doc) => {
        setDocuments(doc as DocumentPolicy);
        setOriginal(JSON.parse(JSON.stringify(doc)));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    load();
    loadDutyOverview();
  }, [load, loadDutyOverview]);

  const isDirty = JSON.stringify(documents) !== JSON.stringify(original);
  // Leaving with a change that was not saved asks first (the breadcrumb, the links to other pages, the sidebar, a reload).
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Document Properties", "another page");

  const patch = (next: Partial<DocumentPolicy>) =>
    setDocuments((prev) => (prev ? { ...prev, ...next } : prev));

  const save = async () => {
    if (!documents) return;
    setSaving(true);
    try {
      const doc = (await settingsApi.updateDocumentPropertiesConfig(documents)) as DocumentPolicy;
      setDocuments(doc);
      setOriginal(JSON.parse(JSON.stringify(doc)));
      setShowSaveModal(false);
      loadDutyOverview();
      showToast({ type: "success", title: tr("Changes saved"), message: tr("The document properties were updated.") });
    } catch (saveError) {
      setShowSaveModal(false);
      showToast({ type: "error", title: tr("Save failed"), message: getApiErrorMessage(saveError, "Unable to save document properties.") });
    } finally {
      setSaving(false);
    }
  };

  // Document Review: the milestones before the review date (the default ones until the Admin changes them)
  const reminders = documents?.periodicReviewReminders ?? DEFAULT_REVIEW_REMINDERS;
  const setReminders = (next: ReviewReminder[]) => patch({ periodicReviewReminders: next });
  const reminderColumns: DataTableColumn<ReviewReminder>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, index) => index + 1 },
    {
      id: "value",
      header: tr("Before the review date"),
      cell: (r, index) => (
        <input
          type="number"
          aria-label={tr("Before the review date")}
          value={r.value}
          min={1}
          max={r.unit === "MONTHS" ? 36 : 120}
          disabled={!canManage}
          onChange={(e) => setReminders(reminders.map((x, i) => (i === index ? { ...x, value: Math.min(x.unit === "MONTHS" ? 36 : 120, Math.max(1, parseInt(e.target.value, 10) || 1)) } : x)))}
          className="h-9 w-24 rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-500"
        />
      ),
    },
    {
      id: "unit",
      header: tr("Unit"),
      cell: (r, index) => (
        <div className="w-36">
          <Select
            value={r.unit}
            disabled={!canManage}
            onChange={(value) => setReminders(reminders.map((x, i) => (i === index ? { ...x, unit: value as ReviewReminderUnit, value: Math.min(x.value, value === "MONTHS" ? 36 : 120) } : x)))}
            options={[
              { value: "MONTHS", label: tr("Months") },
              { value: "DAYS", label: tr("Days") },
            ]}
            enableSearch={false}
          />
        </div>
      ),
    },
  ];
  const reminderAction: DataTableAction<ReviewReminder> = {
    header: "Action",
    cell: (_r, index) => (
      <button
        type="button"
        aria-label={`${tr("Remove")} ${index + 1}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-red-600"
        onClick={(event) => removeRow(event.currentTarget, () => setReminders(reminders.filter((_x, i) => i !== index)))}
      >
        <IconTrash className="h-4 w-4" />
      </button>
    ),
  };

  return (
    <div className="space-y-4 md:space-y-6 w-full flex-1 flex flex-col">
      <PageHeader
        title={tr("Document Properties")}
        breadcrumbItems={documentProperties(go)}
        actions={
          canManage && documents ? (
            <>
              {activeTab === "review" && reminders.length < 10 && (
                <Button size="sm" variant="default" disabled={saving} className="gap-2" onClick={() => setReminders([...reminders, { value: 1, unit: "DAYS" }])}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {tr("Add Reminder")}
                </Button>
              )}
              <Button size="sm" variant="outline-emerald" disabled={!isDirty || saving || !original} className="gap-2" onClick={() => {
                if (original) setDocuments(JSON.parse(JSON.stringify(original)));
              }}>
                {tr("Reset")}
              </Button>
              <Button size="sm" variant="outline-emerald" disabled={!isDirty || saving} loading={saving} className="gap-2" onClick={() => setShowSaveModal(true)}>
                {tr("Save")}
              </Button>
            </>
          ) : undefined
        }
      />

      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <SectionLoading text="Loading document properties..." />
        </div>
      )}

      {!loading && error && (
        <WarningBanner variant="warning" className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-medium text-amber-800">{tr("Unable to load document properties.")}</p>
          <Button size="sm" variant="outline" onClick={load}>
            {tr("Retry")}
          </Button>
        </WarningBanner>
      )}

      {!loading && !error && documents && (
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <TabNav tabs={tabs} activeTab={activeTab} onChange={changeTab} variant="underline"
            ariaLabel={tr("Document Properties")} tabIdPrefix="document-properties-tab" panelIdPrefix="document-properties-panel" />
          {/* Who can see what: one section, the two settings side by side (one under the other on a narrower screen) */}
          <section role="tabpanel" id="document-properties-panel-visibility" aria-labelledby="document-properties-tab-visibility" hidden={activeTab !== "visibility"} className="p-4 md:p-5">
          <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* 0. Who can see which records -- first, because it changes what every user sees in Document Control */}
          <Group title={tr("Record Visibility")}>
            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-900">{tr("Set per Access Profile")}</p>
              <Details
                summary={<>{tr("A user sees the records where their name is in the flow; what more they see is chosen on their")} <strong>{tr("Access Profile")}</strong>.</>}
              >
                <p>
                  {tr("Each Access Profile has a")} <strong>{tr("Document Control: record visibility")}</strong> {tr("choice: only the records where the person is named, the records of the person's department, or all records. A person with several profiles gets the highest level. People outside the flow still need their own permission to preview files or open the Audit Trail. Change it at")}{" "}
                  <button
                    type="button"
                    onClick={() => go(ROUTES.SECURITY.ACCESS_PROFILES)}
                    className="font-medium text-emerald-700 underline underline-offset-2"
                  >
                    {tr("Security & Authorization &gt; Access Profiles")}
                  </button>
                  .
                </p>
              </Details>
            </div>
          </Group>

          {/* Knowledge Base: who sees which Effective document in the Knowledge explorer (separate from Record Visibility) */}
          <Group title={tr("Knowledge Base Visibility")}>
            <div className="space-y-4">
              <div>
                <Select
                  label={tr("Who can see documents in the Knowledge Base")}
                  disabled={!canManage}
                  value={documents.knowledgeVisibilityMode ?? "OWN_DEPARTMENT"}
                  onChange={(value) => patch({ knowledgeVisibilityMode: String(value) as KnowledgeVisibilityMode })}
                  options={KNOWLEDGE_VISIBILITY_OPTIONS}
                  enableSearch={false}
                />
                <div className="mt-1.5">
                  <Details
                    summary={
                      (documents.knowledgeVisibilityMode ?? "OWN_DEPARTMENT") === "SHARING"
                        ? tr("Closed by default: a user sees a document only when the Head of its Department or Business Unit shared it with them.")
                        : documents.knowledgeVisibilityMode === "OWN_BUSINESS_UNIT"
                          ? tr("A user sees the Effective documents of every Department of their own Business Unit.")
                          : documents.knowledgeVisibilityMode === "ALL"
                            ? tr("A user sees every Effective document of the system.")
                            : tr("A user sees the Effective documents of their own Department.")
                    }
                  >
                    <p>
                      {(documents.knowledgeVisibilityMode ?? "OWN_DEPARTMENT") === "SHARING"
                        ? tr("A user sees an Effective document only when the Head of its Department or Business Unit shared it with them (a folder or a document, right-click > Share), or when they are that Head. A Head can share with people, Positions, other Departments or everyone. The user still needs the Knowledge Base permission. This does not change Document Control.")
                        : tr("Everybody who may see a document already sees it, so there is no Share menu. Switch to Sharing when the Heads are ready to decide who sees what.")}
                    </p>
                  </Details>
                </div>
              </div>
              <Details summary={<>{tr("Whoever holds")} <strong>{tr("View All Documents in the Knowledge Base")}</strong> {tr("sees every Effective document in every mode.")}</>}>
                <p>
                  {tr("Only the")} <strong>{tr("Department Head")}</strong> {tr("named on a Department and the")} <strong>{tr("Head of Unit")}</strong>{" "}
                  {tr("named on a Business Unit (in Dictionaries) may share, and only under Sharing: being named is the whole grant. The person designated as DCO shares any Department through")}{" "}
                  <strong>{tr("Share Knowledge Base of Any Department")}</strong>{tr(", assigned to an Access Profile at")}{" "}
                  <button
                      type="button"
                      onClick={() => go(ROUTES.SECURITY.ACCESS_PROFILES)}
                      className="font-medium text-emerald-700 underline underline-offset-2"
                    >
                      {tr("Security & Authorization > Access Profiles")}
                    </button>
                  {tr(". View All Documents in the Knowledge Base is a Knowledge Base permission of its own and changes nothing in Document Control.")}
                </p>
              </Details>
            </div>
          </Group>
          </div>

          {/* Access kept after a role is removed: part of the same visibility rules */}
            <Group title={tr("Retain visibility for removed participants")}>
              <Details summary={tr("A user removed from a checked role keeps read-only visibility of the Document.")}>
                <p>
                  {tr("When a user is removed from one of these roles on a Document (e.g. via \"Edit Revision for Upgrade\"), they keep read-only visibility of it based on having held that role before. Each role is independent. If none are checked, a removed participant with no other role on the Document loses visibility immediately (default).")}
                </p>
              </Details>
              {(() => {
                const retainDisabled = !canManage;
                const checkedCount = RETAIN_VISIBILITY_ROLE_FIELDS.filter((field) => !!documents[field]).length;
                const allChecked = checkedCount === RETAIN_VISIBILITY_ROLE_FIELDS.length;
                return (
                  <>
                    <Checkbox
                      id="retainVisibilityForRemovedParticipants-all"
                      label={tr("All roles")}
                      disabled={retainDisabled}
                      checked={allChecked}
                      indeterminate={checkedCount > 0 && !allChecked}
                      onChange={(checked) =>
                        patch(Object.fromEntries(RETAIN_VISIBILITY_ROLE_FIELDS.map((field) => [field, checked])))
                      }
                    />
                    <div className="ml-7 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {RETAIN_VISIBILITY_ROLE_OPTIONS.map(({ field, label }) => (
                        <Checkbox
                          key={field}
                          id={field}
                          label={label}
                          disabled={retainDisabled}
                          checked={!!documents[field]}
                          onChange={(checked) => patch({ [field]: checked })}
                        />
                      ))}
                    </div>
                  </>
                );
              })()}
            </Group>
          </div>
          </section>

          {/* 1. How documents are identified and dated */}
          <section role="tabpanel" id="document-properties-panel-numbering" aria-labelledby="document-properties-tab-numbering" hidden={activeTab !== "numbering"} className="p-4 md:p-5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Group title={tr("Document number")}>
                <div>
                  <Select
                    label={tr("Default Document Number Format")}
                    disabled={!canManage}
                    value={(documents.defaultDocumentNameFormatId as string) ?? ""}
                    onChange={(value) => patch({ defaultDocumentNameFormatId: value || null })}
                    options={[
                      { value: "", label: "— None (legacy TYPE.NNNN) —" },
                      ...eligibleFormats.map((f) => ({ value: f.id, raw: true, label: f.name })),
                    ]}
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("Fallback when a Document Type has no format of its own. Only formats composed of Document Type + Serial Number are eligible. Manage the full catalog under Document Name Formats.")}
                  </p>
                </div>
                <NumberField
                  label={tr("Digits of the Serial Number")}
                  hint={tr("Zero-padding width (e.g. 4 → \"0007\"). Applies only to numbers generated after saving; existing numbers are never rewritten.")}
                  value={documents.serialNumberDigits ?? 4}
                  min={1}
                  max={9}
                  fallback={4}
                  disabled={!canManage}
                  onChange={(v) => patch({ serialNumberDigits: v })}
                />
                <div className="space-y-2">
                  <Select
                    label={tr("How the Document Number is given")}
                    value={documents.documentNumberEntryMode ?? "AUTO"}
                    disabled={!canManage}
                    onChange={(value) => patch({ documentNumberEntryMode: String(value) as NumberEntryMode })}
                    options={[
                      { value: "AUTO", label: "Automatic" },
                      { value: "MANUAL", label: "Manual" },
                    ]}
                  />
                  <p className="!mt-1.5 text-xs text-slate-500">
                    {documents.documentNumberEntryMode === "MANUAL"
                      ? tr("The person creating the Document types the number.")
                      : tr("The system generates the number when the Document is first saved.")}
                  </p>
                </div>
                {documents.documentNumberEntryMode === "MANUAL" && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("The number is the Document Type's code, a dot and exactly the digits set above (for example SOP.0008). The screen warns at once when it is already used. It can be changed, with a reason, only while the Document is a Draft with no source file stored.")}
                  </p>
                )}
              </Group>

              <Group title={tr("Revision number")}>
                <div>
                  <Select
                    label={tr("Default Revision Number Format")}
                    disabled={!canManage}
                    value={(documents.revisionNumberSeed as RevisionSeed) ?? "0.0.1"}
                    onChange={(value) => patch({ revisionNumberSeed: value as RevisionSeed })}
                    options={REVISION_SEED_OPTIONS}
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("Starting revision number for newly created documents. Existing documents keep their current numbering.")}
                  </p>
                </div>
              </Group>

              <div className="lg:col-span-2 grid grid-cols-1 gap-4 xl:grid-cols-2">
                <Group title={tr("Effective date — revision with training")}>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Select
                      label={tr("Effective Date is counted from")}
                      disabled={!canManage}
                      value={documents.effectiveDateBasisTrainingRequired ?? documents.effectiveDateBasis ?? "AFTER_TRAINING"}
                      onChange={(value) => patch({ effectiveDateBasisTrainingRequired: String(value) as EffectiveDateBasis })}
                      options={EFFECTIVE_DATE_BASIS_OPTIONS}
                    />
                    <NumberField
                      label={tr("Number of days after that event")}
                      value={documents.effectiveDateOffsetDaysTrainingRequired ?? documents.effectiveDateOffsetDays ?? 0}
                      min={0}
                      max={365}
                      fallback={0}
                      disabled={!canManage}
                      onChange={(v) => patch({ effectiveDateOffsetDaysTrainingRequired: v })}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("Applies to a revision that has training: at least one department of its Distribution List said that training is needed. The Effective Date is the actual training completion date, which Document Control confirms. If the revision has no training completion or no approval record when the DCO publishes, the date falls back to the approval date and then the publish date.")}
                  </p>
                </Group>

                <Group title={tr("Effective date — revision without training")}>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Select
                      label={tr("Effective Date is counted from")}
                      disabled={!canManage}
                      value={documents.effectiveDateBasisTrainingNotRequired ?? "AFTER_APPROVAL"}
                      onChange={(value) => patch({ effectiveDateBasisTrainingNotRequired: String(value) as EffectiveDateBasisNoTraining })}
                      options={EFFECTIVE_DATE_BASIS_NO_TRAINING_OPTIONS}
                    />
                    <NumberField
                      label={tr("Number of days after that event")}
                      value={documents.effectiveDateOffsetDaysTrainingNotRequired ?? 0}
                      min={0}
                      max={365}
                      fallback={0}
                      disabled={!canManage}
                      onChange={(v) => patch({ effectiveDateOffsetDaysTrainingNotRequired: v })}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("Applies to a revision with no training (every department said that no training is needed): there is no training event to count from, so only After Approval or After DCO Publish are offered. The Effective Date is the approval date. If the revision has no approval record when the DCO publishes, the date falls back to the publish date.")}
                  </p>
                </Group>

                {((documents.effectiveDateBasisTrainingRequired ?? documents.effectiveDateBasis ?? "AFTER_TRAINING") !== "AFTER_TRAINING"
                  || (documents.effectiveDateBasisTrainingNotRequired ?? "AFTER_APPROVAL") !== "AFTER_APPROVAL"
                  || (documents.effectiveDateOffsetDaysTrainingRequired ?? documents.effectiveDateOffsetDays ?? 0) !== 0
                  || (documents.effectiveDateOffsetDaysTrainingNotRequired ?? 0) !== 0) && (
                  <div className="col-span-full">
                    <WarningBanner variant="warning" description={tr("These rules differ from the procedure: a revision with training becomes effective on its actual training completion date, and a revision without training on its approval date, with no days added. The change is allowed and is recorded in the Audit Trail.")} />
                  </div>
                )}
                <p className="col-span-full text-xs text-slate-500">
                  {tr("Effective Date = the chosen event + the configured calendar days (0 = the same day). It is fixed when the DCO publishes, using the rule in force for that document at that moment, and the rule used is recorded in the Audit Trail. A date earlier than the publish day means the document is effective from before it was published.")}
                </p>
              </div>
            </div>
          </section>

          {/* 2. Review / approval behaviour */}
          <section role="tabpanel" id="document-properties-panel-workflow" aria-labelledby="document-properties-tab-workflow" hidden={activeTab !== "workflow"} className="p-4 md:p-5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Group title={tr("Review mode")}>
                <Select
                  label={tr("Reviewer order")}
                  disabled={!canManage}
                  value={documents.parallelReviewEnabled ? "PARALLEL" : "SEQUENTIAL"}
                  onChange={(value) => patch({ parallelReviewEnabled: value === "PARALLEL" })}
                  options={[
                    { value: "SEQUENTIAL", label: tr("Sequential (default) — one Reviewer at a time") },
                    { value: "PARALLEL", label: tr("Parallel — any Reviewer, any order") },
                  ]}
                  enableSearch={false}
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  {documents.parallelReviewEnabled
                    ? tr("Parallel: any assigned Reviewer may act in any order; the Revision still moves on only once every Reviewer has reviewed, and a single Reject sends it back to Draft.")
                    : tr("Sequential (default): Reviewers act one at a time, in the order configured on the Revision.")}{" "}
                  {tr("The mode is fixed when a Revision is submitted, so a change only affects Revisions submitted afterwards.")}
                </p>
              </Group>

              <Group title={tr("Reminders & escalation")}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <NumberField
                    label={tr("Remind assignee after (days)")}
                    value={documents.workflowReminderAfterDays ?? 3}
                    min={0}
                    max={365}
                    fallback={3}
                    disabled={!canManage}
                    onChange={(v) => patch({ workflowReminderAfterDays: v })}
                  />
                  <NumberField
                    label={tr("Escalate to Document Control after (days)")}
                    value={documents.workflowEscalationAfterDays ?? 7}
                    min={0}
                    max={365}
                    fallback={7}
                    disabled={!canManage}
                    onChange={(v) => patch({ workflowEscalationAfterDays: v })}
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {tr("A Reviewer/Approver who has not acted after the reminder period is reminded once; after the escalation period Document Control is notified. Use 0 to switch either off.")}
                </p>
              </Group>
            </div>
            <WarningBanner variant="info" className="mt-4">
              {tr("Want to configure a rule that prevents duplicate Reviewers/Approvers (Segregation of Duties)? See at")}{" "}
              <button
                type="button"
                onClick={() => go(ROUTES.SECURITY.SOD)}
                className="font-medium underline underline-offset-2 hover:text-sky-900"
              >
                {tr("Security & Authorization > Segregation of Duties")}
              </button>
              .
            </WarningBanner>
          </section>

          {/* Document Review: the reminders to the Author before the review date */}
          <section role="tabpanel" id="document-properties-panel-review" aria-labelledby="document-properties-tab-review" hidden={activeTab !== "review"} className="p-4 md:p-5">
            <Group title={tr("Reminders before the review date")}>
              <p className="text-xs text-slate-500">
                {tr("The system e-mails the Author (and the Owner) of an Effective document before its review date, at each time below, once for each review date. The Author must complete the review before it expires. The review cycle of each Document Type is set in Document Types.")}
              </p>
              <DataTable
                rows={reminders}
                getRowKey={(_r, index) => index}
                columns={reminderColumns}
                action={canManage ? reminderAction : undefined}
                emptyState={<TableEmptyState title={tr("No reminder before the review date")} description={tr("No reminder is sent before the review date. A document whose date has passed without the review is still reported once.")} />}
              />
            </Group>
          </section>

          {/* Duty reminders: what Document Control has to do again and again (DC-DUTY-REMINDERS-2026-12-01) */}
          <section role="tabpanel" id="document-properties-panel-duties" aria-labelledby="document-properties-tab-duties" hidden={activeTab !== "duties"} className="p-4 md:p-5">
            <div className="space-y-4">
              {dutyOverviewFailed && <WarningBanner variant="warning" description={tr("The people who receive the reminders could not be loaded.")} />}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                {DUTY_CODES.map((code) => {
                  const setting: DutySetting = { ...DEFAULT_DUTIES[code], ...(documents.documentDutyReminders?.[code] ?? {}) };
                  const info = dutyOverview?.duties.find((duty) => duty.code === code);
                  const setDuty = (next: Partial<DutySetting>) =>
                    patch({ documentDutyReminders: { ...(documents.documentDutyReminders ?? {}), [code]: { ...setting, ...next } } });
                  const max = setting.unit === "MONTHS" ? 120 : 3660;
                  return (
                    <Group key={code} title={dutyTitle(code)}>
                      <p className="text-xs leading-5 text-slate-500">{dutyHint(code)}</p>
                      <Checkbox id={`duty-${code}-enabled`} label={tr("Send this reminder")} disabled={!canManage} checked={setting.enabled} onChange={(checked) => setDuty({ enabled: checked })} />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <NumberField label={tr("Every")} value={setting.value} min={1} max={max} fallback={DEFAULT_DUTIES[code].value} disabled={!canManage || !setting.enabled} onChange={(value) => setDuty({ value })} />
                        <Select
                          label={tr("Unit")}
                          value={setting.unit}
                          disabled={!canManage || !setting.enabled}
                          onChange={(value) => { const unit = value as ReviewReminderUnit; setDuty({ unit, value: Math.min(setting.value, unit === "MONTHS" ? 120 : 3660) }); }}
                          options={[{ value: "MONTHS", label: tr("Months") }, { value: "DAYS", label: tr("Days") }]}
                          enableSearch={false}
                        />
                      </div>
                      {code === "REVIEW_PLAN" && (
                        <NumberField label={tr("List the documents due within (months)")} value={setting.lookaheadMonths ?? 3} min={1} max={24} fallback={3} disabled={!canManage || !setting.enabled}
                          hint={tr("Usually 3 months.")} onChange={(lookaheadMonths) => setDuty({ lookaheadMonths })} />
                      )}
                      {info && (
                        <p className="text-xs text-slate-500">
                          {tr("Last notice")}: {info.lastSentOn ? displayDate(info.lastSentOn) : tr("none yet")}
                          {" · "}
                          {tr("Next notice")}: {info.nextDueOn ? displayDate(info.nextDueOn) : tr("switched off")}
                          {" "}<span className="text-slate-400">({tr("as saved")})</span>
                        </p>
                      )}
                      <div>
                        <p className="mb-1.5 text-xs font-medium text-slate-700">{tr("Who receives it")}{info ? ` (${info.recipients.length})` : ""}</p>
                        {info && info.recipients.length === 0 ? (
                          <WarningBanner variant="warning" description={tr("Nobody holds the permission to receive this reminder. Give the Document Control workspace permission to an Access Profile.")} />
                        ) : (
                          <ul className="flex flex-wrap gap-1.5" aria-label={tr("Who receives it")}>
                            {(info?.recipients ?? []).map((person) => (
                              <li key={`${person.employeeCode ?? ""}${person.fullName}`} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                                {person.fullName}{person.department ? ` · ${person.department}` : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </Group>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Files and what readers see */}
          <section role="tabpanel" id="document-properties-panel-storage" aria-labelledby="document-properties-tab-storage" hidden={activeTab !== "storage"} className="p-4 md:p-5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Group title={tr("Uploads")}>
                <NumberField
                  label={tr("Max File Size (MB)")}
                  // Same default (25) and 1-100 range the backend applies when the value is missing or out of range.
                  hint={tr("Maximum file size for document uploads.")}
                  value={documents.maxFileSizeMB ?? 25}
                  min={1}
                  max={100}
                  fallback={25}
                  disabled={!canManage}
                  onChange={(v) => patch({ maxFileSizeMB: v })}
                />
              </Group>

              <Group title={tr("Knowledge Base portal")}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <NumberField
                    label={tr("Documents listed per card")}
                    value={documents.knowledgePortalTopCount ?? 5}
                    min={1}
                    max={20}
                    fallback={5}
                    disabled={!canManage}
                    onChange={(v) => patch({ knowledgePortalTopCount: v })}
                  />
                  <NumberField
                    label={tr("Most Viewed window (days)")}
                    value={documents.knowledgePortalViewsWindowDays ?? 30}
                    min={1}
                    max={365}
                    fallback={30}
                    disabled={!canManage}
                    onChange={(v) => patch({ knowledgePortalViewsWindowDays: v })}
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {tr("Featured, Most Useful and Most Viewed are computed from recorded views, \"helpful\" votes and featured documents. These values only change how many are shown and how far back views count.")}
                </p>
              </Group>
            </div>
          </section>
        </div>
      )}

      <AlertModal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        onConfirm={save}
        type="confirm"
        title={tr("Save Document Properties?")}
        description={
          <p className="text-sm text-slate-600">
            {tr("You are about to save changes to Document Properties. This action will be recorded in the Audit Trail.")}
          </p>
        }
        confirmText="Save"
        cancelText="Cancel"
        isLoading={saving}
      />
      {leaveModal}
    </div>
  );
};
