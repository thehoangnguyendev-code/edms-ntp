import { useState, type ReactNode } from "react";
import { Check, Clock, RefreshCw, TriangleAlert, X } from "lucide-react";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { CompletionMatrix } from "@/features/training-activities/compliance/components/CompletionMatrix";
import type { CompletionColumn, CompletionPositionColumn, CompletionState } from "@/api/trainingActivities";
import { tr } from "@/i18n";

/** How each state looks: the colour of its icon in the matrix (`mark`), and the tint of the chip that names a person (`fill`, `text`). */
export const STATE_STYLE: Record<CompletionState, { label: string; mark: string; fill: string; text: string; icon: ReactNode }> = {
  QUALIFIED: { get label() { return tr("Qualified"); }, mark: "text-emerald-600", fill: "bg-emerald-50", text: "text-emerald-700", icon: <Check className="h-4 w-4" strokeWidth={3} /> },
  IN_PROGRESS: { get label() { return tr("In Progress"); }, mark: "text-sky-600", fill: "bg-sky-50", text: "text-sky-700", icon: <Clock className="h-4 w-4" strokeWidth={2.5} /> },
  UPDATE_NEEDED: { get label() { return tr("Update needed"); }, mark: "text-amber-600", fill: "bg-amber-50", text: "text-amber-700", icon: <TriangleAlert className="h-4 w-4" strokeWidth={2.5} /> },
  DUE: { get label() { return tr("Due again"); }, mark: "text-orange-600", fill: "bg-orange-50", text: "text-orange-700", icon: <RefreshCw className="h-4 w-4" strokeWidth={2.5} /> },
  REQUIRED: { get label() { return tr("Required"); }, mark: "text-red-600", fill: "bg-red-50", text: "text-red-700", icon: <X className="h-4 w-4" strokeWidth={3} /> },
  NOT_REQUIRED: { get label() { return tr("Not required"); }, mark: "", fill: "bg-slate-50", text: "text-slate-500", icon: null },
};
const STATE_ORDER = Object.keys(STATE_STYLE) as CompletionState[];

function Mark({ status }: { status: CompletionState }) {
  const st = STATE_STYLE[status];
  return st.icon
    ? <span className={`flex items-center justify-center ${st.mark}`}>{st.icon}</span>
    : <span className="h-1 w-1 rounded-full bg-slate-300" />;
}

/** The key of the marks, under the matrix. */
export function CompletionKey({ notRequired = true, vacant }: { notRequired?: boolean; vacant?: boolean }) {
  return (
    <ul className="flex w-full flex-col items-start gap-1.5 text-slate-600 md:w-auto md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-x-4" aria-label={tr("Legend")}>
      {STATE_ORDER.filter((s) => notRequired || s !== "NOT_REQUIRED").map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center"><Mark status={s} /></span>{STATE_STYLE[s].label}</li>
      ))}
      {vacant && <li className="inline-flex items-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center"><X className="h-4 w-4 text-slate-300" strokeWidth={3} /></span>{tr("Required, no holder")}</li>}
    </ul>
  );
}

/**
 * The matrix as APD.0011 / APD.0118 draws it: the rows of the effective matrix against its Work Positions. No person is named on the matrix itself; a cell
 * stands for everyone who holds the position and shows the weakest of their states. Every state comes from the server.
 */
export function CompletionHeatmap({ positions, columns, onPick, loading }: {
  positions: CompletionPositionColumn[];
  columns: CompletionColumn[];
  onPick: (personId: string, rowId: string) => void;
  loading?: boolean;
}) {
  const [hot, setHot] = useState<string>();
  const [open, setOpen] = useState<{ rowId: string; positionId: string }>();
  return (
    <CompletionMatrix
      rows={columns}
      listKey={positions[0]?.positionId}
      loading={loading}
      tableClassName="w-max min-w-full [--matrix-fixed-width:348px] md:[--matrix-fixed-width:532px]"
      columnClassName="w-[max(80px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))] md:w-[max(112px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))]"
      groupHeader={tr("Work Position")}
      headers={positions.map((p) => ({
        key: p.positionId,
        title: p.name,
        onMouseEnter: () => setHot(p.positionId),
        className: `w-20 min-w-20 md:w-28 md:min-w-28 ${hot === p.positionId ? "bg-emerald-100" : "bg-emerald-50"}`,
        content: <div className="flex min-h-12 w-full items-center justify-center text-center md:min-h-14"><span className="line-clamp-3 break-words text-[10px] font-semibold leading-4 text-emerald-900 [overflow-wrap:anywhere] md:text-[11px]">{p.name}</span></div>,
      }))}
      renderCells={(row) => positions.map((p) => {
        const cell = p.cells[row.rowId];
        const tint = `border-b border-r border-slate-200 p-0 text-center group-hover:bg-slate-50 ${hot === p.positionId ? "bg-slate-100" : ""}`;
        const box = "mx-auto flex h-8 min-w-9 items-center justify-center gap-1 md:h-9 md:min-w-11";
        return (
          <TableMarkup.Cell key={p.positionId} onMouseEnter={() => setHot(p.positionId)} className={tint}>
            {!cell ? (
              <span className={box} aria-label={tr("Not required")}><Mark status="NOT_REQUIRED" /></span>
            ) : !cell.status ? (
              <span className={box} title={tr("Required, no holder")} aria-label={`${tr("Required, no holder")}: ${p.name}, ${row.title}`}><X className="h-4 w-4 text-slate-300" strokeWidth={3} /></span>
            ) : (
              <button type="button" title={`${STATE_STYLE[cell.status].label}: ${row.title}`} aria-label={`${STATE_STYLE[cell.status].label}: ${p.name}, ${row.title}`}
                aria-expanded={cell.total > 1 ? open?.rowId === row.rowId && open.positionId === p.positionId : undefined}
                onClick={() => {
                  if (cell.total === 1) onPick(cell.people[0].personId, row.rowId);
                  else setOpen((was) => (was?.rowId === row.rowId && was.positionId === p.positionId ? undefined : { rowId: row.rowId, positionId: p.positionId }));
                }}
                className={`${box} rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500`}>
                <Mark status={cell.status} />
                {cell.total > 1 && <span className="text-[10px] font-medium text-slate-600">{cell.done}/{cell.total}</span>}
              </button>
            )}
          </TableMarkup.Cell>
        );
      })}
      expandedRow={(row) => {
        const position = open?.rowId === row.rowId ? positions.find((p) => p.positionId === open.positionId) : undefined;
        const cell = position?.cells[row.rowId];
        if (!position || !cell) return null;
        return (
          <div className="flex w-[calc(100cqw-2rem)] max-w-full flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">{position.name}</span>
            {cell.people.map((person) => (
              <button key={person.personId} type="button" onClick={() => onPick(person.personId, row.rowId)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${STATE_STYLE[person.status].fill} ${STATE_STYLE[person.status].text}`}>
                {person.fullName}{person.employeeCode ? ` · ${person.employeeCode}` : ""} · {STATE_STYLE[person.status].label}
              </button>
            ))}
          </div>
        );
      }}
      footer={{ label: tr("Completed"), cells: positions.map((p) => (p.required ? `${p.done} / ${p.required}` : "—")) }}
    />
  );
}
