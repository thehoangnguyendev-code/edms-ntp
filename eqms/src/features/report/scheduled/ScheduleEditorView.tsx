import { navigateBack } from "@/lib/navigation/backNavigation";
import { useViewState } from "@/hooks/useViewState";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useFormDirty } from "@/hooks/useFormDirty";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button/Button";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Select } from "@/components/ui/select";
import { FormField, Input, Textarea } from "@/components/ui/form/responsiveForm";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { ScheduleRecipientsField } from "@/features/report/scheduled/ScheduleRecipientsField";
import { ScheduleFrequencyField } from "@/features/report/scheduled/ScheduleFrequencyField";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { reportBreadcrumbs } from "@/features/report/shared/reportBreadcrumbs";
import { ReportLookup } from "@/features/report/templates/ReportLookup";
import {
  reportsApi,
  type ReportFormat,
  type ReportScheduleDetail,
} from "@/api/reports";
import { reportError, type ReportTemplate } from "@/api/reportTemplates";
import { tr, getCatalogLanguage } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const blank = (): ReportScheduleDetail => ({
  id: "",
  version: 1,
  name: "",
  definitionCode: "",
  cronExpression: "0 0 8 * * MON-FRI",
  format: "PDF",
  recipientUserIds: [],
  parameters: {},
  fields: [],
});

/**
 * One report schedule on a page of its own (new or edit), like the other detail pages of the system. It replaces the side drawer of the
 * Scheduled Reports list. The server checks every rule again on save.
 */
export function ScheduleEditorView() {
  const { id = "new" } = useParams();
  return <ScheduleEditor key={id} id={id} />;
}

