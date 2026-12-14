import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconCopy, IconKey } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { backupRestoreAdministration } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { Button } from "@/components/ui/button/Button";
import { Card } from "@/components/ui/card/responsiveCard";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { FormModal } from "@/components/ui/modal/FormModal";
import { FormField, Input, Textarea } from "@/components/ui/form/responsiveForm";
import { useToast } from "@/components/ui/toast/Toast";
import { TimePicker } from "@/components/ui/datetime-picker/TimePicker";
import { Fact } from "@/components/backup-restore/Fact";
import { useFormDirty } from "@/hooks/useFormDirty";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { backupMonitoringApi, type MonitoringSettings } from "@/api/backupMonitoring";
import { formatDateTime } from "@/utils/backupFormat";
import { tr, trFormat } from "@/i18n";
import { errorOf } from "@/features/backup-monitoring/labels";

interface Form {
  rehearsalIntervalMonths: string;
  nightlyDeadline: string;
  walMaxAgeMinutes: string;
  replicationMaxAgeHours: string;
  nasWarningPercent: string;
  nasCriticalPercent: string;
  allowedSources: string;
}

const toForm = (s: MonitoringSettings): Form => ({
  rehearsalIntervalMonths: String(s.rehearsalIntervalMonths),
  nightlyDeadline: s.nightlyDeadline.slice(0, 5),
  walMaxAgeMinutes: String(s.walMaxAgeMinutes),
  replicationMaxAgeHours: String(s.replicationMaxAgeHours),
  nasWarningPercent: String(s.nasWarningPercent),
  nasCriticalPercent: String(s.nasCriticalPercent),
  allowedSources: s.allowedSources.join("\n"),
});

type KeyAction = "new" | "revoke";

/**
 * Backup Monitoring Settings (DEC-BACKUP-2026-12-04-01): the rehearsal interval (BR-24), when a nightly backup counts as missing, the alert limits,
 * the addresses the backup server may send from and its report key. The key is shown once when it is made and kept only as a fingerprint. Every
 * change asks for a reason and is in the Audit Trail.
 */
