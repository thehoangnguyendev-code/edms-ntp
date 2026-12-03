import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useSortable } from '@dnd-kit/react/sortable';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { GripVertical, MoveDiagonal2, Trash2, UnfoldVertical } from 'lucide-react';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import {
  DASHBOARD_MAX_ROWS, DASHBOARD_MIN_ROWS, DASHBOARD_ROW_PX, DASHBOARD_WIDTHS, WIDTH_FRACTION, WIDTH_SPAN,
  type DashboardWidgetSetting, type DashboardWidgetWidth,
} from './dashboardLayout';
import { useLanguage } from '@/i18n';
import styles from './DashboardWidgets.module.css';

type SizePatch = { width?: DashboardWidgetWidth; height?: number | undefined };
type Props = {
  item: DashboardWidgetSetting; editing: boolean; disabled: boolean; sorting: boolean; resizeVersion: number; index: number; children: ReactNode;
  /** A new width and/or height; `animate` is true for a keyboard step, false while the corner follows the pointer. */
  onResize: (patch: SizePatch, animate: boolean) => void;
  onMove: (delta: number) => void;
  /** Takes the card off the dashboard; it stays in the Widget Library and can be added again. */
  onRemove: () => void;
};

// a spring: quick to start, soft to stop, so a card glides to its new size while the corner is still moving
const resizeMotion = { layout: { type: 'spring' as const, stiffness: 520, damping: 44, mass: 0.9 } };
const EASE = [0.22, 1, 0.36, 1] as const;
const clampRows = (rows: number) => Math.max(DASHBOARD_MIN_ROWS, Math.min(DASHBOARD_MAX_ROWS, rows));

/** The columns the grid has now: 1 (narrow), 2 (mid-size) or 12 (wide); with their width and the gap between them. */
function gridColumns(grid: HTMLElement | null) {
  if (!grid) return { count: 1, track: 0, gap: 0 };
  const style = getComputedStyle(grid);
  const tracks = style.gridTemplateColumns.split(' ').filter(Boolean);
  return { count: tracks.length, track: parseFloat(tracks[0]) || 0, gap: parseFloat(style.columnGap) || 0 };
}

/** The saved width nearest to a width in pixels. On two columns a card keeps its finer width while it stays on the same side of half. */
function widthNear(px: number, grid: HTMLElement | null, current: DashboardWidgetWidth): DashboardWidgetWidth {
  const { count, track, gap } = gridColumns(grid);
  if (count < 2 || track <= 0) return current;
  const span = Math.max(1, Math.min(count, Math.round((px + gap) / (track + gap))));
  if (count === 2) {
    const wide = WIDTH_SPAN[current] > 6;
    return span === 2 ? (wide ? current : 'full') : (wide ? 'half' : current);
  }
  return DASHBOARD_WIDTHS.reduce((best, width) => (Math.abs(WIDTH_SPAN[width] - span) < Math.abs(WIDTH_SPAN[best] - span) ? width : best), current);
}

/** One step wider or narrower: through every saved width on a wide grid, between half and full on two columns. */
function widthStep(current: DashboardWidgetWidth, delta: number, grid: HTMLElement | null): DashboardWidgetWidth {
  if (gridColumns(grid).count === 2) return delta > 0 ? (WIDTH_SPAN[current] > 6 ? current : 'full') : (WIDTH_SPAN[current] > 6 ? 'half' : current);
  const index = DASHBOARD_WIDTHS.indexOf(current) + delta;
  return DASHBOARD_WIDTHS[Math.max(0, Math.min(DASHBOARD_WIDTHS.length - 1, index))];
}

