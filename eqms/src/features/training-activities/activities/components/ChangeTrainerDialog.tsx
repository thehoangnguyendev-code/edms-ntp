import { useState } from "react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { RadioGroup } from "@/components/ui/radio";
import type { TrainingSession } from "@/api/trainingActivities";
import { Input, Textarea } from "@/components/training/trainingFields";
import { PersonPicker } from "@/features/training-activities/activities/components/trainingActivityPlanning";
import { tr, trFormat } from "@/i18n";

export interface TrainerChange { trainerUserId?: string; externalTrainerName?: string; reason: string }

/** Changes only the trainer of a session after the participants were notified; the rest of the session stays as it was approved. */
export function ChangeTrainerDialog({ session, busy, onClose, onSave }: {
  session: TrainingSession; busy: boolean; onClose: () => void; onSave: (change: TrainerChange) => void;
}) {
  const [instructor, setInstructor] = useState<"INTERNAL" | "EXTERNAL">("INTERNAL");
  const [trainerUserId, setTrainerUserId] = useState("");
  const [externalName, setExternalName] = useState("");
  const [reason, setReason] = useState("");
  const ready = (instructor === "INTERNAL" ? !!trainerUserId : !!externalName.trim()) && !!reason.trim();

  return (
    <FormModal
      isOpen onClose={onClose} title={trFormat("Change Trainer of Session {number}", { number: session.sessionNo })} confirmText="Save" size="2xl" isLoading={busy} confirmDisabled={!ready}
      description={tr("Only the trainer changes. The new trainer and the previous one are told by e-mail.")}
      onConfirm={() => onSave({
        trainerUserId: instructor === "INTERNAL" ? trainerUserId : undefined,
        externalTrainerName: instructor === "EXTERNAL" ? externalName.trim() : undefined,
        reason: reason.trim(),
      })}
    >
      <div className="space-y-4">
        <RadioGroup label={tr("Instructor")} required name="change-trainer-instructor" layout="horizontal" value={instructor} onChange={(v) => { setInstructor(String(v) as "INTERNAL" | "EXTERNAL"); setTrainerUserId(""); setExternalName(""); }}
          options={[{ label: tr("Internal expert"), value: "INTERNAL" }, { label: tr("External expert/consultant"), value: "EXTERNAL" }]} />
        {instructor === "INTERNAL"
          ? <PersonPicker value={trainerUserId} onChange={setTrainerUserId} unit={session.trainingUnit} />
          : <Input value={externalName} maxLength={255} placeholder={tr("Name of the external expert or consultant")} onChange={(e) => setExternalName(e.target.value)} />}
        <FormField label={tr("Reason for the change")} required><Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </div>
    </FormModal>
  );
}
