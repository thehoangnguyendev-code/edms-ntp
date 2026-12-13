import { useEffect, useState } from "react";
import { FormField, Textarea } from "@/components/ui/form/responsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { reportTemplatesApi, reportError, type ReportTemplate } from "@/api/reportTemplates";
import { tr } from "@/i18n";

/** Hands a template over to another person who may write report templates. The reason is required and recorded. */
export function ReportTemplateTransferOwnerModal({ code, isOpen, onClose, onTransferred }: {
  code: string;
  isOpen: boolean;
  onClose: () => void;
  onTransferred: (template: ReportTemplate) => void;
}) {
  const [owners, setOwners] = useState<SelectOption[]>([]);
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = (search: string) =>
    reportTemplatesApi.eligibleOwners(code, search).then((people) =>
      people.map((person) => ({ value: person.id, label: person.position ? `${person.fullName} · ${person.position}` : person.fullName, raw: true })),
    );
  useEffect(() => {
    if (!isOpen) return;
    setUserId("");
    setReason("");
    setError("");
    load("").then(setOwners).catch((e) => setError(reportError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, code]);

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      onTransferred(await reportTemplatesApi.transferOwner(code, userId, reason.trim()));
    } catch (e) {
      setError(reportError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={tr("Transfer Owner")}
      description={tr("Only the owner can change this template. Choose the person who takes it over and say why.")}
      confirmText={tr("Transfer Owner")}
      confirmDisabled={!userId || !reason.trim() || busy}
      onConfirm={() => void confirm()}
    >
      <div className="space-y-4">
        <Select
          label={tr("New Owner")}
          value={userId}
          options={owners}
          onSearch={load}
          placeholder={tr("Select a person...")}
          onChange={(value) => setUserId(String(value))}
        />
        <FormField label="Reason" required>
          <Textarea rows={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </FormField>
        {error && <WarningBanner variant="error" role="alert">{error}</WarningBanner>}
      </div>
    </FormModal>
  );
}
