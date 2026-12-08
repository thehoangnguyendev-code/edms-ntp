import { tr, trFormat } from '@/i18n';
import type { DashboardActivityPoint } from '@/features/dashboard/api/dashboard';

/**
 * Pure helpers that turn dashboard API payloads into figures that are safe to display.
 * They exist because the API has two quirks a chart must not hide:
 *  - series only contain buckets that have rows (a day with no audit events is missing),
 *  - status maps list a fixed set of codes, so a total can exceed their sum.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const pad2 = (value: number) => String(value).padStart(2, '0');

/** Puts every bucket on the axis; if the API returns a label we cannot place, the series is returned untouched. */
function fill(points: DashboardActivityPoint[], labels: string[]): DashboardActivityPoint[] {
  const filled = labels.map((label) => ({ label, value: 0 }));
  const index = new Map(labels.map((label, position) => [label, position]));
  for (const point of points) {
    const position = index.get(point.label);
    if (position === undefined) return points;
    filled[position].value += point.value;
  }
  return filled;
}

/** Audit events per UTC day for the last 30 days (labels are "DD Mon", as the API formats them). */
export function fillAuditDays(points: DashboardActivityPoint[], now: Date = new Date()): DashboardActivityPoint[] {
  const labels: string[] = [];
  for (let back = 30; back >= 0; back -= 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
    labels.push(`${pad2(day.getUTCDate())} ${MONTHS[day.getUTCMonth()]}`);
  }
  return fill(points, labels);
}

export interface StatusSlice {
  key: string;
  value: number;
}

/** Listed statuses in the given order, plus an OTHER slice when the total is larger than their sum. */
export function statusSlices(total: number, counts: Record<string, number>, order: string[]): StatusSlice[] {
  const slices = order.map((key) => ({ key, value: counts[key] ?? 0 }));
  const known = slices.reduce((sum, slice) => sum + slice.value, 0);
  return total > known ? [...slices, { key: 'OTHER', value: total - known }] : slices;
}

export interface RankedCount {
  key: string;
  name: string;
  shortCode: string;
  value: number;
}

/** Keeps the `limit - 1` largest rows and sums the rest into one "Other" row, so a chart never needs more colours than it has. */
export function groupTail(rows: RankedCount[], limit: number): RankedCount[] {
  if (rows.length <= limit) return rows;
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, limit - 1);
  const rest = sorted.slice(limit - 1);
  return [...head, { key: 'OTHER', name: trFormat('Other ({count} types)', { count: rest.length }), shortCode: tr('Other'), value: rest.reduce((sum, row) => sum + row.value, 0) }];
}

/** "3d 4h", "5h 12m", "42m" or "<1m"; the two largest units only, so it stays readable on a card. */
export function formatUptime(milliseconds: number): string {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60_000);
  const days = Math.floor(minutes / 1_440);
  const hours = Math.floor((minutes % 1_440) / 60);
  const rest = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${rest}m`;
  return minutes > 0 ? `${minutes}m` : '<1m';
}

/** Binary units: "512 MB", "1.5 GB". */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = unit === 0 || value >= 100 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, '');
  return `${text} ${units[unit]}`;
}
