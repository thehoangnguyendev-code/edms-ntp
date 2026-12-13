import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { EXPAND_CONTENT_MOTION, useExpandTransition } from "./expandMotion";
import { cn } from "@/components/ui/utils";
import { TableEmptyState } from "./TableEmptyState";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { SkeletonTable } from "@/components/ui/loading/Skeleton";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useToast } from "@/components/ui/toast";
import { CustomColumnDrawer } from "./CustomColumnDrawer";
import { useStickyPinnedColumns } from "./useStickyPinnedColumns";
import {
  mergeSavedColumns,
  normalizeColumnOrder,
  useTableColumnPreferences,
  type CustomizableColumn,
} from "./useTableColumnPreferences";
import { useColumnReorderMotion, type ColumnMotionHandle } from "./useColumnReorderMotion";
import { useRowEntrance } from "./useRowEntrance";
import { useLanguage, tr, getCatalogLanguage } from "@/i18n";
import { closeMenuRenderGate, menuRenderGateOpen, menuTouchesRow } from "./rowRenderGate";

export type DataTableSortDirection = "asc" | "desc";

export interface DataTableColumn<T> {
  /** Stable column key; used for React reconciliation, the empty-state colspan and saved layouts. */
  id: string;
  header: React.ReactNode;
  /** Plain-text name shown in the Custom Column drawer. Falls back to `header` when it is a string. */
  label?: string;
  /** Locked columns (for example "No.") cannot be hidden or moved. */
  locked?: boolean;
  cell: (row: T, index: number) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string | ((row: T, index: number) => string);
  sort?: {
    direction?: DataTableSortDirection;
    onSort: () => void;
  };
}

export interface DataTableSelection<T> {
  /** Hide the selection column without changing the table's remaining layout. */
  visible: boolean;
  header?: React.ReactNode;
  cell: (row: T, index: number) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableAction<T> {
  header?: React.ReactNode;
  cell: (row: T, index: number) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

/** Columns already ordered and filtered for the current user, plus the pinned ids from left to right. */
export interface DataTableColumnLayout<T> {
  columns: DataTableColumn<T>[];
  pinnedIds: string[];
  /** Changes each time the person applies or resets a layout: the table then moves the columns to their new place. */
  reorderToken?: number;
  /** Lets the Custom Column control note where the columns are when a layout is applied. */
  motion?: React.MutableRefObject<ColumnMotionHandle | null>;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  getRowKey: (row: T, index: number) => React.Key;
  selection?: DataTableSelection<T>;
  action?: DataTableAction<T>;
  isLoading?: boolean;
  loadingContent?: React.ReactNode;
  emptyState?: React.ReactNode;
  pagination?: React.ReactNode;
  scrollerRef?: React.Ref<HTMLDivElement>;
  scrollProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  className?: string;
  tableClassName?: string;
  rowClassName?: string | ((row: T, index: number) => string);
  onRowClick?: (row: T, index: number) => void;
  onRowKeyDown?: (
    event: React.KeyboardEvent<HTMLTableRowElement>,
    row: T,
    index: number,
  ) => void;
  rowTabIndex?: number;
  /**
   * Shorthand for a self-contained Custom Column toolbar above the table. Prefer `columnLayout` with
   * `useCustomColumnLayout` when the control must sit on the screen's own filter row.
   */
  customizable?: { tableKey: string };
  /** Layout from `useCustomColumnLayout`. When given, the table shows `columnLayout.columns` (the visible columns in the saved order) and pins `columnLayout.pinnedIds`; `columns` is then only the default set. */
  columnLayout?: DataTableColumnLayout<T>;
  /** Controls shown above the table inside its card. */
  toolbar?: React.ReactNode;
  /**
   * Optional detail row shown directly under a data row (for example a permission breakdown).
   * `render` returns null when a row has nothing to show, which keeps that row without a detail band.
   */
  expandedRow?: {
    isExpanded: (row: T, index: number) => boolean;
    render: (row: T, index: number) => React.ReactNode;
    /** false when render() already returns a table row (for example an existing detail row component). */
    asRow?: boolean;
  };
}

const HEADER_CELL_CLASS =
  "sticky top-0 z-20 bg-slate-50 py-3 px-4 text-2xs md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b-2 border-slate-200 whitespace-nowrap";
const CELL_CLASS =
  "py-3 px-4 text-xs md:text-sm text-slate-700 border-b border-slate-200 whitespace-nowrap";
const ACTION_HEADER_CLASS =
  "sticky top-0 right-0 z-30 bg-slate-50 py-3 px-4 text-2xs md:text-xs font-bold text-slate-500 uppercase tracking-wider text-center whitespace-nowrap border-b-2 border-slate-200 before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-slate-200 shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.05)]";
const ACTION_CELL_CLASS =
  "sticky right-0 z-10 bg-white border-b border-slate-200 py-3 px-4 text-center whitespace-nowrap before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-slate-200 shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.05)] group-hover:bg-slate-50 transition-colors";

/** The row-number column: "No." or "STT" in any table. Its heading and cells are always centred, whatever a screen passed. */
const ROW_NUMBER_IDS = new Set(["no", "stt", "index", "rowno", "row-no", "row_number", "row-number", "rownumber"]);
const isRowNumberColumn = <T,>(column: DataTableColumn<T>) => {
  const label = String(column.label ?? (typeof column.header === "string" ? column.header : "")).trim().toLowerCase();
  return ROW_NUMBER_IDS.has(column.id.toLowerCase()) || label === "no" || label === "no." || label === "stt" || label === "#";
};
const numberColumnClass = <T,>(column: DataTableColumn<T>, classes?: string) =>
  isRowNumberColumn(column) ? cn((classes ?? "").replace(/\btext-(left|right|center)\b/g, ""), "text-center") : classes;

/** The detail row of a table whose `expandedRow.render` returns only the content: the row, its cell and the opening motion. */
function ExpandedRowShell({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  const transition = useExpandTransition();
  return (
    <motion.tr initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition}>
      <TableMarkup.Cell colSpan={colSpan} className="bg-slate-50 p-0">
        <motion.div {...EXPAND_CONTENT_MOTION} transition={transition} className="overflow-hidden">
          <div className="p-4">{children}</div>
        </motion.div>
      </TableMarkup.Cell>
    </motion.tr>
  );
}

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref && typeof ref === "object") (ref as React.MutableRefObject<T | null>).current = value;
}

