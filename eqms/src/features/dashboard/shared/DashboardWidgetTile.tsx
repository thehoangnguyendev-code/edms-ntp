import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { GripVertical, MoveDiagonal2, Trash2, UnfoldVertical } from 'lucide-react';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import { rowsFor, widthFraction, ROW_PX, GAP_PX, type DashboardWidgetSetting } from '@/components/dashboard/dashboardLayout';
import { useLanguage } from '@/i18n';
import styles from '@/features/dashboard/shared/DashboardWidgets.module.css';

/** The element of a card that starts a drag (react-grid-layout `dragConfig.handle`). */
export const DRAG_HANDLE_CLASS = 'dashboard-drag-handle';

type Props = {
  item: DashboardWidgetSetting;
  /** The height the card has now, in rows (its own, or its measured content). */
  rows: number;
  editing: boolean;
  /** false on a narrow dashboard: the cards are only listed, so they cannot be moved or resized. */
  arrangeable: boolean;
  disabled: boolean;
  children: ReactNode;
  /** The height of the content of a card without a height of its own, in rows. */
  onMeasure: (rows: number) => void;
  /** Keyboard move: one column left/right, or one place earlier/later in reading order. */
  onKeyMove: (direction: 'left' | 'right' | 'up' | 'down') => void;
  /** Keyboard resize: one column narrower/wider, one row lower/taller. */
  onKeyResize: (dw: number, dh: number) => void;
  onAutoHeight: () => void;
  /** Takes the card off the dashboard; it stays in the Widget Library and can be added again. */
  onRemove: () => void;
};

const MOVE_KEYS: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/**
 * What a dashboard card shows inside its grid cell. While editing, a bar above the content holds the drag handle, keyboard resizing, "auto height" and remove.
 * A card without a height of its own reports the height of its content, so the grid makes it exactly that tall; a card with a height scrolls inside.
 */
export function DashboardWidgetTile({ item, rows, editing, arrangeable, disabled, children, onMeasure, onKeyMove, onKeyResize, onAutoHeight, onRemove }: Props) {
  const { tLabel, language } = useLanguage();
  const vi = language === 'vi';
  const measureRef = useRef<HTMLDivElement | null>(null);
  const auto = item.h === undefined;
  const report = useRef(onMeasure);
  report.current = onMeasure;

  useEffect(() => {
    const element = measureRef.current;
    if (!auto || !element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => report.current(rowsFor(element.offsetHeight)));
    observer.observe(element);
    report.current(rowsFor(element.offsetHeight));
    return () => observer.disconnect();
  }, [auto]);

  const heightText = auto ? (vi ? 'cao tự động' : 'auto height') : `${rows * ROW_PX + (rows - 1) * GAP_PX} px`;
  const sizeText = `${widthFraction(item.w)} · ${heightText}`;
  const keyResize = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
    if (!step || disabled) return;
    event.preventDefault();
    onKeyResize(step[0], step[1]);
  };

  return (
    <div ref={auto ? measureRef : undefined} className={cn(styles.tile, auto ? styles.autoTile : styles.fixedTile)} data-dashboard-widget={item.id}
      data-widget-w={item.w} data-widget-h={item.h}>
      {editing && (
        <div className={styles.controls}>
          <Button data-dashboard-grip size="sm" variant="ghost" disabled={disabled || !arrangeable}
            className={cn(styles.grip, arrangeable && DRAG_HANDLE_CLASS)}
            aria-label={vi ? `Di chuyển ${item.label}` : `Move ${item.label}`}
            title={tLabel('Drag to move. Arrow keys move the card one step.')}
            onKeyDown={(event) => {
              const direction = MOVE_KEYS[event.key];
              if (direction && arrangeable && !disabled) { event.preventDefault(); onKeyMove(direction); }
            }}>
            <GripVertical className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{tLabel(item.label)}</span>
          </Button>
          <div className={styles.actions}>
            {arrangeable && (
              <Button size="sm" variant="ghost" disabled={disabled} onKeyDown={keyResize}
                aria-label={vi ? `Đổi kích thước ${item.label}, đang ${sizeText}. Mũi tên trái phải đổi chiều rộng, lên xuống đổi chiều cao.` : `Resize ${item.label}, now ${sizeText}. Left and right arrows change the width, up and down the height.`}
                title={tLabel('Drag the bottom-right corner to resize; arrow keys here do it one step.')}
                className={cn(styles.keyResize, "!h-9 !w-9 shrink-0 !p-0 text-slate-500 hover:text-slate-900")}>
                <MoveDiagonal2 className="h-4 w-4" aria-hidden />
              </Button>
            )}
            {!auto && (
              <Button size="sm" variant="ghost" disabled={disabled} onClick={onAutoHeight}
                aria-label={vi ? `Chiều cao tự động cho ${item.label}` : `Auto height for ${item.label}`} title={tLabel('Auto height')}
                className="!h-9 !w-9 shrink-0 !p-0 text-slate-500 hover:text-slate-900">
                <UnfoldVertical className="h-4 w-4" aria-hidden />
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={disabled} onClick={onRemove}
              aria-label={vi ? `Bỏ ${item.label} khỏi bảng điều khiển` : `Remove ${item.label} from the dashboard`}
              title={tLabel('Remove from the dashboard')} className="!h-9 !w-9 shrink-0 !p-0 text-slate-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      )}
      <div data-dashboard-widget-body className={styles.content} inert={editing || undefined}>{children}</div>
    </div>
  );
}
