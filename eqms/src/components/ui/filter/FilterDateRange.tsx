import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconCalendarWeek } from "@tabler/icons-react";
import { cn } from "@/components/ui/utils";
import { tr, useLanguage } from "@/i18n";

/**
 * The date range of the filter drawer: quick ranges, the two dates, and the month to pick them from, all in the drawer
 * (no popover on a phone). Values are dd/MM/yyyy, as everywhere else; the parent owns them.
 */
export interface FilterDateRangeProps {
  label?: string;
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  disabled?: boolean;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const parse = (value: string): Date | null => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value ?? "");
  if (!match) return null;
  const date = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  return Number.isNaN(date.getTime()) ? null : date;
};
const format = (date: Date) => `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const same = (a: Date | null, b: Date | null) => !!a && !!b && a.getTime() === b.getTime();

const PRESETS: { label: string; range: (today: Date) => [Date, Date] }[] = [
  { label: "Last 7 days", range: (today) => [addDays(today, -6), today] },
  { label: "This month", range: (today) => [new Date(today.getFullYear(), today.getMonth(), 1), today] },
  { label: "Last 30 days", range: (today) => [addDays(today, -29), today] },
];

export const FilterDateRange: React.FC<FilterDateRangeProps> = ({ label, startDate, endDate, onStartDateChange, onEndDateChange, disabled = false }) => {
  const { tLabel } = useLanguage();
  const start = parse(startDate);
  const end = parse(endDate);
  const today = dayStart(new Date());
  const [view, setView] = React.useState(() => { const base = start ?? end ?? today; return new Date(base.getFullYear(), base.getMonth(), 1); });
  // which date the next tap on the month sets; null starts a new range
  const [editing, setEditing] = React.useState<"start" | "end" | null>(null);

  const commit = (from: Date | null, to: Date | null) => {
    const nextFrom = from ? format(from) : "";
    const nextTo = to ? format(to) : "";
    if (nextFrom !== startDate) onStartDateChange(nextFrom);
    if (nextTo !== endDate) onEndDateChange(nextTo);
  };
  const pick = (day: Date) => {
    if (editing === "start") {
      commit(day, end && end >= day ? end : null);
      setEditing("end");
    } else if (editing === "end" || (start && !end)) {
      if (!start || day < start) { commit(day, null); setEditing("end"); }
      else { commit(start, day); setEditing(null); }
    } else {
      commit(day, null);
      setEditing("end");
    }
  };
  const choosePreset = (range: [Date, Date]) => {
    commit(range[0], range[1]);
    setEditing(null);
    setView(new Date(range[1].getFullYear(), range[1].getMonth(), 1));
  };

  const year = view.getFullYear();
  const month = view.getMonth();
  const offset = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array.from({ length: offset }, () => null), ...Array.from({ length: length }, (_, i) => new Date(year, month, i + 1))];
  const monthName = tLabel(MONTHS[month]);
  const step = (by: number) => setView(new Date(year, month + by, 1));

  const field = (kind: "start" | "end", name: string, value: Date | null) => (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={editing === kind}
      onClick={() => setEditing(editing === kind ? null : kind)}
      className={cn(
        "flex h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border bg-white px-3 text-left transition-colors disabled:opacity-60",
        editing === kind ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-emerald-400",
      )}
    >
      <span className="min-w-0">
        <span className="block text-2xs leading-none text-slate-400">{name}</span>
        <span className={cn("mt-1 block truncate text-xs font-medium", value ? "text-slate-900" : "text-slate-400")}>{value ? format(value) : tr("dd/mm/yyyy")}</span>
      </span>
      <IconCalendarWeek className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
    </button>
  );

  return (
    <div role="group" aria-label={label} className="grid grid-cols-1 gap-3 pb-3 pt-1">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => {
          const range = preset.range(today);
          const on = same(start, range[0]) && same(end, range[1]);
          return (
            <button
              key={preset.label}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => choosePreset(range)}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-60",
                on ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300",
              )}
            >
              {tr(preset.label)}
            </button>
          );
        })}
        {(start || end) && !disabled && (
          <button type="button" onClick={() => { commit(null, null); setEditing(null); }} className="ml-auto inline-flex h-9 items-center px-1 text-xs font-medium text-emerald-600 hover:underline">
            {tr("Reset")}
          </button>
        )}
      </div>
      <div className="flex gap-2">
        {field("start", tr("From"), start)}
        {field("end", tr("To"), end)}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-2">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-sm font-semibold text-slate-900">{monthName} {year}</span>
          <span className="flex gap-1">
            <button type="button" aria-label={tr("Previous month")} onClick={() => step(-1)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" aria-label={tr("Next month")} onClick={() => step(1)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"><ChevronRight className="h-4 w-4" /></button>
          </span>
        </div>
        <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-400">
          {WEEKDAYS.map((d, i) => <span key={i} className="py-1">{tLabel(d)}</span>)}
        </div>
        <div role="grid" aria-label={tr("Calendar days")} className="grid grid-cols-7 gap-y-0.5">
          {cells.map((day, i) => {
            if (!day) return <span key={`e${i}`} />;
            const edge = same(day, start) || same(day, end);
            const inside = !!start && !!end && day > start && day < end;
            return (
              <button
                key={day.getDate()}
                type="button"
                disabled={disabled}
                aria-label={`${day.getDate()} ${monthName} ${year}`}
                aria-pressed={edge}
                onClick={() => pick(day)}
                className={cn(
                  "h-9 text-xs transition-colors disabled:opacity-60",
                  edge ? "rounded-lg bg-emerald-600 font-semibold text-white" : inside ? "bg-emerald-50 font-medium text-emerald-700" : "rounded-lg text-slate-700 hover:bg-slate-100",
                  !edge && same(day, today) && "ring-1 ring-inset ring-emerald-400",
                )}
              >
                {day.getDate()}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