function plainLabel<T>(column: DataTableColumn<T>, translate: (text: string) => string = (text) => text): string {
  if (column.label) return translate(column.label);
  return typeof column.header === "string" ? translate(column.header) : column.id;
}

/**
 * Per-user Custom Column state for one table. Desktop applies the saved layout; mobile always uses the
 * default columns and no pinning. Returns the ordered columns, the pinned ids, and the control to place
 * anywhere on the screen (typically the filter row).
 */
export function useCustomColumnLayout<T>(
  tableKey: string,
  columns: readonly DataTableColumn<T>[],
  action?: DataTableAction<T>,
): { layout: DataTableColumnLayout<T>; control: React.ReactNode; isDesktop: boolean } {
  const { tLabel } = useLanguage();
  const { showToast } = useToast();
  const isDesktop = useMediaQuery("(min-width: 768px)");

  const defaults = useMemo<CustomizableColumn[]>(
    () =>
      columns.map((column, index) => ({
        id: column.id,
        label: plainLabel(column, tLabel),
        visible: true,
        order: index,
        // The chevron that opens a row and the row number are fixed at the left by default; the user may unpin either.
        pinned: isRowNumberColumn(column) || column.id === "expand",
        locked: column.locked,
        rowNumber: isRowNumberColumn(column),
      })),
    [columns, getCatalogLanguage()],
  );

  const { columns: saved, saveColumns, resetColumns, changes } = useTableColumnPreferences(tableKey, defaults);
  const motion = useRef<ColumnMotionHandle | null>(null);

  // Mobile shows the default layout only: no saved order, hiding, or pinning.
  const active = isDesktop ? saved : mergeSavedColumns(defaults, []);
  const ordered = normalizeColumnOrder(active).filter((column) => column.visible);
  const byId = new Map(columns.map((column) => [column.id, column]));
  const shown = ordered
    .map((column) => byId.get(column.id))
    .filter((column): column is DataTableColumn<T> => column !== undefined);
  // Structural columns keep their position, but pinning is a separate per-user choice.
  const pinnedIds = isDesktop ? ordered.filter((column) => column.pinned).map((column) => column.id) : [];

  const fixedActionLabel = action ? tLabel(typeof action.header === "string" ? action.header : "Action") : null;

  const control = isDesktop ? (
    <CustomColumnDrawer
      columns={active}
      fixedColumns={fixedActionLabel ? [{ id: "action", label: fixedActionLabel }] : []}
      onApply={async (next) => {
        motion.current?.capture();
        if (!(await saveColumns(next))) {
          showToast({ type: "error", title: tr("Column layout not saved"), message: "The server did not accept the change. Please try again." });
        }
      }}
      onReset={async () => {
        motion.current?.capture();
        if (!(await resetColumns())) {
          showToast({ type: "error", title: tr("Column layout not reset"), message: "The server did not accept the change. Please try again." });
        }
      }}
      allowPin
    />
  ) : null;

  return { layout: { columns: shown, pinnedIds, reorderToken: changes, motion }, control, isDesktop };
}

