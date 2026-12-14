import { useEffect, useState } from "react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { useToast } from "@/components/ui/toast/Toast";
import { Textarea } from "@/components/training/trainingFields";
import { trainingAssessmentsApi, trainingError, type TrainingAssessmentDetail } from "@/api/trainingActivities";
import { statusChange } from "@/utils/labels/trainingLabels";
import { tr, trPlural, trFormat } from "@/i18n";

export interface ObsoleteTarget { id: string; code: string; revisionNumber: string; name: string; status: string; usedByActivities?: number }

/**
 * An assessment is never deleted. A draft is obsoleted with a reason; an effective one with a reason and a signature, after the person is told how many activities use it.
 */
export function ObsoleteAssessmentDialog({ target, onClose, onDone }: { target: ObsoleteTarget | null; onClose: () => void; onDone: (next: TrainingAssessmentDetail) => void }) {
  const { showToast } = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState(false);
  useEffect(() => { setReason(""); setTold(false); }, [target?.id]);

  const effective = target?.status === "EFFECTIVE";
  const used = target?.usedByActivities ?? 0;
  const send = async (body: { reason: string; signatureToken?: string }) => {
    if (!target) return;
    setBusy(true);
    try {
      const next = await trainingAssessmentsApi.obsolete(target.id, body);
      showToast({ type: "success", title: tr("Test obsoleted"), message: trFormat("Test {code} revision {revision} is no longer used for new trainings.", { code: next.code, revision: next.revisionNumber }) });
      onDone(next);
      onClose();
    } catch (e) {
      showToast({ type: "error", title: tr("Not obsoleted"), message: trainingError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <FormModal
        isOpen={!!target && !effective}
        onClose={onClose}
        onConfirm={() => void send({ reason: reason.trim() })}
        title={tr("Obsolete Test")}
        description={tr("The draft is kept as Obsoleted and its number is not used again. The reason stays in the Audit Trail.")}
        confirmText={tr("Obsolete")}
        confirmVariant="destructive"
        isLoading={busy}
        confirmDisabled={!reason.trim()}
        size="md"
      >
        <FormField label={tr("Reason")} required>
          <Textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </FormModal>
      <AlertModal
        isOpen={!!target && effective && used > 0 && !told}
        onClose={onClose}
        onConfirm={() => setTold(true)}
        type="warning"
        title={tr("Obsolete Test")}
        description={trPlural(used, "{count} training activity uses this test. It keeps its own copy.", "{count} training activities use this test. They keep their own copy.")}
        confirmText={tr("Continue")}
        cancelText={tr("Cancel")}
        showCancel
      />
      <ESignatureModal
        isOpen={!!target && effective && (used === 0 || told)}
        onClose={onClose}
        onConfirm={(data: { signatureToken: string; reason: string }) => send({ reason: data.reason, signatureToken: data.signatureToken })}
        actionTitle="Obsolete the training assessment"
        changes={statusChange("Effective", "Obsoleted", "Training assessment")}
        meaningDisplayName="Training Assessment Obsoleted"
        meaningCode="TRAINING_ASSESSMENT_OBSOLETED"
        targetDetails={{ code: target?.code ?? "", title: target?.name ?? "", revision: target?.revisionNumber ?? "" }}
      />
    </>
  );
}
