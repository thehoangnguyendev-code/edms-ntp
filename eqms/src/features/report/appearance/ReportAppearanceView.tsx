import { navigateBack } from "@/lib/navigation/backNavigation";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { IconId } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { FormSection } from "@/components/ui/form/FormSection";
import { FormField, Input } from "@/components/ui/form/responsiveForm";
import { Select } from "@/components/ui/select";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { defaultReportLayout, reportError } from "@/api/reportTemplates";
import { reportAppearanceApi, type ReportAppearance } from "@/features/report/api/reportAppearance";
import { reportBreadcrumbs } from "@/features/report/shared/reportBreadcrumbs";
import { ReportAppearanceEditor } from "./ReportAppearanceEditor";
import { tr } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const STANDARD = "__STANDARD__";

/**
 * One appearance of the reports: its name and its look (logo, header, footer, cover, information, approval block, stamp, watermark). It has its own screen and its own
 * permissions, apart from Report Properties (REPORT-APPEARANCE-PERMISSION-2026-11-14); the list of appearances is the screen before it (REPORT-APPEARANCE-LIST-2026-11-15).
 * At the address "new" the same screen makes a new appearance: from the standard layout, or from a copy of another one (?copyFrom=). The server holds and checks every value.
 */
export const ReportAppearanceView: React.FC = () => {
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const copyFrom = searchParams.get("copyFrom") ?? "";
  return <AppearanceContent key={JSON.stringify([id, copyFrom])} id={id} copyFrom={copyFrom} />;
};