/**
 * Canonical flat-data table for eQMS registers.
 *
 * It centralizes the visual shell, sticky headers/action column, horizontal drag scrolling,
 * loading/empty states and pagination. Pinned columns from `columnLayout` stay fixed while the table
 * scrolls horizontally on desktop. Complex editing grids and matrix tables should keep their own row
 * composition rather than being forced into this flat-row contract.
 */
export function DataTable<T>(props: DataTableProps<T>) {
  if (props.customizable) {
    return <CustomizableDataTable {...props} customizable={props.customizable} />;
  }
  return <DataTableBase {...props} />;
}

function CustomizableDataTable<T>({
  columns,
  action,
  customizable,
  ...rest
}: DataTableProps<T> & { customizable: { tableKey: string } }) {
  const { layout, control } = useCustomColumnLayout(customizable.tableKey, columns, action);
  return (
    <DataTableBase<T>
      {...rest}
      action={action}
      columns={layout.columns}
      columnLayout={layout}
      toolbar={control ? <div className="flex justify-end px-4 pt-3">{control}</div> : undefined}
    />
  );
}

interface DataTableRowProps<T> {
  rowKey: React.Key;
  row: T;
  index: number;
  columns: readonly DataTableColumn<T>[];
  visibleSelection: boolean;
  selection?: DataTableSelection<T>;
  action?: DataTableAction<T>;
  rowClassName?: string | ((row: T, index: number) => string);
  onRowClick?: (row: T, index: number) => void;
  onRowKeyDown?: (event: React.KeyboardEvent<HTMLTableRowElement>, row: T, index: number) => void;
  rowTabIndex?: number;
  layoutToken?: number;
  /** The interface language: a memoised row must be drawn again when it changes. */
  language?: string;
}

function DataTableRow<T>({ rowKey, row, index, columns, visibleSelection, selection, action, rowClassName, onRowClick, onRowKeyDown, rowTabIndex }: DataTableRowProps<T>) {
  return (
    <TableMarkup.Row
      data-table-row={String(rowKey)}
      data-record-stripe={index % 2 === 1 ? "true" : "false"}
      onClick={() => onRowClick?.(row, index)}
      onKeyDown={(event) => onRowKeyDown?.(event, row, index)}
      tabIndex={onRowClick ? rowTabIndex : undefined}
      className={cn(
        "transition-colors group hover:bg-slate-50/80",
        typeof rowClassName === "function" ? rowClassName(row, index) : rowClassName,
      )}
    >
      {visibleSelection && (
        <TableMarkup.Cell className={cn(CELL_CLASS, selection?.cellClassName)}>
          {selection?.cell(row, index)}
        </TableMarkup.Cell>
      )}
      {columns.map((column) => (
        <TableMarkup.Cell
          key={column.id}
          data-table-col={column.id}
          className={cn(
            CELL_CLASS,
            numberColumnClass(
              column,
              typeof column.cellClassName === "function" ? column.cellClassName(row, index) : column.cellClassName,
            ),
          )}
        >
          {column.cell(row, index)}
        </TableMarkup.Cell>
      ))}
      {action && (
        <TableMarkup.Cell
          data-record-action="true"
          onClick={(event) => event.stopPropagation()}
          className={cn(ACTION_CELL_CLASS, action.cellClassName)}
        >
          {action.cell(row, index)}
        </TableMarkup.Cell>
      )}
    </TableMarkup.Row>
  );
}

/**
 * A row is rendered again whenever its table is, with one exception (see rowRenderGate): in the render that only opens, moves or closes a row menu,
 * a row with the same data that the menu does not touch is left as it is. The functions a screen gives (cell, onRowClick, ...) are new on every render,
 * so they are not compared: that is why this holds only for that one render, in which nothing else changed.
 */
