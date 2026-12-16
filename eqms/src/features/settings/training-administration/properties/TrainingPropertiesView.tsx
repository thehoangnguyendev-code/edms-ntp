import { tr as __ariaTr } from "@/i18n";
import React from "react";
import { useEntityChanged } from "@/hooks/useEntityChanged";
import { useSearchParams } from "react-router-dom";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { Archive, BellRing, CalendarClock, FileText, GraduationCap, NotebookPen, RotateCcw, Send, Timer, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { IconArrowUp } from "@tabler/icons-react";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Button } from "@/components/ui/button/Button";
import { TrainingNumberCountersPanel } from "./TrainingNumberCountersPanel";
import { FormSection } from "@/components/ui/form/FormSection";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { Switch } from "@/components/ui/switch/Switch";
import { Select } from "@/components/ui/select/Select";
import { MultiSelect } from "@/components/ui/select/MultiSelect";
import { metadataApi } from "@/api/metadata";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { trainingProperties } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { trainingError, trainingSettingsApi, type TrainingSettings } from "@/api/trainingActivities";
import { tr, trFormat } from "@/i18n";
import { dictionaryApi } from "@/api/dictionary";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

/** The allowed range of every number of this screen (the server refuses the same). */
const NUMBER_RANGES = {
  passPercent: [1, 100],
  retrainingLimit: [0, 10],
  resultsDueDays: [1, 60],
  documentTrainingDaysDefault: [1, 365],
  annualRequirementDueMonth: [1, 12],
  annualRequirementDueDay: [1, 31],
  absenceRetrainMonths: [1, 60],
  initialTrainingDays: [1, 730],
  selfReadingReminderFirstDays: [1, 30],
  selfReadingReminderSecondDays: [1, 30],
  makeupReminderDays: [1, 365],
  reviewReadyReminderDays: [1, 60],
  reviewOpenReminderDays: [1, 365],
  retentionYearsAfterLeaving: [10, 100],
  recordPrintReminderMonth: [1, 12],
} as const satisfies Partial<Record<keyof TrainingSettings, readonly [number, number]>>;

/** Why a number cannot be saved, or "" when it can. A setting the server did not send is not judged. */
const numberProblem = (value: number | undefined, [min, max]: readonly [number, number]) =>
  value === undefined || (Number.isInteger(value) && value >= min && value <= max) ? "" : trFormat("Enter a whole number from {min} to {max}.", { min, max });

/** Whole-number input. What is typed is kept: a value out of range or not whole is said under the field, never changed silently (owner 2026-12-16). */
const NumberField: React.FC<{
  label: string;
  hint?: string;
  value: number;
  name: keyof typeof NUMBER_RANGES;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ label, hint, value, name, disabled, onChange }) => {
  const problem = numberProblem(value, NUMBER_RANGES[name]);
  return (
    <div className="min-w-0">
      <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{label}</label>
      <input
        type="number"
        min={NUMBER_RANGES[name][0]}
        max={NUMBER_RANGES[name][1]}
        disabled={disabled}
        aria-invalid={Boolean(problem)}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.value.trim() === "" ? Number.NaN : Number(e.target.value))}
        className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-50 aria-[invalid=true]:border-red-500"
      />
      {problem && <p className="mt-1.5 text-xs text-red-600" role="alert">{problem}</p>}
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
};

/**
 * The settings are one record saved together, but they govern different things, so each tab holds one subject and says in a sentence what it governs and where it is used.
 * "Save Changes" saves the changes of every tab.
 */
