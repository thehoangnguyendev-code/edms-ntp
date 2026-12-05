import type { TrainerQualification } from "@/api/trainingActivities";
import { tr, trFormat } from "@/i18n";

/**
 * Why the trainer of a session does not meet SOP.0003 5.3.4, in the language of the screen. Built from the facts the server sends (GMP record, each topic), not from its English sentences;
 * an older answer without those facts falls back to the sentences.
 */
export function trainerShortfalls(q: TrainerQualification): string[] {
  if (!q.topics) return q.reasons;
  const out: string[] = [];
  if (q.gmpTrained === false) out.push(tr("No training record on GMP"));
  if (!q.qualifiedByPermission) {
    for (const t of q.topics) {
      if (!t.trained && !t.involved) out.push(trFormat("Not trained on \"{topic}\" and takes no part in its document", { topic: t.topic }));
    }
  }
  return out;
}
