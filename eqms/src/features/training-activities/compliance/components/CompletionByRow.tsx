import { trFormat as __ariaTrFormat } from "@/i18n";
import { useRef, useState } from "react";
import { useBarWipe } from "@/hooks/useBarFill";
import { ChevronRight } from "lucide-react";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import type { CompletionColumn, CompletionState, CompletionSummary } from "@/api/trainingActivities";
import { STATE_STYLE } from "./CompletionHeatmap";
import { CompletionMatrix } from "./CompletionMatrix";
import { tr, trFormat } from "@/i18n";

/** Order of the segments of a bar: done first, then what is under way, then what is missing. */
const BAR_ORDER: CompletionState[] = ["QUALIFIED", "IN_PROGRESS", "UPDATE_NEEDED", "DUE", "REQUIRED"];
const BAR_COLOR: Record<CompletionState, string> = {
  QUALIFIED: "bg-emerald-500", IN_PROGRESS: "bg-sky-500", UPDATE_NEEDED: "bg-amber-500", DUE: "bg-orange-500", REQUIRED: "bg-red-500", NOT_REQUIRED: "bg-slate-200",
};

type RowFacts = { column: CompletionColumn; counts: Record<string, number>; required: number; qualified: number; open: CompletionSummary["rows"][string]["open"]; openTotal: number };

function factsOf(column: CompletionColumn, summary: CompletionSummary | undefined): RowFacts {
  const row = summary?.rows[column.rowId];
  const counts = row?.counts ?? {};
  const required = BAR_ORDER.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  return { column, counts, required, qualified: counts.QUALIFIED ?? 0, open: row?.open ?? [], openTotal: (row?.open.length ?? 0) + (row?.moreOpen ?? 0) };
}

/** Segmented bar of one row: how the people who must be trained on it are spread over the states. Counts are the server's. */
function RowBar({ facts }: { facts: RowFacts }) {
  const barRef = useRef<HTMLDivElement>(null);
  useBarWipe(barRef, BAR_ORDER.map((s) => facts.counts[s] ?? 0).join(","));
  if (facts.required === 0) return <span className="text-xs text-slate-400">{tr("Nobody has to be trained")}</span>;
  const pct = Math.round((facts.qualified / facts.required) * 100);
  const label = BAR_ORDER.filter((s) => facts.counts[s]).map((s) => `${STATE_STYLE[s].label}: ${facts.counts[s]}`).join(", ");
  return (
    <div className="min-w-40">
      <div className="flex items-baseline justify-between gap-2 text-xs"><span className="font-semibold text-slate-800">{facts.qualified} / {facts.required}</span><span className="font-medium text-slate-700">{pct}%</span></div>
      <div ref={barRef} role="img" aria-label={label} title={label} className="mt-1 flex h-1 w-full gap-px overflow-hidden rounded-full bg-slate-100">
        {BAR_ORDER.filter((s) => facts.counts[s]).map((s) => <span key={s} className={BAR_COLOR[s]} style={{ width: `${(facts.counts[s] / facts.required) * 100}%` }} />)}
      </div>
    </div>
  );
}

function PersonChip({ name, code, status }: { name: string; code?: string | null; status: CompletionState }) {
  const st = STATE_STYLE[status];
  return (
    <li className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-white px-2.5 py-1 text-xs font-medium ${st.fill.split(" ")[0]} ${st.text}`} title={`${st.label}: ${name}`}>
      <span className="shrink-0 [&_svg]:h-3 [&_svg]:w-3">{st.icon}</span>
      <span className="truncate">{name}</span>{code && <span className="shrink-0 font-normal opacity-70">{code}</span>}
    </li>
  );
}

function OpenPeople({ facts }: { facts: RowFacts }) {
  if (facts.openTotal === 0) return <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">{STATE_STYLE.QUALIFIED.icon}{tr("Everyone is done")}</span>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={tr("People still to be trained")}>
      {facts.open.map((p) => <PersonChip key={p.personId} name={p.fullName} code={p.employeeCode} status={p.status as CompletionState} />)}
          {facts.openTotal > facts.open.length && <li className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{trFormat("and {count} more", { count: facts.openTotal - facts.open.length })}</li>}
    </ul>
  );
}

/**
 * By matrix row: the matrix of a Training Matrix version with, in place of its Work Position columns, how far the people of the chosen Work Position are
 * through each row and who is still to be trained. A row opens to name them all. Counts are the server's.
 */
export function CompletionByRow({ columns, summary, loading }: { columns: CompletionColumn[]; summary?: CompletionSummary; loading?: boolean }) {
  const [openRow, setOpenRow] = useState<string>();
  const cell = "border-b border-r border-slate-200 px-3 py-1.5 group-hover:bg-slate-50";
  const head = "bg-emerald-50 text-center text-[10px] font-semibold uppercase tracking-wide text-emerald-900 md:text-xs";
  return (
    <CompletionMatrix
      rows={columns}
      loading={loading}
      tableClassName="w-full min-w-[50rem] md:min-w-[64rem]"
      headers={[
        { key: "completion", className: `w-56 min-w-56 ${head}`, content: tr("Completion") },
        { key: "open", className: `min-w-72 ${head}`, content: tr("Still to be trained") },
      ]}
      renderCells={(column) => {
        const facts = factsOf(column, summary);
        const expanded = openRow === column.rowId;
        const toggle = facts.openTotal > 0 ? () => setOpenRow(expanded ? undefined : column.rowId) : undefined;
        return (
          <>
            <TableMarkup.Cell className={`${cell} ${toggle ? "cursor-pointer" : ""}`} onClick={toggle}><RowBar facts={facts} /></TableMarkup.Cell>
            <TableMarkup.Cell className={`${cell} ${toggle ? "cursor-pointer" : ""}`} onClick={toggle}>
              <div className="flex items-center justify-between gap-2">
                {expanded ? <span className="text-xs text-slate-500">{facts.openTotal} {tr("people, listed below")}</span> : <OpenSummary facts={facts} />}
                {toggle && (
                  <button type="button" aria-expanded={expanded} aria-label={__ariaTrFormat("{v1} the people still to be trained on {v2}", { v1: expanded ? tr("Hide") : tr("Show"), v2: column.title })} onClick={(e) => { e.stopPropagation(); toggle(); }} className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                    <ChevronRight className={`h-4 w-4 transition-transform duration-[400ms] ease-in-out motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`} />
                  </button>
                )}
              </div>
            </TableMarkup.Cell>
          </>
        );
      }}
      expandedRow={(column) => (openRow === column.rowId ? <OpenPeople facts={factsOf(column, summary)} /> : null)}
    />
  );
}
/** The first names of those still to be trained, so a row can be read without opening it. */
function OpenSummary({ facts }: { facts: RowFacts }) {
  if (facts.openTotal === 0) return <OpenPeople facts={facts} />;
  const shown = facts.open.slice(0, 2);
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label={tr("People still to be trained")}>
      {shown.map((p) => <PersonChip key={p.personId} name={p.fullName} code={null} status={p.status as CompletionState} />)}
      {facts.openTotal > shown.length && <li className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">+{facts.openTotal - shown.length}</li>}
    </ul>
  );
}
