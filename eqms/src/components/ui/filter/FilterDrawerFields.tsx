import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/components/ui/utils";
import { tr } from "@/i18n";
import { optionText, type SelectOption } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { rangeSummary, selectionSummary } from "@/components/ui/filter/filterSummary";
import type { useFilterDraft } from "@/components/ui/filter/useFilterDraft";

export type FilterDraft = ReturnType<typeof useFilterDraft>;

interface FieldBase {
  /** Stable key of the field; it also names the pick inside the draft. */
  id: string;
  /** Already translated (tr(...)) where the screen translates it; shown on the row and as the pane title. */
  label: string;
  disabled?: boolean;
  /** False hides the field (a filter that does not apply to this view). */
  visible?: boolean;
}

/** A field that picks one value from a list. */
export interface SelectFilterField extends FieldBase {
  type?: "select";
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** While the choices are still being fetched (a long list of people) this text is shown instead of an empty list. */
  loading?: string;
}

/** A field that picks a range of dates. */
export interface DateRangeFilterField extends FieldBase {
  type: "dateRange";
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  includeTime?: boolean;
  placeholder?: string;
}

export type FilterDrawerField = SelectFilterField | DateRangeFilterField;

/** What a person picks in the drawer reads and writes the draft, never the screen, until Show Results. */
export const optionRowClass = (selected: boolean, disabled?: boolean) =>
  cn(
    "flex min-h-10 w-full touch-manipulation items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-left transition-colors duration-100",
    selected ? "border-emerald-500 bg-white font-semibold text-emerald-700 shadow-sm shadow-emerald-100/50" : "border-slate-200 bg-white font-medium text-slate-500",
    disabled && "cursor-not-allowed opacity-70",
  );

export const OptionRows: React.FC<{ options: SelectOption[]; value: string; disabled?: boolean; loading?: string; onPick: (value: string) => void }> = ({ options, value, disabled, loading, onPick }) => (
  <div className={cn("grid grid-cols-1 gap-2 pb-4 pt-1", options.length > 8 && "max-h-72 overflow-y-auto pr-1")}>
    {loading && <div className="py-2 text-xs text-slate-500">{loading}</div>}
    {!loading && options.map((option) => {
      const selected = String(option.value) === String(value);
      return (
        <button key={String(option.value)} type="button" disabled={disabled} onClick={() => onPick(String(option.value))} className={optionRowClass(selected, disabled)}>
          <span className="text-xs">{optionText(option)}</span>
          {selected && <Check size={16} className="shrink-0 text-emerald-500" />}
        </button>
      );
    })}
  </div>
);

/** The value shown on a closed row of a field, and what the row looks like inside. */
export function fieldContent(field: FilterDrawerField, draft: FilterDraft) {
  if (field.type === "dateRange") {
    const range = draft.get(field.id, { from: field.from, to: field.to });
    const committed = { from: field.from, to: field.to };
    const pick = (patch: Partial<typeof committed>) =>
      draft.merge(field.id, (value: typeof committed) => field.onChange(value.from, value.to), committed, patch);
    return {
      ...rangeSummary(range.from, range.to),
      body: (
        <div className="pb-4 pt-2">
          <DateRangePicker
            label=""
            startDate={range.from}
            endDate={range.to}
            onStartDateChange={(value) => pick({ from: value })}
            onEndDateChange={(value) => pick({ to: value })}
            includeTime={field.includeTime}
            placeholder={field.placeholder ?? tr("Select date range")}
          />
        </div>
      ),
    };
  }
  const value = draft.get(field.id, field.value);
  return {
    ...selectionSummary(value, field.options),
    body: <OptionRows options={field.options} value={value} disabled={field.disabled} loading={field.loading} onPick={(next) => !field.disabled && draft.set(field.id, field.onChange, next)} />,
  };
}
