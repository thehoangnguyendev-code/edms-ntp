import { Badge } from "@/components/ui/badge/Badge";
import { Textarea } from "@/components/training/trainingFields";
import { tr, trFormat } from "@/i18n";
import type { OnlineRecordChange } from "./onlineRecordApi";

const KIND = { ADDED: ["Added", "emerald"], MODIFIED: ["Changed", "amber"], REMOVED: ["Removed", "red"] } as const;

const place = (c: OnlineRecordChange) =>
  c.place === "TABLE" ? trFormat("Table {table}, row {row}", { table: c.table, row: c.row })
    : c.place === "PARAGRAPH" ? trFormat("Paragraph {row}", { row: c.row })
      : c.place === "HEADER_FOOTER" ? tr("Header or footer")
        : trFormat("Sheet {sheet}, row {row}", { sheet: c.place.slice("SHEET:".length), row: c.row });

interface Props {
  changes: OnlineRecordChange[];
  /** Given while the update is being submitted: every change or removal then asks for its reason. */
  reasons?: Record<string, string>;
  onReason?: (key: string, value: string) => void;
}

/** What an update adds, changes and removes. Changes and removals of approved content come first. The values are what the file holds and are never translated. */
export const OnlineRecordChangeList = ({ changes, reasons, onReason }: Props) => {
  if (changes.length === 0) return <p className="text-sm text-slate-600">{tr("No change of text was found. Check formatting and pictures in the file.")}</p>;
  const ordered = [...changes].sort((a, b) => Number(a.kind === "ADDED") - Number(b.kind === "ADDED"));
  const count = (kind: OnlineRecordChange["kind"]) => changes.filter((c) => c.kind === kind).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" aria-label={trFormat("Added {added}, changed {changed}, removed {removed}", { added: count("ADDED"), changed: count("MODIFIED"), removed: count("REMOVED") })}>
        {(["ADDED", "MODIFIED", "REMOVED"] as const).map((kind) => (
          <Badge key={kind} size="sm" color={count(kind) > 0 ? KIND[kind][1] : "slate"}>{tr(KIND[kind][0])} {count(kind)}</Badge>
        ))}
      </div>
      <ul className="space-y-3">
        {ordered.map((c) => (
          <li key={c.key} className={`rounded-xl border p-4 ${c.kind === "ADDED" ? "border-slate-200 bg-white" : c.kind === "MODIFIED" ? "border-amber-300 bg-amber-50" : "border-red-300 bg-red-50"}`}>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 pb-3">
              <Badge size="sm" color={KIND[c.kind][1]}>{tr(KIND[c.kind][0])}</Badge>
              <span className="text-xs text-slate-600">{place(c)}</span>
            </div>
            <dl className="mt-3 space-y-3">
              {c.fields.map((f, i) => (
                <div key={i} className="min-w-0">
                  {f.column && <dt className="text-xs font-medium text-slate-500">{f.column}</dt>}
                  <dd className="mt-0.5 break-words text-sm text-slate-900">
                    {f.before && <span className="text-slate-500 line-through">{f.before}</span>}
                    {f.before && f.after && <span aria-hidden className="px-1">→</span>}
                    {f.after && <span className="font-medium">{f.after}</span>}
                  </dd>
                </div>
              ))}
            </dl>
            {c.reason && <p className="mt-3 border-t border-slate-200/70 pt-3 text-sm text-slate-700">{tr("Reason")}: {c.reason}</p>}
            {onReason && c.kind !== "ADDED" && (
              <div className="mt-3">
                <Textarea rows={2} maxLength={1000} aria-label={`${tr("Reason for this change")} (${place(c)})`} placeholder={tr("Reason for this change")} value={reasons?.[c.key] ?? ""} onChange={(e) => onReason(c.key, e.target.value)} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">{tr("Only text is compared. Formatting and pictures are checked in the file.")}</p>
    </div>
  );
};
