import React, { useState } from "react";
import { IconThumbDown, IconThumbUp } from "@tabler/icons-react";
import { assistantApi, type AssistantRatingReason, type AssistantRatingValue } from "@/api/assistant";
import { Button } from "@/components/ui/button/Button";
import { tr } from "@/i18n";

export const RATING_REASONS: [AssistantRatingReason, string][] = [
  ["WRONG_SCREEN", "Wrong screen or button"],
  ["WRONG_STEPS", "Wrong steps or condition"],
  ["INCOMPLETE", "Something is missing"],
  ["NOT_UNDERSTOOD", "It did not understand the question"],
  ["OTHER", "Other"],
];

const BUTTON = "grid h-7 w-7 place-items-center rounded-lg transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

/** Whether the answer helped. What was rated is shown to the administrator, which is said before and after. */
export const AssistantRating: React.FC<{ messageId: number; initial?: AssistantRatingValue | null }> = ({ messageId, initial }) => {
  const [rating, setRating] = useState<AssistantRatingValue | null>(initial ?? null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<AssistantRatingReason | null>(null);
  const [comment, setComment] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const save = async (value: AssistantRatingValue | null, why: AssistantRatingReason | null = null, words = "") => {
    try {
      await assistantApi.rate(messageId, { rating: value, reason: why, comment: words.trim() || null });
      setRating(value);
      setNote(value ? "Thank you. The administrator can see this question and answer." : null);
    } catch {
      setNote("The rating could not be saved.");
    }
  };

  return (
    <>
      <button type="button" aria-label={tr("Helpful")} title={tr("Helpful")} aria-pressed={rating === "UP"} className={`${BUTTON} ${rating === "UP" ? "text-emerald-600" : "text-slate-400"}`}
        onClick={() => { setAsking(false); void save(rating === "UP" ? null : "UP"); }}>
        <IconThumbUp className="h-3.5 w-3.5" />
      </button>
      <button type="button" aria-label={tr("Not helpful")} title={tr("Not helpful")} aria-pressed={rating === "DOWN"} aria-expanded={asking}
        className={`${BUTTON} ${rating === "DOWN" ? "text-red-600" : "text-slate-400"}`}
        onClick={() => { if (rating === "DOWN") { setAsking(false); void save(null); } else { setNote(null); setAsking(!asking); } }}>
        <IconThumbDown className="h-3.5 w-3.5" />
      </button>
      {note && <p role="status" className="basis-full px-1 text-2xs text-slate-500">{tr(note)}</p>}
      {asking && (
        <form aria-label={tr("What was wrong?")} className="basis-full space-y-2 rounded-xl border border-slate-200 bg-white p-2.5"
          onSubmit={(event) => { event.preventDefault(); setAsking(false); void save("DOWN", reason, comment); }}>
          <p className="text-xs font-medium text-slate-900">{tr("What was wrong?")}</p>
          <div className="flex flex-wrap gap-1.5">
            {RATING_REASONS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={reason === value} onClick={() => setReason(reason === value ? null : value)}
                className="rounded-full border border-slate-200 px-2.5 py-1 text-2xs text-slate-700 hover:border-emerald-400 aria-pressed:border-emerald-500 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-700">
                {tr(label)}
              </button>
            ))}
          </div>
          <textarea rows={2} maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} aria-label={tr("More detail (optional)")} placeholder={tr("More detail (optional)")}
            className="w-full resize-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500" />
          <p className="text-2xs text-slate-500">{tr("The administrator sees your rating with this question and its answer.")}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="xs" onClick={() => setAsking(false)}>{tr("Cancel")}</Button>
            <Button type="submit" size="xs">{tr("Send")}</Button>
          </div>
        </form>
      )}
    </>
  );
};