export const BackupMonitoringSettingsView: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [settings, setSettings] = useState<MonitoringSettings>();
  const [form, setForm] = useState<Form>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reasonFor, setReasonFor] = useState<"save" | KeyAction | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  // false for one render after a save, so the saved values (as the server normalised them) become the new starting point
  const [resetting, setResetting] = useState(false);
  const dirty = useFormDirty(form, !!form && !resetting);
  const title = tr("Backup Monitoring Settings");
  const { modal: leaveModal } = useLeaveGuard(dirty.isDirty, title);

  const load = useCallback(() => {
    setError("");
    backupMonitoringApi
      .settings()
      .then((s) => {
        setSettings(s);
        setForm(toForm(s));
      })
      .catch((e) => setError(errorOf(e, "Unable to load the backup monitoring settings.")));
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    if (resetting) setResetting(false);
  }, [resetting]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => (f ? { ...f, [key]: e.target.value } : f));

  const askReason = (what: "save" | KeyAction) => {
    setReason("");
    setReasonError("");
    setReasonFor(what);
  };

  const confirm = async () => {
    if (!settings || !form || !reasonFor) return;
    if (!reason.trim()) {
      setReasonError(tr("Give the reason for the change."));
      return;
    }
    setSaving(true);
    try {
      let next: MonitoringSettings;
      if (reasonFor === "save") {
        next = await backupMonitoringApi.saveSettings({
          rehearsalIntervalMonths: Number(form.rehearsalIntervalMonths),
          nightlyDeadline: form.nightlyDeadline,
          walMaxAgeMinutes: Number(form.walMaxAgeMinutes),
          replicationMaxAgeHours: Number(form.replicationMaxAgeHours),
          nasWarningPercent: Number(form.nasWarningPercent),
          nasCriticalPercent: Number(form.nasCriticalPercent),
          allowedSources: form.allowedSources.split(/[\n,]/).map((s) => s.trim()).filter(Boolean),
          version: settings.version,
          reason: reason.trim(),
        });
        showToast({ type: "success", title: tr("Settings saved"), message: tr("The backup monitoring settings were updated.") });
      } else if (reasonFor === "new") {
        next = await backupMonitoringApi.newKey({ version: settings.version, reason: reason.trim() });
        setNewKey(next.key ?? null);
      } else {
        next = await backupMonitoringApi.revokeKey({ version: settings.version, reason: reason.trim() });
        showToast({ type: "success", title: tr("Key withdrawn"), message: tr("The report key was withdrawn and can no longer be used to send reports.") });
      }
      setSettings(next);
      // a key action keeps what the person was typing in the form; a save makes the saved values the new starting point
      if (reasonFor === "save") {
        setResetting(true);
        setForm(toForm(next));
      }
      setReasonFor(null);
    } catch (e) {
      showToast({ type: "error", title: tr("Unable to save"), message: errorOf(e, "The request was refused.") });
    } finally {
      setSaving(false);
    }
  };

  const copyKey = async () => {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey);
      showToast({ type: "success", title: tr("Key copied"), message: tr("The report key is on the clipboard.") });
    } catch {
      showToast({ type: "error", title: tr("Unable to copy"), message: tr("Select the key and copy it yourself.") });
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
      <PageHeader
        title={title}
        breadcrumbItems={backupRestoreAdministration(navigate, title)}
        actions={
          <Button size="sm" onClick={() => askReason("save")} disabled={!dirty.isDirty || saving}>
            {tr("Save Changes")}
          </Button>
        }
      />
      {error && <WarningBanner variant="error" description={error} />}
      {!form && !error && <SectionLoading />}
      {form && settings && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Rehearsal and Alerts")}</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField label={tr("Restore Rehearsal Every (Months)")} required hint={tr("Counted from the last approved rehearsal that worked.")}>
                <Input type="number" min={1} max={36} value={form.rehearsalIntervalMonths} onChange={set("rehearsalIntervalMonths")} />
              </FormField>
              <FormField label={tr("Nightly Backups Due By")} required hint={tr("Between 01:00 and 12:00, UTC+7.")}>
                <TimePicker value={form.nightlyDeadline} onChange={(nightlyDeadline) => setForm((f) => (f ? { ...f, nightlyDeadline } : f))} />
              </FormField>
              <FormField label={tr("WAL Alert After (Minutes)")} required hint={tr("From 10 to 1440.")}>
                <Input type="number" min={10} max={1440} value={form.walMaxAgeMinutes} onChange={set("walMaxAgeMinutes")} />
              </FormField>
              <FormField label={tr("NAS2 Copy Alert After (Hours)")} required hint={tr("From 2 to 168.")}>
                <Input type="number" min={2} max={168} value={form.replicationMaxAgeHours} onChange={set("replicationMaxAgeHours")} />
              </FormField>
              <FormField label={tr("NAS Warning Level (%)")} required>
                <Input type="number" min={50} max={99} value={form.nasWarningPercent} onChange={set("nasWarningPercent")} />
              </FormField>
              <FormField label={tr("NAS Critical Level (%)")} required>
                <Input type="number" min={51} max={99} value={form.nasCriticalPercent} onChange={set("nasCriticalPercent")} />
              </FormField>
            </div>
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
              <Fact label="Last Changed">{settings.updatedBy ? `${settings.updatedBy} · ${formatDateTime(settings.updatedAt)}` : formatDateTime(settings.updatedAt)}</Fact>
            </div>
          </Card>
          <Card className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{tr("Reports from the Backup Server")}</h3>
            <FormField label={tr("Allowed Senders")} hint={tr("One IP address or range per line, for example 172.19.0.0/16. A report from any other address is refused.")}>
              <Textarea rows={4} value={form.allowedSources} onChange={set("allowedSources")} className="font-mono" />
            </FormField>
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <Fact label="Report Key">{settings.keySet ? trFormat("Set, ends with {hint}", { hint: settings.keyHint ?? "" }) : tr("Not set")}</Fact>
              <Fact label="Made by">{settings.keySet ? `${settings.keyCreatedBy ?? "—"} · ${formatDateTime(settings.keyCreatedAt)}` : "—"}</Fact>
            </div>
            <p className="text-xs text-slate-500 sm:text-sm">
              {tr("The key is shown once, when it is made. Put it in REPORT_TOKEN of the backup server's .env; the old key stops working at once.")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => askReason("new")} disabled={dirty.isDirty}>
                <IconKey className="h-4 w-4" />
                {settings.keySet ? tr("Make a New Key") : tr("Make the Key")}
              </Button>
              {settings.keySet && (
                <Button size="sm" variant="outline" onClick={() => askReason("revoke")} disabled={dirty.isDirty}>
                  {tr("Withdraw the Key")}
                </Button>
              )}
            </div>
            {dirty.isDirty && <p className="text-xs text-amber-700">{tr("Save or undo your changes before changing the key.")}</p>}
          </Card>
        </div>
      )}

      <FormModal
        isOpen={reasonFor !== null}
        onClose={() => setReasonFor(null)}
        onConfirm={() => void confirm()}
        isLoading={saving}
        title={reasonFor === "save" ? tr("Save Changes") : reasonFor === "new" ? tr("Make a New Report Key") : tr("Withdraw the Report Key")}
        description={
          reasonFor === "new"
            ? tr("The backup server's reports are refused until its .env has the new key.")
            : reasonFor === "revoke"
              ? tr("Every report is refused until a new key is made.")
              : undefined
        }
        confirmText={reasonFor === "revoke" ? tr("Withdraw") : reasonFor === "new" ? tr("Make Key") : tr("Save")}
        confirmVariant={reasonFor === "revoke" ? "destructive" : "default"}
        size="lg"
      >
        <FormField label={tr("Reason")} required error={reasonError}>
          <Textarea
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError("");
            }}
          />
        </FormField>
      </FormModal>

      <FormModal
        isOpen={newKey !== null}
        onClose={() => setNewKey(null)}
        onConfirm={() => setNewKey(null)}
        title={tr("New Report Key")}
        description={tr("Copy it now: it is not shown again. Anyone who has it can send reports from an allowed address.")}
        confirmText={tr("I Have Copied It")}
        showCancel={false}
        size="lg"
      >
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs">{newKey}</code>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void copyKey()}>
            <IconCopy className="h-4 w-4" />
            {tr("Copy")}
          </Button>
        </div>
      </FormModal>
      {leaveModal}
    </div>
  );
};