const SETTING_TABS = [
  { id: "assessment", label: "Assessment", get about() { return tr("How a test is marked, and by when the trainer must finish the training, which sends the results to QA. It is used when the trainer records the results of a training."); } },
  { id: "documents", get label() { return tr("Document Training"); }, get about() { return tr("How training on a new or revised document is organised. A document that requires training always goes through Training Management; this is used when it is created in Document Control."); } },
  { id: "annual", get label() { return tr("Annual & Retraining"); }, get about() { return tr("When the annual requirement is due, when a person who was away is retrained, and how long a person counts as a new employee. It is used by the training requirements, the training reviews and Training Compliance."); } },
  { id: "reminders", label: "Reminders", get about() { return tr("When a person who has not signed a self-reading is reminded before the due date, and when the person who must close a training review, and the person who opened it, are reminded (once a week)."); } },
  { id: "files", get label() { return tr("File Names"); }, get about() { return tr("The name of the file a person downloads for each form (APD.0011, 0014, 0024, 0108, 0117, 0118). Write the name with variables in braces; the example shows the result. It is used every time a form is downloaded as Word or PDF."); } },
  { id: "retention", get label() { return tr("Records Retention"); }, get about() { return tr("How long training records are kept. It is used when the records of a person who left are archived."); } },
] as const;

const SAMPLE: Record<string, string> = { EMPLOYEE_CODE: "NT-0123", EMPLOYEE_NAME: "Nguyen-Van-An", DEPARTMENT: "Quality-Control", TRAINING_NUMBER: "TRN-QC-26-045", SESSION_NO: "01", MATRIX_CODE: "TM-QC", VERSION: "3", ISSUE_NO: "2", REQUEST_NO: "TR-QC-26-001", YEAR: "2026", DATE: "20261101" };

/** The example while the pattern is typed (the server gives the exact one when it is saved): the same variables, with sample values. */
export const previewFileName = (form: { form: string; defaultPattern: string }, pattern: string) => {
  const code = `${form.form.replace(".BATCH", "")}.02`;
  const make = (text: string) => text.replace(/\{([A-Z_]+)\}/g, (_m, name: string) => (name === "FILE_CODE" ? code : (SAMPLE[name] ?? ""))).replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").replace(/^[-_.]+|[-_.]+$/g, "");
  return `${make(pattern) || make(form.defaultPattern)}${form.form.endsWith("BATCH") ? ".zip" : ".pdf"}`;
};

