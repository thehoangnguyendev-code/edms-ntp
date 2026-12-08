import { tr } from "@/i18n";

export interface InfoRow {
  label: string;
  value?: string | null;
}

/**
 * Facts about a version as rows: the label on the left, the value on the right, a line between the rows. A date and a name stay on their own lines, so
 * nothing is squeezed against its neighbour in a narrow drawer. The values are the person's data and are not translated.
 */
export const OnlineRecordInfoRows = ({ rows }: { rows: InfoRow[] }) => (
  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4">
    {rows.map((row) => (
      <div key={row.label} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
        <dt className="text-xs font-medium text-slate-500 sm:w-32 sm:shrink-0 sm:pt-0.5">{tr(row.label)}</dt>
        <dd className="min-w-0 break-words text-sm text-slate-900">{row.value || "-"}</dd>
      </div>
    ))}
  </dl>
);
