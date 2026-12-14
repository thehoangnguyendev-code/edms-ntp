import { Fragment, useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { EXPAND_CONTENT_MOTION, useExpandTransition } from "@/components/ui/table/expandMotion";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { GROUPS } from "@/features/training-activities/matrices/components/TrainingMatrixGrid";
import { useGroupMotion, useMatrixFrame } from "@/features/training-activities/matrices/components/useGroupMotion";
import type { CompletionColumn } from "@/api/trainingActivities";
import { tr } from "@/i18n";

const TH = "border-b border-r border-slate-200 px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide md:text-xs";
const TD = "border-b border-r border-slate-200 bg-white px-2 group-hover:bg-slate-50";
// The same widths and pinning as the matrix of a Training Matrix version: below md nothing is pinned, three columns would fill a phone.
const COL_NO = "w-8 min-w-8 md:w-12 md:min-w-12 md:sticky md:left-0";
const COL_CODE = "w-[84px] min-w-[84px] md:w-[120px] md:min-w-[120px] md:sticky md:left-12";
const COL_TITLE = "w-36 min-w-36 md:w-[260px] md:min-w-[260px] md:sticky md:left-[168px] matrix-edge-left";
// The last column of the form of APD.0011 / APD.0118, pinned to the right so that it stays in view however many people stand before it.
const COL_ANNUAL = "w-[88px] min-w-[88px] border-l md:w-[104px] md:min-w-[104px] md:sticky md:right-0";

export interface MatrixHeader { key: string; className: string; content: ReactNode; title?: string; onMouseEnter?: () => void }

/**
 * The frame of Matrix completion. It borrows the reading aids of the matrix of a Training Matrix version (pinned No, Code and Subject / Title, the three groups of
 * SOP.0003 5.3.1 that open and close) but shows only what completion needs (SOP.0003 5.3.8): who has done each item and who has not. What stands between the
 * subject and the last column, "Annual training required", is the caller's. Nothing is calculated here.
 */
export function CompletionMatrix({ rows, headers, groupHeader, renderCells, expandedRow, footer, tableClassName, columnClassName, loading, listKey }: {
  rows: CompletionColumn[];
  headers: MatrixHeader[];
  /** One cell over all the headers of the caller ("Work Position" over the people). */
  groupHeader?: ReactNode;
  /** The cells of one row of the matrix, one per header. */
  renderCells: (row: CompletionColumn) => ReactNode;
  /** A line under a row, for the row that is opened. */
  expandedRow?: (row: CompletionColumn) => ReactNode;
  /** One total per header, pinned at the bottom. */
  footer?: { label: string; cells: ReactNode[] };
  tableClassName: string;
  /** Width of each column of the caller, when they share the room left by the pinned columns. */
  columnClassName?: string;
  loading?: boolean;
  /** Changes when the columns are another list, which then starts at its left edge. */
  listKey?: string;
}) {
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const { collapsed, closing, toggle } = useGroupMotion(scrollerRef);
  useMatrixFrame(scrollerRef);
  const transition = useExpandTransition();

  useEffect(() => { if (scrollerRef.current) scrollerRef.current.scrollLeft = 0; }, [listKey, scrollerRef]);

  const span = 4 + headers.length;
  const headerCells = headers.map((h) => <TableMarkup.HeaderCell key={h.key} title={h.title} onMouseEnter={h.onMouseEnter} className={`border-b border-r border-slate-200 px-1 py-2 align-middle md:px-2 ${h.className}`}>{h.content}</TableMarkup.HeaderCell>);
  const rowSpan = groupHeader ? 2 : undefined;
  const numbered = new Map(GROUPS.flatMap((g) => rows.filter((r) => r.group === g.id)).map((r, i) => [r.rowId, i + 1]));
  return (
    <div ref={scrollerRef} {...dragEvents} aria-busy={loading} className={`max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm [container-type:inline-size] transition-opacity ${isDragging ? "cursor-grabbing select-none" : "cursor-grab"} ${loading ? "opacity-60" : ""}`}>
      <TableMarkup.Root className={`border-separate border-spacing-0 text-sm ${tableClassName}`} style={{ "--matrix-role-count": Math.max(headers.length, 1) } as React.CSSProperties}>
        {columnClassName && (
          <TableMarkup.ColumnGroup>
            <TableMarkup.Column /><TableMarkup.Column /><TableMarkup.Column />
            {headers.map((h) => <TableMarkup.Column key={h.key} className={columnClassName} />)}
            <TableMarkup.Column />
          </TableMarkup.ColumnGroup>
        )}
        <TableMarkup.Head className="sticky top-0 z-30">
          <TableMarkup.Row>
            <TableMarkup.HeaderCell rowSpan={rowSpan} className={`${TH} ${COL_NO} z-40 bg-slate-50 text-slate-600`}>{tr("No.")}</TableMarkup.HeaderCell>
            <TableMarkup.HeaderCell rowSpan={rowSpan} className={`${TH} ${COL_CODE} z-40 md:px-3 bg-slate-50 text-slate-600`}>{tr("Code")}</TableMarkup.HeaderCell>
            <TableMarkup.HeaderCell rowSpan={rowSpan} className={`${TH} ${COL_TITLE} z-40 md:px-3 bg-slate-50 text-slate-600`}>{tr("Subject / Title")}</TableMarkup.HeaderCell>
            {groupHeader
              ? <TableMarkup.HeaderCell colSpan={headers.length} className={`${TH} bg-emerald-50 text-emerald-900`}><span className="sticky left-3 block w-[min(100%,calc(100cqw-var(--matrix-fixed-width)))] md:left-[428px]">{groupHeader}</span></TableMarkup.HeaderCell>
              : headerCells}
            <TableMarkup.HeaderCell rowSpan={rowSpan} className={`${TH} ${COL_ANNUAL} z-40 bg-slate-50 text-slate-600`}>{tr("Annual training required")}</TableMarkup.HeaderCell>
          </TableMarkup.Row>
          {groupHeader && <TableMarkup.Row>{headerCells}</TableMarkup.Row>}
        </TableMarkup.Head>
        <TableMarkup.Body>
          {GROUPS.map((g) => {
            const part = rows.filter((r) => r.group === g.id);
            if (part.length === 0) return null;
            const closed = collapsed.includes(g.id);
            return (
              <Fragment key={g.id}>
                <TableMarkup.Row data-matrix-heading={g.id}>
                  <TableMarkup.Cell colSpan={span} className={`sticky top-[var(--matrix-head,0px)] z-[28] border-b border-slate-200 px-3 py-2 ${g.heading}`}>
                    <div className="sticky left-3 flex w-[min(100%,56rem)] flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span aria-hidden="true" className="matrix-edge-left pointer-events-none absolute -bottom-2 -top-2 left-[416px] hidden w-0 md:block" />
                      <span aria-hidden="true" className={`h-4 w-1 self-center rounded-full ${g.bar}`} />
                      <button type="button" aria-expanded={!closed && closing !== g.id} aria-label={`${closed ? tr("Expand") : tr("Collapse")} ${g.title}`} onClick={() => toggle(g.id)} className={`self-center ${g.ink}`}><span className={`block transition-transform duration-[400ms] ease-in-out motion-reduce:transition-none ${closed || closing === g.id ? "-rotate-90" : ""}`}><ChevronDown className="h-4 w-4" /></span></button>
                      <span className={`text-xs font-semibold ${g.ink}`}>{g.title}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-2xs font-medium text-slate-700">{part.length}</span>
                    </div>
                  </TableMarkup.Cell>
                </TableMarkup.Row>
                {!closed && part.map((r) => {
                  const under = expandedRow?.(r);
                  return (
                    <Fragment key={r.rowId}>
                      <TableMarkup.Row data-matrix-group={g.id} className="group">
                        <TableMarkup.Cell className={`${TD} ${COL_NO} z-20 text-center text-xs font-medium text-slate-700`}><div className="py-1.5">{numbered.get(r.rowId)}</div></TableMarkup.Cell>
                        <TableMarkup.Cell className={`${TD} ${COL_CODE} z-20 text-[11px] font-medium text-slate-700 md:px-3 md:text-xs`}><div className="py-1.5">{r.code || <span aria-hidden="true" className="text-slate-400">—</span>}</div></TableMarkup.Cell>
                        <TableMarkup.Cell className={`${TD} ${COL_TITLE} z-20 text-[11px] font-medium text-slate-900 md:px-3 md:text-xs`}><div className="whitespace-normal py-1.5 leading-snug">{r.title}</div></TableMarkup.Cell>
                        {renderCells(r)}
                        <TableMarkup.Cell className={`${TD} ${COL_ANNUAL} z-20 text-center text-xs font-medium text-slate-700`}>{r.annual ? tr("Yes") : tr("No")}</TableMarkup.Cell>
                      </TableMarkup.Row>
                      {/* The motion of every expandable row of the application: the row fades while its content grows or closes. */}
                      <AnimatePresence initial={false}>
                        {under && (
                          <motion.tr data-matrix-group={g.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} className="bg-slate-50/60">
                            <TableMarkup.Cell colSpan={span} className="border-b border-slate-200 p-0">
                              <motion.div {...EXPAND_CONTENT_MOTION} transition={transition} className="overflow-hidden">
                                <div className="px-4 py-3">{under}</div>
                              </motion.div>
                            </TableMarkup.Cell>
                          </motion.tr>
                        )}
                      </AnimatePresence>
                    </Fragment>
                  );
                })}
              </Fragment>
            );
          })}
          <TableMarkup.Row data-matrix-fill aria-hidden="true"><TableMarkup.Cell colSpan={span} className="h-0 p-0" /></TableMarkup.Row>
        </TableMarkup.Body>
        {footer && (
          <TableMarkup.Foot className="sticky bottom-0 z-30">
            <TableMarkup.Row>
              <TableMarkup.Cell colSpan={3} style={{ left: 0 }} className="md:sticky matrix-edge-left z-40 border-r border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 shadow-[0_-1px_0_0_#e2e8f0]">{footer.label}</TableMarkup.Cell>
              {footer.cells.map((cell, i) => <TableMarkup.Cell key={headers[i]?.key ?? i} className="border-r border-slate-200 bg-slate-50 px-1 py-2 text-center text-xs font-semibold text-slate-700 shadow-[0_-1px_0_0_#e2e8f0]">{cell}</TableMarkup.Cell>)}
              <TableMarkup.Cell className={`${COL_ANNUAL} z-30 bg-slate-50 shadow-[0_-1px_0_0_#e2e8f0]`} />
            </TableMarkup.Row>
          </TableMarkup.Foot>
        )}
      </TableMarkup.Root>
    </div>
  );
}
