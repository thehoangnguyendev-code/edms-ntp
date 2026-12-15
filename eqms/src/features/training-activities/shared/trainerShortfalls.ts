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
  // SOP.0003 5.1: trained on the content, and one of: takes part in the document, heads a unit, holds the trainer permission
  for (const t of q.topics) {
    if (!t.trained) out.push(trFormat("Not trained on \"{topic}\"", { topic: t.topic }));
    else if (!t.involved && !q.headOfUnit && !q.qualifiedByPermission) out.push(trFormat("Takes no part in the document of \"{topic}\", does not head a department and has no trainer permission", { topic: t.topic }));
  }
  return out;
}
