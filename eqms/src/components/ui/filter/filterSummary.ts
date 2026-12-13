import { tr } from "@/i18n";
import { optionText, type SelectOption } from "@/components/ui/select/Select";

/** What a field of the filter drawer says on its row: the chosen value, or "All" when nothing is chosen. */
export interface FilterSummary {
  summary: string;
  summaryActive: boolean;
}

const isAll = (value: string | undefined | null) => value === undefined || value === null || value === "" || value === "All";

/** A field that picks one value from a list: the label of the chosen option ("Selected" when the list does not hold it: a value is never shown raw, it can be an id). */
export function selectionSummary(value: string | undefined | null, options: SelectOption[] | undefined): FilterSummary {
  if (isAll(value)) return { summary: tr("All"), summaryActive: false };
  const chosen = options?.find((option) => String(option.value) === String(value));
  return { summary: chosen ? optionText(chosen) : tr("Selected"), summaryActive: true };
}

/** A date range field: "03/12/2026 – 09/12/2026", "From 03/12/2026" or "Until 09/12/2026". */
export function rangeSummary(from: string | undefined | null, to: string | undefined | null): FilterSummary {
  const start = (from ?? "").slice(0, 10);
  const end = (to ?? "").slice(0, 10);
  if (!start && !end) return { summary: tr("All"), summaryActive: false };
  if (start && end) return { summary: `${start} – ${end}`, summaryActive: true };
  return { summary: start ? `${tr("From")} ${start}` : `${tr("Until")} ${end}`, summaryActive: true };
}
