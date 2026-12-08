import { useState, type ReactNode } from "react";
import { Check, Clock, RefreshCw, TriangleAlert, X } from "lucide-react";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { CompletionMatrix } from "@/features/training-activities/compliance/components/CompletionMatrix";
import type { CompletionCell, CompletionColumn, CompletionPerson, CompletionState } from "@/api/trainingActivities";
import { tr } from "@/i18n";

/** How each state looks: the colour of its icon in the matrix (`mark`), and the tint of the chip that names a person (`fill`, `text`). */
export const STATE_STYLE: Record<CompletionState, { label: string; mark: string; fill: string; text: string; icon: ReactNode }> = {
  QUALIFIED: { get label() { return tr("Qualified"); }, mark: "text-emerald-600", fill: "bg-emerald-50", text: "text-emerald-700", icon: <Check className="h-4 w-4" strokeWidth={3} /> },
  IN_PROGRESS: { get label() { return tr("In Progress"); }, mark: "text-sky-600", fill: "bg-sky-50", text: "text-sky-700", icon: <Clock className="h-4 w-4" strokeWidth={2.5} /> },
  UPDATE_NEEDED: { get label() { return tr("Update needed"); }, mark: "text-amber-600", fill: "bg-amber-50", text: "text-amber-700", icon: <TriangleAlert className="h-4 w-4" strokeWidth={2.5} /> },
  DUE: { get label() { return tr("Annual due"); }, mark: "text-orange-600", fill: "bg-orange-50", text: "text-orange-700", icon: <RefreshCw className="h-4 w-4" strokeWidth={2.5} /> },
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
export function CompletionKey({ notRequired = true }: { notRequired?: boolean }) {
  return (
    <ul className="flex w-full flex-col items-start gap-1.5 text-slate-600 md:w-auto md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-x-4" aria-label={tr("Legend")}>
      {STATE_ORDER.filter((s) => notRequired || s !== "NOT_REQUIRED").map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center"><Mark status={s} /></span>{STATE_STYLE[s].label}</li>
      ))}
    </ul>
  );
}

/**
 * By person: the rows of the effective matrix against the people of the Work Position, laid out as the matrix of a Training Matrix version with a person where
 * it has a Work Position. People load a page at a time as the matrix is scrolled sideways. Every state comes from the server.
 */
export function CompletionHeatmap({ people, columns, onPick, loading, loadingMore, onNearEnd }: {
  people: CompletionPerson[];
  columns: CompletionColumn[];
  onPick: (person: CompletionPerson, column: CompletionColumn, cell: CompletionCell) => void;
  loading?: boolean;
  /** The next page of people is on its way. */
  loadingMore?: boolean;
  /** The scroll is near the last person loaded: the caller loads the next page if there is one. */
  onNearEnd?: () => void;
}) {
  const [hot, setHot] = useState<string>();
  return (
    <>
      <CompletionMatrix
        rows={columns}
        listKey={people[0]?.personId}
        loading={loading}
        onNearEnd={onNearEnd}
        tableClassName="w-max min-w-full [--matrix-fixed-width:260px] md:[--matrix-fixed-width:428px]"
        columnClassName="w-[max(80px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))] md:w-[max(112px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))]"
        headers={people.map((p) => ({
          key: p.personId,
          title: p.fullName,
          onMouseEnter: () => setHot(p.personId),
          className: `w-20 min-w-20 md:w-28 md:min-w-28 ${hot === p.personId ? "bg-emerald-100" : "bg-emerald-50"}`,
          content: (
            <div className="flex min-h-12 w-full flex-col items-center justify-center text-center md:min-h-14">
              <span className="break-words text-[10px] font-semibold leading-4 text-emerald-900 [overflow-wrap:anywhere] md:text-[11px]">{p.fullName}</span>
              {p.employeeCode && <span className="text-[10px] font-normal text-slate-500">{p.employeeCode}</span>}
              {(p.openReviews?.length ?? 0) > 0 && <span className="mt-0.5 rounded bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800" title={tr("A training review of this person is still open")}>{tr("Review open")}</span>}
            </div>
          ),
        }))}
        renderCells={(row) => people.map((p) => {
          const cell = p.cells[row.rowId];
          const tint = `border-b border-r border-slate-200 p-0 text-center group-hover:bg-slate-50 ${hot === p.personId ? "bg-slate-100" : ""}`;
          if (!cell || cell.status === "NOT_REQUIRED") {
            return <TableMarkup.Cell key={p.personId} onMouseEnter={() => setHot(p.personId)} className={tint}><span className="mx-auto flex h-8 w-9 items-center justify-center md:h-9 md:w-11" aria-label={tr("Not required")}><Mark status="NOT_REQUIRED" /></span></TableMarkup.Cell>;
          }
          const { label } = STATE_STYLE[cell.status];
          return (
            <TableMarkup.Cell key={p.personId} onMouseEnter={() => setHot(p.personId)} className={tint}>
              <button type="button" title={`${label}: ${row.title}`} aria-label={`${label}: ${p.fullName}, ${row.title}`} onClick={() => onPick(p, row, cell)}
                className="mx-auto flex h-8 w-9 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 md:h-9 md:w-11">
                <Mark status={cell.status} />
              </button>
            </TableMarkup.Cell>
          );
        })}
        footer={{
          label: tr("Completed"),
          cells: people.map((p) => <>{p.done} / {p.required}{p.eligibleForAssignment && <span className="block font-medium text-emerald-700">{tr("ready")}</span>}</>),
        }}
      />
      {loadingMore && <p className="text-center text-xs text-slate-500">{tr("Loading more people…")}</p>}
    </>
  );
}