/** Keep Motion's resize projection inside the element controlled by dnd-kit. */
export function DashboardWidgetTile({ item, editing, disabled, sorting, resizeVersion, index, children, onResize, onMove, onRemove }: Props) {
  const { tLabel, language } = useLanguage();
  const vi = language === 'vi';
  const reduced = useReducedMotion();
  const [resizing, setResizing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const tileRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const start = useRef<{ x: number; y: number; width: number; height: number; tileHeight: number; maxWidth: number } | null>(null);
  // the outline that follows the finger or pointer one to one; drawn in a frame callback, not through React state
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const frame = useRef(0);
  const { ref, handleRef, isDragSource } = useSortable({
    id: item.id, index, disabled: !editing || disabled,
    transition: reduced ? null : { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', idle: false },
  });
  const setTile = (element: HTMLDivElement | null) => { tileRef.current = element; ref(element); };
  const grid = () => tileRef.current?.parentElement ?? null;
  const contentRows = () => clampRows(Math.round((contentRef.current?.offsetHeight ?? 0) / DASHBOARD_ROW_PX));
  const busy = disabled || sorting || resizing;
  // the corner stays live while cards glide, or a finger would lose it halfway through a drag
  const cornerOff = disabled || sorting;

  const beginResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (busy || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const tile = tileRef.current, area = grid();
    const room = tile && area ? area.getBoundingClientRect().right - tile.getBoundingClientRect().left : 0;
    start.current = { x: event.clientX, y: event.clientY, width: tile?.offsetWidth ?? 0, height: contentRef.current?.offsetHeight ?? 0, tileHeight: tile?.offsetHeight ?? 0, maxWidth: room };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'nwse-resize';
    setDragging(true);
  };
  const followResize = (event: PointerEvent<HTMLButtonElement>) => {
    const from = start.current;
    if (!from) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    const ghostWidth = Math.max(120, Math.min(from.maxWidth || Infinity, from.width + dx));
    const ghostHeight = Math.max(DASHBOARD_MIN_ROWS * DASHBOARD_ROW_PX, from.tileHeight + dy);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (ghostRef.current) { ghostRef.current.style.width = `${ghostWidth}px`; ghostRef.current.style.height = `${ghostHeight}px`; }
      if (readoutRef.current) readoutRef.current.style.transform = `translate(${ghostWidth}px, ${ghostHeight}px)`;
    });
    const width = widthNear(ghostWidth, grid(), item.width);
    // the height stays automatic until the corner has really moved up or down
    const height = Math.abs(dy) < 8 && item.height === undefined ? undefined : clampRows(Math.round((from.height + dy) / DASHBOARD_ROW_PX));
    // the card itself moves only when it reaches another size of the grid, and glides there
    if (width !== item.width || height !== item.height) onResize({ width, height }, !reduced);
  };
  const endResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    start.current = null;
    cancelAnimationFrame(frame.current);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    setDragging(false);
  };
  const keyResize = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (busy) return;
    const horizontal = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const vertical = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (horizontal) {
      event.preventDefault();
      const width = widthStep(item.width, horizontal, grid());
      if (width !== item.width) onResize({ width }, true);
    } else if (vertical) {
      event.preventDefault();
      const height = clampRows((item.height ?? contentRows()) + vertical);
      if (height !== item.height) onResize({ height }, true);
    }
  };

  const heightText = item.height === undefined ? (vi ? 'cao tự động' : 'auto height') : `${item.height * DASHBOARD_ROW_PX} px`;
  const sizeText = `${WIDTH_FRACTION[item.width]} · ${heightText}`;
  const style = { '--span': WIDTH_SPAN[item.width], '--rows': item.height } as CSSProperties;

  return <div ref={setTile} data-dashboard-widget={item.id} data-widget-width={item.width} data-widget-height={item.height}
    data-widget-resizing={resizing || undefined} style={style}
    className={cn(styles.tile, WIDTH_SPAN[item.width] > 6 && styles.wide, item.height !== undefined && styles.fixed)}>
    <motion.div className={cn(styles.surface, editing && styles.editing)}
      layout={!sorting && !reduced} layoutDependency={resizeVersion}
      transition={resizeMotion}
      onLayoutAnimationStart={() => setResizing(true)} onLayoutAnimationComplete={() => setResizing(false)}>
      <div className={styles.body}>
        <motion.div layout={!sorting && !reduced ? 'position' : false} layoutDependency={resizeVersion} transition={resizeMotion}
          hidden={!editing} className={editing ? styles.controls : 'hidden'}>
          <Button ref={handleRef} data-dashboard-grip size="sm" variant="ghost" className={styles.grip}
            aria-label={vi ? `Di chuyển ${item.label}` : `Move ${item.label}`} title={tLabel("Drag to move. Space to pick up, arrow keys to move, Space to drop, Escape to cancel.")} disabled={disabled || resizing}
            onKeyDown={event => {
              // Direct arrow movement remains a shortcut when no sensor operation is active.
              if (!isDragSource && !sorting && ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) {
                event.preventDefault(); onMove(event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
              }
            }}><GripVertical className="h-4 w-4 shrink-0" /><span className="truncate">{tLabel(item.label)}</span></Button>
          <div className={styles.sizes}>
            {item.height !== undefined && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResize({ height: undefined }, true)}
                aria-label={vi ? `Chiều cao tự động cho ${item.label}` : `Auto height for ${item.label}`} title={tLabel('Auto height')}
                className="!h-9 !w-9 shrink-0 !p-0 text-slate-500 hover:text-slate-900">
                <UnfoldVertical className="h-4 w-4" aria-hidden />
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy} onClick={onRemove}
              aria-label={vi ? `Bỏ ${item.label} khỏi bảng điều khiển` : `Remove ${item.label} from the dashboard`}
              title={tLabel('Remove from the dashboard')} className="!h-9 !w-9 shrink-0 !p-0 text-slate-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </motion.div>
        <motion.div ref={contentRef} layout={!sorting && !reduced ? 'position' : false} layoutDependency={resizeVersion} transition={resizeMotion}
          data-dashboard-widget-body className={styles.content} inert={editing || undefined}>{children}</motion.div>
      </div>
    </motion.div>
    {editing && (
      <>
        {/* the corner: drag to resize (width snaps to the grid, height to rows of 80 px); arrow keys do the same one step at a time */}
        <motion.button type="button" className={cn(styles.resize, dragging && styles.resizeActive)} data-dashboard-resize disabled={cornerOff}
          initial={reduced ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, ease: EASE }}
          aria-label={vi ? `Đổi kích thước ${item.label}, đang ${sizeText}. Mũi tên trái phải đổi chiều rộng, lên xuống đổi chiều cao.` : `Resize ${item.label}, now ${sizeText}. Left and right arrows change the width, up and down the height.`}
          title={tLabel('Drag to resize')}
          onPointerDown={beginResize} onPointerMove={followResize} onPointerUp={endResize} onPointerCancel={endResize} onKeyDown={keyResize}>
          <MoveDiagonal2 className="h-3.5 w-3.5" aria-hidden />
        </motion.button>
        <AnimatePresence>
          {dragging && (
            <motion.div key="ghost" ref={ghostRef} className={styles.ghost} aria-hidden
              initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }} transition={{ duration: 0.15 }}
              style={{ width: start.current?.width, height: start.current?.tileHeight }}>
              <span ref={readoutRef} className={styles.readoutAnchor} style={{ transform: `translate(${start.current?.width ?? 0}px, ${start.current?.tileHeight ?? 0}px)` }}>
                <motion.span key={sizeText} className={styles.readout} initial={reduced ? false : { scale: 0.85, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.18, ease: EASE }}>{sizeText}</motion.span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    )}
  </div>;
}