function ScheduleEditor({ id }: { id: string }) {
  const denyAccess = useDenyAccess();
  const create = id === "new";
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasAnyPermission } = usePermissions();
  const canManage = hasAnyPermission(["reports.schedule.manage", "report.module.export"]);
  const [draft, setDraft] = useState<ReportScheduleDetail>(blank());
  const [catalog, setCatalog] = useState<ReportTemplate[]>([]);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(!create);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    reportsApi
      .catalog()
      .then((value) => alive && setCatalog(value as ReportTemplate[]))
      .catch((e) => alive && setError(reportError(e)));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (create) return;
    let alive = true;
    setLoading(true);
    reportsApi
      .scheduleDetail(id)
      .then((value) => alive && setDraft(value))
      .catch((e) => { if (alive && !denyAccess(e)) setError(reportError(e)); })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, create]);
  const patch = (p: Partial<ReportScheduleDetail>) => setDraft((v) => ({ ...v, ...p }));
  const template = catalog.find((t) => t.code === draft.definitionCode);
  const title = create ? tr("New Report Schedule") : tr("Edit Report Schedule");
  // Back and the breadcrumb ask first when there is a change that was not saved (also the sidebar and a reload); the move after a successful Save is not a leave.
  const { isDirty, changed } = useFormDirty({ draft, reason }, !loading);
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, title, "the list");
  const back = () => navigateBack(go, null, "/report/scheduled");
  const ready = !loading && (create || draft.id === id);
  const canSave = ready && canManage && !!draft.name.trim() && !!draft.definitionCode && (create || !!reason.trim());

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setError("");
    try {
      if (create) await reportsApi.createSchedule(draft);
      else await reportsApi.updateSchedule(draft.id, draft.version, draft, reason);
      showToast({ type: "success", title: tr("Schedule saved"), message: tr("The changes apply to future runs of the scheduled report.") });
      navigate("/report/scheduled");
    } catch (e) {
      setError(reportError(e));
    } finally {
      setSaving(false);
    }
  };

  const [activeTab, setActiveTab] = useViewState("ScheduleEditorView.activeTab", "general");
  const [recipientsOpenNo, setRecipientsOpenNo] = useState(0);
  // The same tab layout as the Report Template Details and the Document details.
  const tabs = useMemo<TabItem[]>(
    () => [
      { id: "general", label: tr("General Information"), dot: changed((f) => [f.draft.name, f.draft.definitionCode, f.draft.cronExpression, f.draft.format, f.reason]), dotLabel: tr("Not saved yet") },
      { id: "criteria", label: tr("Criteria & Columns"), count: template ? (draft.fields?.length ?? 0) : undefined, dot: changed((f) => [f.draft.parameters, f.draft.fields]), dotLabel: tr("Not saved yet") },
      { id: "recipients", label: tr("Recipients"), count: draft.recipientUserIds?.length ?? 0, dot: changed((f) => f.draft.recipientUserIds), dotLabel: tr("Not saved yet") },
    ],
    [template, draft, reason, loading, getCatalogLanguage()],
  );
  // Back is in the header only
  const backButton = (
    <Button size="sm" variant="outline-emerald" disabled={saving} onClick={back} className="whitespace-nowrap touch-manipulation">
      {tr("Back")}
    </Button>
  );
  const actions = (
    <>
      {canManage && (
        <Button size="sm" variant="outline-emerald" loading={saving} disabled={!canSave} onClick={() => void save()} className="whitespace-nowrap touch-manipulation">
          {tr("Save")}
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader
        title={title}
        breadcrumbItems={reportBreadcrumbs(go, title, false, { label: tr("Scheduled Reports"), onClick: back })}
        actions={<>{backButton}{actions}</>}
      />
      {error && (
        <WarningBanner variant="error" role="alert">
          {error}
        </WarningBanner>
      )}
      {loading ? (
        <SectionLoading text="Loading report schedule…" />
      ) : !ready ? null : (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <TabNav tabs={tabs} activeTab={activeTab} onChange={setActiveTab} layoutId="report-schedule-editor-tab" />
            <fieldset disabled={saving || !canManage} className="m-0 min-w-0 space-y-4 border-0 p-4 md:p-5">
              {activeTab === "general" && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                  {draft.id && (
                    <FormField label={tr("Scheduled Report Number")}>
                      <Input readOnly value={draft.scheduleNumber ?? "—"} className="font-mono" />
                    </FormField>
                  )}
                  <FormField label={tr("Schedule Name")} required>
                    <Input maxLength={255} value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
                  </FormField>
                  <Select
                    label={tr("Report Template")}
                    value={draft.definitionCode}
                    disabled={!!draft.id}
                    options={[
                      ...catalog.map((t) => ({ value: t.code, raw: true, label: t.displayName })),
                      ...(draft.definitionCode && !template ? [{ value: draft.definitionCode, label: draft.definitionName ?? draft.definitionCode }] : []),
                    ]}
                    onChange={(code) => {
                      const t = catalog.find((x) => x.code === String(code));
                      patch({
                        definitionCode: String(code),
                        format: t?.allowedFormats[0] ?? "PDF",
                        parameters: {},
                        fields:
                          t?.fields
                            .filter((f) => f.allowed && (f.required || f.defaultSelected || t.layout?.charts?.some((c) => c.field === f.code)))
                            .map((f) => f.code) ?? [],
                      });
                    }}
                  />
                  <FormField label={tr("Generated Report Name")} hint={tr("Optional. The name written on the report; the template name is used when empty.")}>
                    <Input
                      maxLength={255}
                      value={String(draft.parameters?.reportTitle ?? "")}
                      placeholder={template?.displayName}
                      onChange={(e) => {
                        const params = { ...draft.parameters };
                        if (e.target.value) params.reportTitle = e.target.value;
                        else delete params.reportTitle;
                        patch({ parameters: params });
                      }}
                    />
                  </FormField>
                  <Select
                    label={tr("Output Format")}
                    value={draft.format}
                    options={(template?.allowedFormats ?? draft.allowedFormats ?? [draft.format]).map((v) => ({ value: v, label: v }))}
                    enableSearch={false}
                    onChange={(v) => patch({ format: v as ReportFormat })}
                  />
                  <ScheduleFrequencyField cron={draft.cronExpression} onChange={(cron) => patch({ cronExpression: cron })} />
                  {!create && (
                    <div className="md:col-span-2">
                      <FormField label={tr("Reason For The Change")} required>
                        <Textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
                      </FormField>
                    </div>
                  )}
                </div>
              )}
              {activeTab === "criteria" &&
                (!template ? (
                  <p className="text-sm text-slate-500">
                    {draft.definitionCode
                      ? tr("This template is not available to run now (it may not be approved, or it is outside your scope), so its criteria and columns cannot be changed here.")
                      : tr("Choose a Report Template on General Information to set its criteria and columns.")}
                  </p>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500">{tr("A scheduled report runs without anyone watching, so it needs at least one filter. It cannot be run with Full.")}</p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                      {template.filterFields?.map((f) =>
                        f.type === "LOOKUP" ? (
                          <ReportLookup
                            key={f.code}
                            code={template.code}
                            field={f.code}
                            label={f.name}
                            value={String(draft.parameters?.[f.code] ?? "")}
                            onChange={(v) => patch({ parameters: { ...draft.parameters, [f.code]: v } })}
                          />
                        ) : f.type === "DATE" ? (
                          <DateTimePicker
                            key={f.code}
                            label={f.name}
                            showTime={false}
                            value={String(draft.parameters?.[f.code] ?? "")}
                            onChange={(v) => {
                              const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                              patch({ parameters: { ...draft.parameters, [f.code]: m ? `${m[3]}-${m[2]}-${m[1]}` : v } });
                            }}
                          />
                        ) : (
                          <FormField key={f.code} label={f.name}>
                            <Input
                              type={f.type === "NUMBER" ? "number" : "text"}
                              value={String(draft.parameters?.[f.code] ?? "")}
                              onChange={(e) => patch({ parameters: { ...draft.parameters, [f.code]: e.target.value } })}
                            />
                          </FormField>
                        ),
                      )}
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-slate-700 sm:text-sm">{tr("Included Columns")}</p>
                      <div className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-3">
                        {template.fields
                          .filter((f) => f.allowed)
                          .map((f) => (
                            <Checkbox
                              key={f.code}
                              label={f.name}
                              checked={draft.fields?.includes(f.code) ?? false}
                              disabled={f.required || template.layout?.charts?.some((c) => c.field === f.code)}
                              onChange={(on) =>
                                patch({
                                  fields: on ? [...(draft.fields ?? []), f.code] : (draft.fields ?? []).filter((c) => c !== f.code),
                                })
                              }
                            />
                          ))}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{tr("Required columns and chart fields stay included.")}</p>
                    </div>
                  </div>
                ))}
              {activeTab === "recipients" && (
                <ScheduleRecipientsField
                  people={draft.recipients ?? []}
                  disabled={!canManage}
                  openSignal={recipientsOpenNo}
                  onChange={(people) => patch({ recipients: people, recipientUserIds: people.map((person) => person.id) })}
                />
              )}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:gap-3">
            {actions}
            {activeTab === "recipients" && canManage && (
              <Button size="sm" variant="outline-emerald" onClick={() => setRecipientsOpenNo((n) => n + 1)} className="whitespace-nowrap touch-manipulation">
                {(draft.recipients ?? []).length > 0 ? tr("Edit Recipients") : tr("Add Recipients")}
              </Button>
            )}
          </div>
        </>
      )}
      {leaveModal}
    </div>
  );
}