/** A pattern that the server would refuse, said before saving. */
export const fileNameProblem = (f: { pattern: string; variables: { name: string }[] }) => {
  const p = f.pattern.trim();
  if (!p) return "";
  if (/[\\/:*?"<>|]/.test(p)) return "A file name cannot hold \\ / : * ? \" < > |";
  const used = [...p.matchAll(/\{([A-Z_]+)\}/g)].map((m) => m[1]);
  const unknown = used.find((n) => !f.variables.some((v) => v.name === n));
  if (unknown) return `{${unknown}} is not a variable of this form`;
  if (used.length === 0) return "The pattern needs at least one variable, otherwise every file has the same name";
  if (/[{}]/.test(p.replace(/\{[A-Z_]+\}/g, ""))) return "A brace is not closed";
  return "";
};

/** Settings are version-checked and changes are recorded in the Audit Trail. */
export const TrainingPropertiesView: React.FC = () => {
  const { showToast } = useToast();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("training.settings.manage");

  const [params, setParams] = useSearchParams();
  const [settings, setSettings] = React.useState<TrainingSettings | null>(null);
  const [original, setOriginal] = React.useState<TrainingSettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [showSaveModal, setShowSaveModal] = React.useState(false);
  const [raiseRequest, setRaiseRequest] = React.useState(0);
  const [saving, setSaving] = React.useState(false);

  // The fields each tab holds, so a tab with a change that is not saved yet shows the amber dot (same as the Configuration pages).
  const TAB_FIELDS: Record<string, (keyof TrainingSettings)[]> = {
    assessment: ["passPercent", "retrainingLimit", "resultsDueDays", "resultsDueDayType"],
    documents: ["documentTrainingDaysDefault", "trainingNumberEntryMode", "hrDepartmentId", "qaDepartmentId", "warnScheduledAfterDue", "venueContacts"],
    annual: ["annualRequirementDueMonth", "annualRequirementDueDay", "absenceRetrainMonths", "initialTrainingDays"],
    reminders: ["selfReadingReminderFirstDays", "selfReadingReminderSecondDays", "makeupReminderDays", "reviewReadyReminderDays", "reviewOpenReminderDays"],
    files: ["downloadFileNames"],
    retention: ["retentionYearsAfterLeaving", "recordPrintReminderMonth", "recordEmailToHead"],
  };
  const tabChanged = (id: string) => Boolean(settings && original && (TAB_FIELDS[id] ?? []).some((key) => JSON.stringify(settings[key]) !== JSON.stringify(original[key])));
  const tabs: TabItem[] = [
    ...SETTING_TABS.map(({ id, label }) => ({ id, label, dot: tabChanged(id), dotLabel: tr("Not saved yet") })),
    // Not a setting: the counters of the Training Numbers are raised on their own, not saved with the settings.
    { id: "numbers", label: tr("Number Counters") },
  ];
  const requested = params.get("tab");
  const tab = tabs.some((x) => x.id === requested) ? (requested as string) : SETTING_TABS[0].id;
  const changeTab = (id: string) => setParams(id === SETTING_TABS[0].id ? {} : { tab: id }, { replace: true });
  const settingTab = SETTING_TABS.find((x) => x.id === tab);


  const load = React.useCallback(() => {
    setLoading(true);
    setError(false);
    trainingSettingsApi
      .get()
      .then((data) => {
        setSettings(data);
        setOriginal(JSON.parse(JSON.stringify(data)));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const isDirty = JSON.stringify(settings) !== JSON.stringify(original);
  // Leaving with a change that was not saved asks first (the breadcrumb, the sidebar, a reload).
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Training Properties", "another page");
  const hasFileNameProblem = Boolean(settings?.downloadFileNames.some((f) => fileNameProblem(f)));
  const hasNumberProblem = Boolean(settings && (Object.keys(NUMBER_RANGES) as (keyof typeof NUMBER_RANGES)[]).some((key) => numberProblem(settings[key], NUMBER_RANGES[key])));
  // A change made by someone else refreshes the values, but never over what the person is typing.
  const unsaved = React.useRef(false);
  unsaved.current = isDirty;
  useEntityChanged(["TRAINING"], () => {
    if (unsaved.current) return;
    trainingSettingsApi.get().then((data) => { setSettings(data); setOriginal(JSON.parse(JSON.stringify(data))); }).catch(() => undefined);
  });

  // the active departments: the choices of the departments that teach the initial training
  const [departments, setDepartments] = React.useState<{ id: string; name: string }[]>([]);
  React.useEffect(() => {
    dictionaryApi.getDepartments().then((rows) => setDepartments(rows.filter((d) => d.isActive).map((d) => ({ id: d.id, name: d.name })))).catch(() => setDepartments([]));
  }, []);

  // people found by the search of the room preparers: kept so that a chosen one has a name before the settings are saved
  const found = React.useRef(new Map<string, { id: string; fullName: string; employeeCode: string }>());
  const personOption = (p: { id: string; fullName: string; employeeCode: string }) => ({ value: p.id, label: p.employeeCode ? `${p.fullName} (${p.employeeCode})` : p.fullName });
  const searchPeople = React.useCallback(async (search: string) => {
    const page = await metadataApi.getUsersLookupPaged({ page: 1, limit: 20, search });
    return page.data.map((u) => {
      const person = { id: String(u.id), fullName: u.fullName, employeeCode: u.employeeCode ?? "" };
      found.current.set(person.id, person);
      return personOption(person);
    });
  }, []);

  const patch = (next: Partial<TrainingSettings>) =>
    setSettings((prev) => (prev ? { ...prev, ...next } : prev));

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const saved = await trainingSettingsApi.update({
        passPercent: settings.passPercent,
        retrainingLimit: settings.retrainingLimit,
        documentTrainingDaysDefault: settings.documentTrainingDaysDefault,
        annualRequirementDueMonth: settings.annualRequirementDueMonth,
        annualRequirementDueDay: settings.annualRequirementDueDay,
        absenceRetrainMonths: settings.absenceRetrainMonths,
        retentionYearsAfterLeaving: settings.retentionYearsAfterLeaving,
        reviewReadyReminderDays: settings.reviewReadyReminderDays,
        reviewOpenReminderDays: settings.reviewOpenReminderDays,
        resultsDueDays: settings.resultsDueDays,
        resultsDueDayType: settings.resultsDueDayType,
        initialTrainingDays: settings.initialTrainingDays,
        warnScheduledAfterDue: settings.warnScheduledAfterDue,
        selfReadingReminderFirstDays: settings.selfReadingReminderFirstDays,
        selfReadingReminderSecondDays: settings.selfReadingReminderSecondDays,
        makeupReminderDays: settings.makeupReminderDays,
        trainingNumberEntryMode: settings.trainingNumberEntryMode,
        hrDepartmentId: settings.hrDepartmentId ?? null,
        qaDepartmentId: settings.qaDepartmentId ?? null,
        unitDepartmentsSent: true,
        recordPrintReminderMonth: settings.recordPrintReminderMonth,
        recordEmailToHead: settings.recordEmailToHead,
        venueContactUserIds: (settings.venueContacts ?? []).map((c) => c.id),
        // only the forms whose pattern was changed are sent; the default pattern is sent as empty (the default is then used)
        downloadFileNames: Object.fromEntries(settings.downloadFileNames.filter((f) => f.pattern !== original?.downloadFileNames.find((o) => o.form === f.form)?.pattern).map((f) => [f.form, f.pattern === f.defaultPattern ? "" : f.pattern])),
        version: settings.version,
      });
      setSettings(saved);
      setOriginal(JSON.parse(JSON.stringify(saved)));
      setShowSaveModal(false);
      showToast({ type: "success", title: tr("Changes saved"), message: tr("The training properties were updated.") });
    } catch (saveError) {
      setShowSaveModal(false);
      showToast({ type: "error", title: tr("Save failed"), message: trainingError(saveError) });
    } finally {
      setSaving(false);
    }
  };

  const panels: Record<string, React.ReactNode> = settings ? {
    assessment: (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <FormSection title={tr("Pass Mark")} icon={<GraduationCap className="h-4 w-4" />} className="h-full">
          <NumberField
            name="passPercent"
            label={tr("Pass mark (%)")}
            hint={tr("A trainee passes a test with at least this percentage. The system computes the result.")}
            value={settings.passPercent}
            disabled={!canManage}
            onChange={(v) => patch({ passPercent: v })}
          />
        </FormSection>
        <FormSection title={tr("Retraining")} icon={<GraduationCap className="h-4 w-4" />} className="h-full">
          <NumberField
            name="retrainingLimit"
            label={tr("Retrainings before the head is told")}
            hint={tr("When a person fails more often than this, the head of the department and the head of QA are told. Nothing is blocked.")}
            value={settings.retrainingLimit ?? 2}
            disabled={!canManage}
            onChange={(v) => patch({ retrainingLimit: v })}
          />
        </FormSection>
        <FormSection title={tr("Results to QA")} icon={<NotebookPen className="h-4 w-4" />} className="h-full">
          <NumberField
            name="resultsDueDays"
            label={tr("Days to finish the training and send the results to QA")}
            hint={tr("The results go to QA within this many working days of the training. Finish Training sends them at once; the trainer is reminded on the last day, then every week while late.")}
            value={settings.resultsDueDays}
            disabled={!canManage}
            onChange={(v) => patch({ resultsDueDays: v })}
          />
          <div className="mt-4 min-w-0">
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Which days are counted")}</label>
            <Select
              value={settings.resultsDueDayType}
              enableSearch={false}
              disabled={!canManage}
              onChange={(v) => patch({ resultsDueDayType: v as TrainingSettings["resultsDueDayType"] })}
              options={[
                { label: tr("Working days: Monday to Friday"), value: "WORKING_MON_FRI" },
                { label: tr("Working days: Monday to Saturday"), value: "WORKING_MON_SAT" },
                { label: tr("Every day (calendar days)"), value: "CALENDAR" },
              ]}
            />
            <p className="mt-1.5 text-xs text-slate-500">{tr("The public holidays are not known to the system: a holiday counts as a working day.")}</p>
          </div>
        </FormSection>
      </div>
    ),
    documents: (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <FormSection title={tr("Training Period")} icon={<Timer className="h-4 w-4" />} className="h-full">
          <NumberField
            name="documentTrainingDaysDefault"
            label={tr("Days to train on a new document")}
            hint={tr("Default Training Period (days) proposed for a document that requires training.")}
            value={settings.documentTrainingDaysDefault}
            disabled={!canManage}
            onChange={(v) => patch({ documentTrainingDaysDefault: v })}
          />
        </FormSection>
        <FormSection title={tr("Training Number")} icon={<FileText className="h-4 w-4" />} className="h-full">
          <div className="space-y-2">
            <Select
              label={tr("How the Training Number is given")}
              value={settings.trainingNumberEntryMode ?? "AUTO"}
              disabled={!canManage}
              onChange={(value) => patch({ trainingNumberEntryMode: value === "MANUAL" ? "MANUAL" : "AUTO" })}
              options={[
                { value: "AUTO", label: "Automatic" },
                { value: "MANUAL", label: "Manual" },
              ]}
            />
            <p className="!mt-1.5 text-xs text-slate-500">
              {settings.trainingNumberEntryMode === "MANUAL"
                ? tr("The person creating the document types the number.")
                : tr("The system issues the number when Requires Training is saved.")}
            </p>
          </div>
          {settings.trainingNumberEntryMode === "MANUAL" && (
            <p className="mt-1.5 text-xs text-slate-500">
              {tr("The number is typed as TRN/<department code>/<YY>-<NNN>. The screen warns at once when it is already used, and warns (without refusing) when the year is not the current one. It can be changed, with a reason, until the training opens. A training created without that screen (for example by upgrading a revision) still gets a number from the system, which can then be changed the same way.")}
            </p>
          )}
        </FormSection>
        <FormSection title={tr("Initial Training Units")} icon={<GraduationCap className="h-4 w-4" />} className="h-full">
          <div className="space-y-3">
            <Select
              label={tr("Department that teaches the company rules and safety (HR)")}
              value={settings.hrDepartmentId ?? ""}
              disabled={!canManage}
              onChange={(value) => patch({ hrDepartmentId: value || null })}
              options={[{ value: "", label: tr("Not set") }, ...departments.map((d) => ({ value: d.id, raw: true, label: d.name }))]}
            />
            <Select
              label={tr("Department that teaches the general principles of GMP (QA)")}
              value={settings.qaDepartmentId ?? ""}
              disabled={!canManage}
              onChange={(value) => patch({ qaDepartmentId: value || null })}
              options={[{ value: "", label: tr("Not set") }, ...departments.map((d) => ({ value: d.id, raw: true, label: d.name }))]}
            />
            <p className="text-xs text-slate-500">{tr("The training unit of a topic is set in the Training Matrix. A new initial class gets one session for each unit, and the trainer is chosen from the department of the unit.")}</p>
          </div>
        </FormSection>
        <FormSection title={tr("Training Room Preparation")} icon={<Send className="h-4 w-4" />} className="h-full">
          <div className="space-y-3">
            <MultiSelect
              label={tr("People who prepare the training room")}
              value={(settings.venueContacts ?? []).map((c) => c.id)}
              disabled={!canManage}
              placeholder={tr("Not set")}
              searchPlaceholder={tr("Search a name or an employee code…")}
              options={(settings.venueContacts ?? []).map(personOption)}
              onSearch={searchPeople}
              onChange={(values) => patch({ venueContacts: values.map(String).map((id) => settings.venueContacts?.find((c) => c.id === id) ?? found.current.get(id) ?? { id, fullName: id, employeeCode: "" }) })}
            />
            <p className="text-xs text-slate-500">{tr("They get an e-mail when a training with a session held on site is notified, and again when its day or place changes or the room is no longer needed. Nobody chosen: no e-mail is sent.")}</p>
          </div>
        </FormSection>
        <FormSection title={tr("Scheduling")} icon={<CalendarClock className="h-4 w-4" />} className="h-full">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{tr("Warn when a session is scheduled after the due date")}</p>
              <p className="mt-1 text-xs text-slate-500">
                <strong>{settings.warnScheduledAfterDue ? "On." : "Off."}</strong>{" "}
                {tr("The session can still be saved; the activity shows that the day is after the due date.")}
              </p>
            </div>
            <Switch
              checked={settings.warnScheduledAfterDue}
              disabled={!canManage}
              aria-label={tr("Warn when a session is scheduled after the due date")}
              onChange={(checked) => patch({ warnScheduledAfterDue: checked })}
            />
          </div>
        </FormSection>
      </div>
    ),
    annual: (
      <div className="space-y-4">
      <FormSection title={tr("Annual Requirement & Retraining")} icon={<CalendarClock className="h-4 w-4" />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField
            name="annualRequirementDueMonth"
            label={tr("Due month")}
            hint={tr("Month (1 to 12) by which the annual requirement is due.")}
            value={settings.annualRequirementDueMonth}
            disabled={!canManage}
            onChange={(v) => patch({ annualRequirementDueMonth: v })}
          />
          <NumberField
            name="annualRequirementDueDay"
            label={tr("Due day")}
            hint={tr("Day of that month.")}
            value={settings.annualRequirementDueDay}
            disabled={!canManage}
            onChange={(v) => patch({ annualRequirementDueDay: v })}
          />
          <NumberField
            name="absenceRetrainMonths"
            label={tr("Absence limit (months)")}
            hint={tr("After a longer absence a person is retrained. A training review for a return after an absence is opened only for an absence longer than this.")}
            value={settings.absenceRetrainMonths}
            disabled={!canManage}
            onChange={(v) => patch({ absenceRetrainMonths: v })}
          />
        </div>
      </FormSection>
      <FormSection title={tr("New Employees")} icon={<UserPlus className="h-4 w-4" />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField
            name="initialTrainingDays"
            label={tr("Days a person counts as a new employee")}
            hint={tr("A person who started within this number of days shows the label New employee in Training Compliance, Initial Training. The start is the start date of the person, or the day the account was created.")}
            value={settings.initialTrainingDays}
            disabled={!canManage}
            onChange={(v) => patch({ initialTrainingDays: v })}
          />
        </div>
      </FormSection>
      </div>
    ),
    reminders: (
      <div className="space-y-4">
      <FormSection title={tr("Self-reading Reminders")} icon={<BellRing className="h-4 w-4" />}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <NumberField
            name="selfReadingReminderFirstDays"
            label={tr("First reminder: days before the due date")}
            hint={tr("Every invited person who has not read and signed a self-reading receives an e-mail and a notice this many days before the due date of the training. Must be more than the second reminder.")}
            value={settings.selfReadingReminderFirstDays}
            disabled={!canManage}
            onChange={(v) => patch({ selfReadingReminderFirstDays: v })}
          />
          <NumberField
            name="selfReadingReminderSecondDays"
            label={tr("Second reminder: days before the due date")}
            hint={tr("The same reminder once more, closer to the due date. The trainer can also remind one person at any time with Send Reminder in the Reading step.")}
            value={settings.selfReadingReminderSecondDays}
            disabled={!canManage}
            onChange={(v) => patch({ selfReadingReminderSecondDays: v })}
          />
          <NumberField
            name="makeupReminderDays"
            label={tr("Make-up reminder: days after the due date")}
            hint={tr("This many days after the due date of a training, and every week after, the organizer is told of each person still absent whom no supplementary training lists. People who left the company or are suspended are not chased.")}
            value={settings.makeupReminderDays}
            disabled={!canManage}
            onChange={(v) => patch({ makeupReminderDays: v })}
          />
        </div>
      </FormSection>
      <FormSection title={tr("Training Review Reminders")} icon={<BellRing className="h-4 w-4" />}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <NumberField
            name="reviewReadyReminderDays"
            label={tr("Days before a review ready to close is reminded")}
            hint={tr("Every item is settled and the person chosen to close it has not signed. The reminder goes to that person every week.")}
            value={settings.reviewReadyReminderDays}
            disabled={!canManage}
            onChange={(v) => patch({ reviewReadyReminderDays: v })}
          />
          <NumberField
            name="reviewOpenReminderDays"
            label={tr("Days before a review with items to do is reminded")}
            hint={tr("The person who opened the review is reminded every week.")}
            value={settings.reviewOpenReminderDays}
            disabled={!canManage}
            onChange={(v) => patch({ reviewOpenReminderDays: v })}
          />
        </div>
      </FormSection>
      </div>
    ),
    files: (
      <div className="space-y-4">
        {settings.downloadFileNames.map((f) => (
          <FormSection key={f.form} title={f.label} icon={<FileText className="h-4 w-4" />}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-end">
              <div className="min-w-0">
                <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5" htmlFor={`file-name-${f.form}`}>{tr("File name pattern")}</label>
                <input
                  id={`file-name-${f.form}`}
                  type="text"
                  maxLength={200}
                  disabled={!canManage}
                  value={f.pattern}
                  onChange={(e) => patch({ downloadFileNames: settings.downloadFileNames.map((x) => (x.form === f.form ? { ...x, pattern: e.target.value, example: previewFileName(x, e.target.value) } : x)) })}
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-50"
                />
              </div>
              {canManage && (
                <Button size="sm" variant="outline-emerald" disabled={f.pattern === f.defaultPattern} onClick={() => patch({ downloadFileNames: settings.downloadFileNames.map((x) => (x.form === f.form ? { ...x, pattern: x.defaultPattern, example: previewFileName(x, x.defaultPattern) } : x)) })}>
                   {tr("Default")}
                </Button>
              )}
            </div>
                  <p className="mt-1.5 text-xs text-slate-500">{tr("Example:")} <span className="font-mono text-slate-800" data-testid={`file-name-example-${f.form}`}>{f.example}</span></p>
            <p className="mt-1.5 text-xs text-slate-500">
                  {tr("Variables:")}{" "}
              {f.variables.map((v) => (
                <span key={v.name} title={v.meaning} className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">{`{${v.name}}`}</span>
              ))}
            </p>
            {fileNameProblem(f) && <p className="mt-1 text-xs text-red-600" role="alert">{fileNameProblem(f)}</p>}
          </FormSection>
        ))}
        <p className="text-xs text-slate-500">{tr("Accents are taken out, a blank becomes \"-\", and the characters \\ / : * ? \" &lt; &gt; | never appear in a name. A name is at most 120 characters. An empty pattern brings back the default.")}</p>
      </div>
    ),
    retention: (
      <div className="space-y-4">
      <FormSection title={tr("Records Retention")} icon={<Archive className="h-4 w-4" />}>
        <NumberField
            name="retentionYearsAfterLeaving"
          label={tr("Years to keep records after the employee leaves")}
          hint={tr("Training records are kept at least 10 years after the employee leaves.")}
          value={settings.retentionYearsAfterLeaving}
          disabled={!canManage}
          onChange={(v) => patch({ retentionYearsAfterLeaving: v })}
        />
      </FormSection>
      <FormSection title={tr("Personal Training Records")} icon={<Archive className="h-4 w-4" />}>
        <div className="space-y-4">
          <NumberField
            name="recordPrintReminderMonth"
            label={tr("Month to print the records")}
            hint={tr("Month (1 to 12) in which QA is told which personal training records were not printed this year.")}
            value={settings.recordPrintReminderMonth}
            disabled={!canManage}
            onChange={(v) => patch({ recordPrintReminderMonth: v })}
          />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{tr("Send a changed record to the head of the unit")}</p>
              <p className="mt-1 text-xs text-slate-500">
                <strong>{settings.recordEmailToHead ? tr("On.") : tr("Off.")}</strong>{" "}
                {tr("Each morning, the personal training record of a person whose training changed is e-mailed as a file to the head of the department.")}
              </p>
            </div>
            <Switch
              checked={settings.recordEmailToHead}
              disabled={!canManage}
              aria-label={tr("Send a changed record to the head of the unit")}
              onChange={(checked) => patch({ recordEmailToHead: checked })}
            />
          </div>
        </div>
      </FormSection>
      </div>
    ),
  } : {};

  return (
    <div className="space-y-4 md:space-y-6 w-full flex-1 flex flex-col">
      <PageHeader
        title={tr("Training Properties")}
        breadcrumbItems={trainingProperties(go)}
        actions={
          tab === "numbers" && canManage ? (
            <Button size="sm" onClick={() => setRaiseRequest((n) => n + 1)}>
              <IconArrowUp className="mr-1 h-4 w-4" /> {tr("Raise Counter")}
            </Button>
          ) : settingTab && canManage && settings ? (
            <Button size="sm" variant="outline-emerald" disabled={!isDirty || saving || hasFileNameProblem || hasNumberProblem} onClick={() => setShowSaveModal(true)}>
              {tr("Save")}
            </Button>
          ) : undefined
        }
      />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav tabs={tabs} activeTab={tab} onChange={changeTab} variant="underline" ariaLabel={__ariaTr("Training properties")} tabIdPrefix="training-properties-tab" panelIdPrefix="training-properties-panel" />
        <div className="p-4 md:p-5">
          <div id={`training-properties-panel-${tab}`} role="tabpanel" aria-labelledby={`training-properties-tab-${tab}`} className="min-w-0">
        {settingTab && (
          <>
            {loading && (
              <SectionLoading text="Loading training properties..." />
            )}
            {!loading && error && (
              <WarningBanner variant="warning" className="flex flex-col items-center gap-3 text-center">
                <p className="text-sm font-medium text-amber-800">{tr("Unable to load training properties.")}</p>
                <Button size="sm" variant="outline" onClick={load}>
                  {tr("Retry")}
                </Button>
              </WarningBanner>
            )}
            {!loading && !error && settings && (
              <div className="space-y-4">
                <p className="text-sm text-slate-600">{tr(settingTab.about)} {tr("Changes made in any tab are saved together with Save.")}</p>
                {panels[settingTab.id]}
              </div>
            )}
          </>
        )}
        {tab === "numbers" && <TrainingNumberCountersPanel canManage={canManage} raiseRequest={raiseRequest} />}
          </div>
        </div>
      </div>

      <AlertModal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        onConfirm={() => { void save(); }}
        type="confirm"
        title={tr("Save Training Properties?")}
        description={tr("You are about to save changes to Training Properties. The previous and new values will be recorded in the Audit Trail.")}
        confirmText="Save"
        cancelText="Cancel"
        isLoading={saving}
      />
      {leaveModal}
    </div>
  );
};
