import { move } from '@dnd-kit/helpers';
import type { DragEndEvent } from '@dnd-kit/react';

/**
 * Width of a card in twelfths of a wide dashboard (1/4 = 3 … full = 12). On a mid-size screen the grid has two columns, so a card of
 * half or less takes one and a wider card takes both; on a narrow screen every card is full width.
 */
export const DASHBOARD_WIDTHS = ['quarter', 'third', 'half', 'two-thirds', 'three-quarters', 'full'] as const;
export type DashboardWidgetWidth = (typeof DASHBOARD_WIDTHS)[number];
export const WIDTH_SPAN: Record<DashboardWidgetWidth, number> = { quarter: 3, third: 4, half: 6, 'two-thirds': 8, 'three-quarters': 9, full: 12 };
export const WIDTH_FRACTION: Record<DashboardWidgetWidth, string> = { quarter: '1/4', third: '1/3', half: '1/2', 'two-thirds': '2/3', 'three-quarters': '3/4', full: '1/1' };
export const isDashboardWidth = (value: unknown): value is DashboardWidgetWidth => (DASHBOARD_WIDTHS as readonly unknown[]).includes(value);

/** Height of a card's content in rows of 80 px; no height means as tall as its content. */
export const DASHBOARD_ROW_PX = 80;
export const DASHBOARD_MIN_ROWS = 2;
export const DASHBOARD_MAX_ROWS = 16;
export const dashboardHeight = (value: unknown): number | undefined =>
  Number.isInteger(value) && (value as number) >= DASHBOARD_MIN_ROWS && (value as number) <= DASHBOARD_MAX_ROWS ? (value as number) : undefined;

export type DashboardWidgetSetting = { id: string; label: string; visible: boolean; width: DashboardWidgetWidth; height?: number };
/** What is saved per card: order is the list order. */
export type SavedDashboardWidget = { id: string; visible: boolean; width: DashboardWidgetWidth; height?: number };
export const toSavedWidget = ({ id, visible, width, height }: SavedDashboardWidget): SavedDashboardWidget =>
  height === undefined ? { id, visible, width } : { id, visible, width, height };

/** Reorders only known widgets. Hidden items retain their preferences. */
export function moveDashboardWidget<T extends { id: string }>(items: T[], id: string, targetId: string): T[] {
  const from = items.findIndex(item => item.id === id), to = items.findIndex(item => item.id === targetId);
  if (from < 0 || to < 0 || from === to) return items;
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** Commit the library's optimistic order once on drop; never render hidden/unavailable IDs. */
export function applyDashboardDrop<T extends { id: string; visible: boolean }>(items: T[], event: DragEndEvent): T[] {
  if (event.canceled || !event.operation.source || !event.operation.target) return items;
  const visible = items.filter(item => item.visible);
  if (!visible.some(item => item.id === event.operation.source!.id)) return items;
  const reordered = move(visible, event);
  if (reordered.every((item, index) => item === visible[index])) return items;
  let index = 0;
  return items.map(item => item.visible ? reordered[index++] : item);
}