function AppearanceContent({ id, copyFrom }: { id: string; copyFrom: string }) {
  // The address "new" is its own route and carries no id; it is read both ways so that it cannot be taken for an appearance.
  const isNew = id === "new" || id === "";
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasAnyPermission } = usePermissions();
  const canManage = hasAnyPermission(["reports.appearance.manage"]);

  const [value, setValue] = React.useState<ReportAppearance | null>(null);
  const [original, setOriginal] = React.useState<ReportAppearance | null>(null);
  const [startFrom, setStartFrom] = React.useState(copyFrom || STANDARD);
  const [pendingSource, setPendingSource] = React.useState<string | null>(null);
  const sourceRequest = React.useRef(0);
  const [choices, setChoices] = React.useState<{ label: string; value: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [showSaveModal, setShowSaveModal] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const blank = React.useCallback((name = "", appearance = defaultReportLayout()): ReportAppearance => ({ id: "", name, status: "INACTIVE", version: 0, createdAt: "", updatedAt: "", appearance }), []);

  const denyAccess = useDenyAccess();
  const load = React.useCallback(() => {
    const token = ++sourceRequest.current;
    setLoading(true);
    setError("");
    const request = isNew ? (copyFrom ? reportAppearanceApi.get(copyFrom).then((source) => blank(`${source.name} copy`.slice(0, 120), source.appearance)) : Promise.resolve(blank())) : reportAppearanceApi.get(id);
    request
      .then((loaded) => {
        if (token !== sourceRequest.current) return;
        setValue(loaded);
        setOriginal(JSON.parse(JSON.stringify(loaded)));
      })
      .catch((e) => { if (token === sourceRequest.current && !denyAccess(e)) setError(reportError(e)); })
      .finally(() => { if (token === sourceRequest.current) setLoading(false); });
  }, [id, isNew, copyFrom, blank]);

  React.useEffect(() => {
    load();
    return () => { sourceRequest.current++; };
  }, [load]);

  // The appearances that a new one can start from.
  React.useEffect(() => {
    if (!isNew) return;
    let alive = true;
    reportAppearanceApi
      .list({ limit: 100, sort: "name", direction: "asc" })
      .then((result) => alive && setChoices(result.data.map((row) => ({ raw: true, label: row.name, value: row.id }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isNew]);

  const changeStart = (next: string) => {
    const token = ++sourceRequest.current;
    setPendingSource(next);
    const source = next === STANDARD ? Promise.resolve(defaultReportLayout()) : reportAppearanceApi.get(next).then((copy) => copy.appearance);
    source.then((appearance) => {
      if (token !== sourceRequest.current) return;
      setStartFrom(next);
      setValue((previous) => (previous ? { ...previous, appearance } : previous));
    }).catch((e) => {
      if (token === sourceRequest.current) showToast({ type: "error", message: reportError(e) });
    }).finally(() => {
      if (token === sourceRequest.current) setPendingSource(null);
    });
  };

  const isDirty = !!value && !!original && (isNew ? !!value.name.trim() : JSON.stringify(value.appearance) !== JSON.stringify(original.appearance) || value.name !== original.name);
  // Leaving with a change that was not saved asks first (Back, the breadcrumb, the sidebar, a reload); the move after a successful create is not a leave.
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, isNew ? tr("Create Appearance") : tr("Report Appearance Details"), "the list");

  const save = async () => {
    if (!value || pendingSource !== null) return;
    setSaving(true);
    try {
      if (isNew) {
        const created = await reportAppearanceApi.create(value.name, value.appearance, startFrom === STANDARD ? undefined : startFrom);
        setShowSaveModal(false);
        showToast({ type: "success", title: tr("Appearance created"), message: tr("It is Inactive. Activate it from the list when it is ready.") });
        navigate(`/settings/report-appearance/${created.id}`, { replace: true });
        return;
      }
      const saved = await reportAppearanceApi.update(id, { version: value.version, name: value.name, appearance: value.appearance });
      setValue(saved);
      setOriginal(JSON.parse(JSON.stringify(saved)));
      setShowSaveModal(false);
      showToast({ type: "success", title: tr("Changes saved"), message: tr("The report appearance was updated.") });
    } catch (saveError) {
      setShowSaveModal(false);
      showToast({ type: "error", title: tr("Save failed"), message: reportError(saveError) });
    } finally {
      setSaving(false);
    }
  };

  const title = isNew ? tr("Create Appearance") : tr("Report Appearance Details");
  return (
    <div className="space-y-4 md:space-y-6 w-full flex-1 flex flex-col">
      <PageHeader
        title={title}
        breadcrumbItems={reportBreadcrumbs(go, title, true, { label: tr("Report Appearance"), onClick: () => go("/settings/report-appearance") })}
        actions={
          value ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline-emerald" onClick={() => navigateBack(go, null, "/settings/report-appearance")} className="whitespace-nowrap">
                {tr("Back")}
              </Button>
              {canManage && (
                <Button size="sm" variant="outline-emerald" disabled={!isDirty || saving || pendingSource !== null} onClick={() => setShowSaveModal(true)}>
                  {tr("Save")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <SectionLoading text="Loading report appearance..." />
        </div>
      )}

      {!loading && error && (
        <WarningBanner variant="warning" className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-sm font-medium text-amber-800">{error}</p>
          <Button size="sm" variant="outline" onClick={load}>
            {tr("Retry")}
          </Button>
        </WarningBanner>
      )}

      {!loading && !error && value && (
        <>
          <FormSection
            title={tr("Appearance")}
            icon={<IconId className="h-4 w-4" />}
            headerRight={<Badge color={flagColor(value.status === "ACTIVE")}>{isNew ? "New" : value.status === "ACTIVE" ? "Active" : "Inactive"}</Badge>}
          >
            <div className={isNew ? "grid gap-4 md:grid-cols-2" : undefined}>
              <FormField label={tr("Appearance Name")} required>
                <Input maxLength={120} value={value.name} disabled={!canManage} onChange={(e) => setValue((previous) => (previous ? { ...previous, name: e.target.value } : previous))} />
              </FormField>
              {isNew && <Select label={tr("Start from")} value={pendingSource ?? startFrom} enableSearch={false} options={[{ label: tr("Standard layout (blank)"), value: STANDARD }, ...choices]} onChange={changeStart} />}
            </div>
          </FormSection>
          <ReportAppearanceEditor
            value={value.appearance}
            disabled={!canManage || pendingSource !== null}
            onChange={(appearance) => setValue((previous) => (previous ? { ...previous, appearance } : previous))}
          />
        </>
      )}

      <AlertModal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        onConfirm={save}
        type="confirm"
        title={isNew ? tr("Create this appearance?") : tr("Save Report Appearance?")}
        description={
          <p className="text-sm text-slate-600">
            {isNew
              ? `${tr("The new appearance is created Inactive: activate it from the list when it is ready.")} `
              : `${tr("You are about to save changes to the report appearance.")} ${value?.status === "ACTIVE" ? `${tr("It is the Active appearance, so every new report will be drawn with the change.")} ` : ""}`}
            {tr("This action will be recorded in the Audit Trail.")}
          </p>
        }
        confirmText={isNew ? tr("Create") : tr("Save")}
        cancelText={tr("Cancel")}
        isLoading={saving}
      />
      {leaveModal}
    </div>
  );
};
