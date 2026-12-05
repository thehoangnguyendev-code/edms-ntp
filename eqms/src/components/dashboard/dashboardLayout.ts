/**
 * The dashboard is a grid of 12 columns (react-grid-layout). A card has a place (x, y) and a size (w columns, h rows); a card without a height is as tall as
 * its content (measured). Older saved layouts kept only an order, a width (half, full, …) and an optional height in rows of 80 px: they are read by laying the
 * cards out in that order, row after row.
 */
export const GRID_COLS = 12;
/** One grid row is 8 px and rows are 16 px apart, so a height step is 24 px. */
export const ROW_PX = 8;
export const GAP_PX = 16;
export const MIN_W = 3;
export const MIN_H = 4;
export const MAX_H = 200;
/** The narrowest dashboard on which cards are arranged freely; narrower, they are listed in two columns or one. */
export const FREE_GRID_MIN_PX = 1024;

export type DashboardWidgetSetting = { id: string; label: string; visible: boolean; x: number; y: number; w: number; h?: number };
/** What is saved per card. */
export type SavedDashboardWidget = { id: string; visible: boolean; x: number; y: number; w: number; h?: number };

/** Rows needed for a height in pixels. */
export const rowsFor = (px: number) => Math.max(MIN_H, Math.min(MAX_H, Math.ceil((px + GAP_PX) / (ROW_PX + GAP_PX))));

/** Width in columns of the sizes older layouts saved. */
const LEGACY_SPAN: Record<string, number> = { quarter: 3, third: 4, half: 6, 'two-thirds': 8, 'three-quarters': 9, full: 12 };
export const spanOf = (width: unknown) => (typeof width === 'string' ? LEGACY_SPAN[width] : undefined);
/** How a width reads to a person: 1/4 … 1/1, else n/12. */
export const widthFraction = (w: number) => ({ 3: '1/4', 4: '1/3', 6: '1/2', 8: '2/3', 9: '3/4', 12: '1/1' } as Record<number, string>)[w] ?? `${w}/12`;

const int = (value: unknown, min: number, max: number) => (Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : undefined);

/**
 * Places cards given in order and with a width, row after row (a card that does not fit goes to the next row). y is only an order here: the grid moves every
 * card up as far as it can, so real heights are not needed.
 */
export function flowLayout<T extends { w: number }>(items: T[]): Array<T & { x: number; y: number }> {
  let x = 0, y = 0;
  return items.map((item) => {
    const w = Math.max(1, Math.min(GRID_COLS, item.w));
    if (x + w > GRID_COLS) { x = 0; y += 1; }
    const placed = { ...item, w, x, y };
    x += w;
    return placed;
  });
}

/** A saved card read safely: the new shape (x, y, w, h) or the older one (width, height in rows of 80 px); anything else is ignored. */
export function readSaved(value: unknown): { id: string; visible: boolean; w: number; h?: number; x?: number; y?: number } | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || typeof item.visible !== 'boolean') return null;
  const w = int(item.w, 1, GRID_COLS);
  if (w !== undefined) {
    const x = int(item.x, 0, GRID_COLS - 1), y = int(item.y, 0, 100000);
    if (x === undefined || y === undefined || x + w > GRID_COLS) return null;
    return { id: item.id, visible: item.visible, x, y, w, h: int(item.h, MIN_H, MAX_H) };
  }
  const span = spanOf(item.width);
  if (span === undefined) return null;
  const rows80 = int(item.height, 2, 16);
  return { id: item.id, visible: item.visible, w: span, h: rows80 === undefined ? undefined : rowsFor(rows80 * 80) };
}

export const toSavedWidget = ({ id, visible, x, y, w, h }: SavedDashboardWidget): SavedDashboardWidget =>
  h === undefined ? { id, visible, x, y, w } : { id, visible, x, y, w, h };

/** Cards in reading order: top to bottom, then left to right. */
export const readingOrder = <T extends { x: number; y: number }>(items: T[]) => [...items].sort((a, b) => a.y - b.y || a.x - b.x);
