import { useState } from "react";
import { Trash2 } from "lucide-react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { TrainingDateField } from "@/components/training/TrainingDateField";
import { formatDate } from "@/utils/format";
import { tr, trFormat } from "@/i18n";

/** At most this many days in one repeat (the server refuses more). */
export const MAX_REPEAT_DAYS = 20;

/**
 * Repeat a session on other days: the person picks the days, sees the sessions that will be made, and saves. Each new session has the topics, method, assessment, trainer, place, materials and test
 * of the session; the people are not copied, because each day is usually another group (owner 2026-12-04).
 */
export function RepeatSessionDialog({ sessionNo, nextNo, busy, onClose, onSave }: {
  sessionNo: number;
  /** The number the first new session will get. */
  nextNo: number;
  busy: boolean;
  onClose: () => void;
  onSave: (dates: string[]) => void;
}) {
  const [dates, setDates] = useState<string[]>([]);
  const [picking, setPicking] = useState("");
  const add = (iso: string) => {
    setPicking("");
    if (!iso || dates.includes(iso) || dates.length >= MAX_REPEAT_DAYS) return;
    setDates([...dates, iso].sort());
  };
  return (
    <FormModal
      isOpen
      onClose={onClose}
      onConfirm={() => onSave(dates)}
      title={trFormat("Repeat Session {no} on other days", { no: sessionNo })}
      description={tr("Each day becomes a new session with the same topics, mode, assessment, trainer, place, materials and test. Add the people of each new session afterwards.")}
      confirmText={dates.length > 0 ? trFormat("Add {count} sessions", { count: dates.length }) : tr("Add sessions")}
      confirmDisabled={dates.length === 0}
      isLoading={busy}
      dirty={dates.length > 0}
      size="md"
    >
      <div className="space-y-4">
        <TrainingDateField label={tr("Add a day")} value={picking} onChange={add} disabled={dates.length >= MAX_REPEAT_DAYS} />
        {dates.length >= MAX_REPEAT_DAYS && <p className="text-xs text-slate-500">{trFormat("At most {count} days at a time.", { count: MAX_REPEAT_DAYS })}</p>}
        {dates.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-4 text-sm text-slate-500">{tr("No day chosen yet.")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200" aria-label={tr("Sessions to be added")}>
            {dates.map((d, i) => (
              <li key={d} className="flex items-center justify-between gap-2 px-4 py-2 text-sm text-slate-700">
                <span>{trFormat("Session {no} on {date}", { no: nextNo + i, date: formatDate(d) })}</span>
                <button type="button" aria-label={tr("Remove day")} title={tr("Remove day")} onClick={() => setDates(dates.filter((x) => x !== d))} className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormModal>
  );
}
