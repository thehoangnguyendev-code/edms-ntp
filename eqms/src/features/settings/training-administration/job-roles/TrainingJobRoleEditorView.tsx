import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AuditTrailTab } from "@/components/audit-trail/AuditTrailTab";
import { trainingJobRoleCreate, trainingJobRoleEdit } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormField } from "@/components/ui/form/responsiveForm";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Select } from "@/components/ui/select/Select";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { useToast } from "@/components/ui/toast/Toast";
import { dictionaryApi } from "@/api/dictionary";
import { trainingError, trainingJobRoleApi, type TrainingJobRole } from "@/api/trainingActivities";
import { Input, Textarea } from "@/components/training/trainingFields";
import { ROUTES } from "@/config/routes";
import { useDepartmentOptions } from "@/hooks/listFilters";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { allowNextLeave } from "@/hooks/useReportUnsavedChanges";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { flagColor } from "@/utils/status";
import { tr } from "@/i18n";

interface Form { code: string; name: string; departmentId: string; titlePositionId: string; description: string; jurisdiction: string; seniorManagement: boolean }
const EMPTY: Form = { code: "", name: "", departmentId: "", titlePositionId: "", description: "", jurisdiction: "", seniorManagement: false };
const formOf = (r: TrainingJobRole): Form => ({ code: r.code, name: r.name, departmentId: r.departmentId, titlePositionId: r.titlePositionId ?? "", description: r.description ?? "", jurisdiction: r.jurisdiction ?? "", seniorManagement: Boolean(r.seniorManagement) });

/**
 * New and edit of a Work Position (SOP.0003 5.3.1 uses the Work Positions in the training matrix; who keeps the list is a rule of the system: Training Administration).
 * The code and the department are fixed once it is created. Activating and deactivating stay on the list. The page is laid out like the document detail: one card with the tabs (General Information, and the Audit Trail for an edit); a dot marks changes not saved yet.
 */
export function TrainingJobRoleEditorView() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const { showToast } = useToast();
  const departments = useDepartmentOptions();
  const [titles, setTitles] = useState<{ label: string; value: string }[]>([]);
  const [role, setRole] = useState<TrainingJobRole>();
  const [form, setForm] = useState<Form>(EMPTY);
  const [tab, setTab] = useState("general");
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { dictionaryApi.getPositions().then((list) => setTitles(list.map((p) => ({ raw: true, label: p.name, value: p.id })))).catch(() => setTitles([])); }, []);

  const apply = useCallback((value: TrainingJobRole) => { setRole(value); setForm(formOf(value)); }, []);
  useEffect(() => {
    setError("");
    setTab("general");
    if (!id) { setRole(undefined); setForm(EMPTY); setLoading(false); return; }
    setLoading(true);
    trainingJobRoleApi.get(id).then(apply).catch((e) => setError(trainingError(e))).finally(() => setLoading(false));
  }, [id, apply]);

  const ready = isNew || !!role;
  // compared with what the server holds (or the empty form), so a save leaves nothing unsaved
  const isDirty = ready && !loading && JSON.stringify(form) !== JSON.stringify(role ? formOf(role) : EMPTY);
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Work Position", "the list");
  const valid = form.name.trim().length > 0 && (!isNew || (form.code.trim().length > 0 && !!form.departmentId));
  const change = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await trainingJobRoleApi.save(id ?? null, {
        code: isNew ? form.code.trim() : undefined, name: form.name.trim(), departmentId: isNew ? form.departmentId : undefined, titlePositionId: form.titlePositionId || null,
        description: form.description.trim(), jurisdiction: form.jurisdiction.trim(), active: role?.active ?? true, version: role?.version, seniorManagement: form.seniorManagement,
      });
      showToast({ type: "success", title: isNew ? "Work Position created" : "Work Position saved", message: saved.name });
      // a new one is opened for editing in place of the empty form, so that Back leads to the list and its Audit Trail can be read
      if (isNew) {
        allowNextLeave();
        navigate(ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLE_EDIT(saved.id), { replace: true, state: location.state });
      } else apply(saved);
    } catch (e) {
      showToast({ type: "error", title: tr("The Work Position was not saved"), message: trainingError(e) });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FullPageLoading text="Loading…" />;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader
        title={isNew ? tr("New Work Position") : tr("Edit Work Position")}
        breadcrumbItems={isNew ? trainingJobRoleCreate(go) : trainingJobRoleEdit(go, role?.name)}
        actions={
          <>
            <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => navigateBack(go, location.state, ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLES)}>{tr("Back")}</Button>
            {ready && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" disabled={!valid || !isDirty || saving} onClick={() => void save()}>{saving ? tr("Saving...") : tr("Save")}</Button>}
          </>
        }
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {/* the same card as the document detail: the tabs on top, their content right below (no inner frame) */}
      {ready && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <TabNav
            tabs={[
              // the dot says that something typed on this tab is not saved yet, also while another tab is shown
              { id: "general", label: tr("General Information"), ...(isDirty ? { dot: true, dotLabel: tr("Not saved yet") } : {}) },
              ...(isNew ? [] : [{ id: "audit", label: tr("Audit Trail") }]),
            ]}
            activeTab={tab}
            onChange={setTab}
            layoutId="work-position-tab"
          />
          <div className="p-4 md:p-5">
            {tab === "general" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="text-xs text-slate-500">{tr("A Work Position is a duty under a department, for example QC - Microbiology. The code and the department cannot be changed after it is created.")}</p>
                  {role && <Badge size="sm" color={flagColor(role.active)}>{role.active ? "Active" : "Inactive"}</Badge>}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField label={tr("Work Position Code")} required><Input value={form.code} maxLength={40} disabled={!isNew} onChange={(e) => change({ code: e.target.value })} /></FormField>
                  <FormField label={tr("Work Position")} required><Input value={form.name} maxLength={120} onChange={(e) => change({ name: e.target.value })} /></FormField>
                  <FormField label={tr("Department")} required><Select value={form.departmentId} disabled={!isNew} onChange={(v) => change({ departmentId: String(v) })} options={departments} placeholder={tr("Choose")} /></FormField>
                  <FormField label={tr("Job Title")} hint={tr("The title (from the Dictionaries) of the people who usually hold this Work Position.")}><Select value={form.titlePositionId} onChange={(v) => change({ titlePositionId: String(v) })} options={[{ label: "None", value: "" }, ...titles]} placeholder={tr("Choose")} /></FormField>
                </div>
                {/* each long text has a row of its own, so there is room to write */}
                <FormField label={tr("Description of the Work Position")} hint={tr("What the Work Position is.")}><Textarea rows={6} value={form.description} onChange={(e) => change({ description: e.target.value })} /></FormField>
                <FormField label={tr("Jurisdiction")} hint={tr("The starting text of the jurisdiction in a new job assignment (APD.0024); it can be changed in the draft.")}><Textarea rows={6} value={form.jurisdiction} onChange={(e) => change({ jurisdiction: e.target.value })} /></FormField>
                <FormField label={tr("Senior management")} hint={tr("The matrix of a senior management position (for example quality management or production management) is built by QA; the head of department cannot change its column.")}>
                  <Checkbox checked={form.seniorManagement} onChange={(c) => change({ seniorManagement: c })} label={tr("A senior management position")} />
                </FormField>
              </div>
            )}
            {id && tab === "audit" && <AuditTrailTab entityId={id} entityType="TRAINING_JOB_ROLE" />}
          </div>
        </div>
      )}
      {leaveModal}
    </div>
  );
}
