import { useCallback, useEffect, useState } from "react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select } from "@/components/ui/select/Select";
import { FormField } from "@/components/ui/form/responsiveForm";
import { Textarea } from "@/components/training/trainingFields";
import type { TrainingPage, TrainingPerson } from "@/api/trainingActivities";
import { tr } from "@/i18n";

/** Training administration hands a draft to another person who may prepare it, with a reason: only the preparer edits and submits it. */
export function TransferPreparerDialog({ load, busy, onClose, onTransfer }: {
  load: (search?: string) => Promise<TrainingPage<TrainingPerson>>;
  busy: boolean;
  onClose: () => void;
  onTransfer: (userId: string, reason: string) => void;
}) {
  const [people, setPeople] = useState<TrainingPerson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [id, setId] = useState("");
  const [reason, setReason] = useState("");
  const options = (list: TrainingPerson[]) => list.map((p) => ({ raw: true, label: `${p.fullName}${p.position ? ` — ${p.position}` : ""}`, value: p.id }));
  const search = useCallback(
    async (query: string) => {
      const page = await load(query);
      setPeople(page.data);
      setLoaded(true);
      return options(page.data);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => { void search("").catch(() => setLoaded(true)); }, [search]);
  return (
    <FormModal isOpen onClose={onClose} onConfirm={() => onTransfer(id, reason.trim())} title={tr("Transfer Preparer")}
      description={tr("Only the preparer edits and submits the draft. Choose who takes it over.")} confirmText={tr("Transfer Preparer")} isLoading={busy} confirmDisabled={!id || !reason.trim()} size="md">
      <div className="grid gap-4">
        {loaded && people.length === 0 ? <p className="text-sm text-amber-700">{tr("No eligible person was found.")}</p> : <Select label={tr("New preparer")} value={id} onChange={setId} options={options(people)} onSearch={search} placeholder={tr("Search by name")} />}
        <FormField label={tr("Reason")} required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </div>
    </FormModal>
  );
}