function sameRowWhileMenuMoves<T>(previous: DataTableRowProps<T>, next: DataTableRowProps<T>): boolean {
  return menuRenderGateOpen()
    && !menuTouchesRow(next.rowKey)
    && previous.language === next.language
    && previous.row === next.row
    && previous.index === next.index
    && previous.layoutToken === next.layoutToken
    && previous.visibleSelection === next.visibleSelection
    && previous.rowClassName === next.rowClassName
    && previous.columns.length === next.columns.length
    && previous.columns.every((column, position) => column.id === next.columns[position].id)
    && Boolean(previous.action) === Boolean(next.action);
}

const MemoRow = React.memo(DataTableRow, sameRowWhileMenuMoves) as typeof DataTableRow;

function DataTableBase<T>({
  rows,
  columns: columnsProp,
  getRowKey,
  selection,
  action,
  isLoading = false,
  loadingContent,
  emptyState,
  pagination,
  scrollerRef,
  scrollProps,
  isDragging = false,
  className,
  tableClassName,
  rowClassName,
  onRowClick,
  onRowKeyDown,
  rowTabIndex,
  toolbar,
  expandedRow,
  columnLayout,
}: DataTableProps<T>) {
  const { tLabel } = useLanguage();
  const headerText = (value: React.ReactNode) => (typeof value === "string" ? tLabel(value) : value);
  // A Custom Column layout decides which columns are shown and in what order: the table never draws the default columns beside it,
  // so a screen cannot show a column the user hid, or an order that the drawer does not list.
  const columns = columnLayout ? columnLayout.columns : columnsProp;
  const visibleSelection = selection?.visible === true;
  const colSpan =
    columns.length + (visibleSelection ? 1 : 0) + (action ? 1 : 0);

  // The scroller mounts after rows load, so it is kept as state to re-run pinning when it appears.
  // Drag-to-scroll (horizontal) belongs to the table, so every screen gets it. A screen that already runs its own useTableDragScroll
  // and passes `scrollProps` keeps using that one: two sets of handlers on the same scroller would fight.
  const ownDragScroll = useTableDragScroll();
  const screenOwnsDragScroll = scrollProps !== undefined;
  const dragging = screenOwnsDragScroll ? isDragging : ownDragScroll.isDragging;
  const dragProps = screenOwnsDragScroll ? scrollProps : ownDragScroll.dragEvents;

  // Rows already on screen stay while the next search, sort or page is fetched: the table is dimmed (after a short delay, so a fast answer never flashes) instead of being replaced by the loading block.
  // The loading block is for the first load only, when there is nothing to keep.
  const settledRows = useRef<readonly T[] | null>(null);
  if (!isLoading) settledRows.current = rows.length > 0 ? rows : null;
  const staleRows = isLoading ? settledRows.current : null;
  const showLoading = isLoading && !staleRows;
  const shownRows = staleRows ?? rows;

  // The render that a menu change caused is done: from here on every row is rendered as usual.
  useLayoutEffect(() => { queueMicrotask(closeMenuRenderGate); });

  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null);
  const attachScroller = (node: HTMLDivElement | null) => {
    setScrollerEl(node);
    assignRef(scrollerRef, node);
    ownDragScroll.scrollerRef.current = node;
  };
  useStickyPinnedColumns(columnLayout ? scrollerEl : null, columnLayout?.pinnedIds ?? [], "data-table-col");
  useColumnReorderMotion(columnLayout ? scrollerEl : null, columnLayout?.pinnedIds ?? [], columnLayout?.reorderToken, columnLayout?.motion);
  useRowEntrance(scrollerEl, shownRows.map((row, index) => String(getRowKey(row, index))), !isLoading);

  return (
    <div
      className={cn(
        "relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-300",
        className,
      )}
    >
      {!showLoading && toolbar}
      {showLoading ? (
        // The first load, with nothing to keep on screen: a placeholder with the shape of the table instead of a spinner, so the page does not
        // jump when the rows arrive. A screen that needs something else passes `loadingContent`.
        loadingContent ?? <SkeletonTable rows={8} columns={Math.max(columns.length, 2)} className="rounded-none border-0" />
      ) : (
        <div
          ref={attachScroller}
          aria-busy={staleRows ? true : undefined}
          className={cn(
            "flex-1 overflow-x-auto overflow-y-hidden scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-slate-50 hover:scrollbar-thumb-slate-400 transition-opacity duration-150",
            staleRows && "pointer-events-none opacity-60 delay-150",
            dragging ? "cursor-grabbing select-none" : "cursor-grab",
          )}
          {...dragProps}
        >
          <TableMarkup.Root
            data-record-table="true"
            className={cn(
              "w-full min-w-max border-separate border-spacing-0 text-left",
              tableClassName,
            )}
          >
            <TableMarkup.Head>
              <TableMarkup.Row>
                {visibleSelection && (
                  <TableMarkup.HeaderCell className={cn(HEADER_CELL_CLASS, "w-9", selection?.headerClassName)}>
                    {selection?.header}
                  </TableMarkup.HeaderCell>
                )}
                {columns.map((column) => (
                  <TableMarkup.HeaderCell
                    key={column.id}
                    data-table-col={column.id}
                    onClick={column.sort?.onSort}
                    aria-sort={
                      column.sort
                        ? column.sort.direction === "asc"
                          ? "ascending"
                          : column.sort.direction === "desc"
                            ? "descending"
                            : "none"
                        : undefined
                    }
                    className={cn(
                      HEADER_CELL_CLASS,
                      column.sort && "group",
                      numberColumnClass(column, column.headerClassName),
                    )}
                  >
                    {column.sort ? (
                      <button
                        type="button"
                        onClick={(event) => { event.stopPropagation(); column.sort?.onSort(); }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-sm uppercase tracking-wider transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                          isRowNumberColumn(column) ? "justify-center" : "justify-between",
                        )}
                      >
                        <span className="truncate">{headerText(column.header)}</span>
                        <span className="flex flex-col text-slate-500 flex-shrink-0 group-hover:text-slate-700 transition-colors" aria-hidden="true">
                          <ChevronUp
                            className={cn(
                              "h-3 w-3 -mb-1",
                              column.sort.direction === "asc" &&
                                "text-emerald-600",
                            )}
                          />
                          <ChevronDown
                            className={cn(
                              "h-3 w-3",
                              column.sort.direction === "desc" &&
                                "text-emerald-600",
                            )}
                          />
                        </span>
                      </button>
                    ) : (
                      headerText(column.header)
                    )}
                  </TableMarkup.HeaderCell>
                ))}
                {action && (
                  <TableMarkup.HeaderCell
                    className={cn(ACTION_HEADER_CLASS, action.headerClassName)}
                  >
                    {headerText(action.header ?? "Action")}
                  </TableMarkup.HeaderCell>
                )}
              </TableMarkup.Row>
            </TableMarkup.Head>
            <TableMarkup.Body className="bg-white [&>tr:last-child>td]:border-b-0">
              {shownRows.length === 0 ? (
                <TableMarkup.Row>
                  <TableMarkup.Cell
                    colSpan={colSpan}
                    className="py-12 text-center border-b border-slate-200"
                  >
                    {emptyState ?? <TableEmptyState />}
                  </TableMarkup.Cell>
                </TableMarkup.Row>
              ) : (
                shownRows.map((row, index) => (
                  <React.Fragment key={getRowKey(row, index)}>
                    <MemoRow
                      rowKey={getRowKey(row, index)}
                      row={row}
                      index={index}
                      columns={columns}
                      visibleSelection={visibleSelection}
                      selection={selection}
                      action={action}
                      rowClassName={rowClassName}
                      onRowClick={onRowClick}
                      onRowKeyDown={onRowKeyDown}
                      rowTabIndex={rowTabIndex}
                      layoutToken={columnLayout?.reorderToken}
                      language={getCatalogLanguage()}
                    />
                    {/* The detail row opens and closes with a motion. It is mounted only while expanded, so the presence
                        boundary has to be HERE: a boundary inside the detail component would be unmounted with it and
                        could never play the closing motion (nor, with `initial={false}`, the opening one). */}
                    <AnimatePresence initial={false}>
                      {expandedRow?.isExpanded(row, index) &&
                        (expandedRow.asRow === false ? (
                          <React.Fragment key={`expanded-${getRowKey(row, index)}`}>
                            {expandedRow.render(row, index)}
                          </React.Fragment>
                        ) : (
                          <ExpandedRowShell key={`expanded-${getRowKey(row, index)}`} colSpan={colSpan}>
                            {expandedRow.render(row, index)}
                          </ExpandedRowShell>
                        ))}
                    </AnimatePresence>
                  </React.Fragment>
                ))
              )}
            </TableMarkup.Body>
          </TableMarkup.Root>
        </div>
      )}
      {shownRows.length > 0 && (!isLoading || staleRows) && pagination}
    </div>
  );
}
