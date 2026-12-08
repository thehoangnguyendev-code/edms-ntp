import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { CountUp } from '@/components/ui/animated-card';
import { cn } from '@/components/ui/utils';
import { useLanguage } from '@/i18n';

/**
 * The head and the figure tile of the Dashboard cards (.claude/skills/dashboard-design): a small monochrome icon square, quiet type, and colour
 * only on what needs attention. Only the Dashboard uses these; `dashboardUi` is shared with other screens and is left as it is.
 */

export type StatTone = 'warn' | 'bad';
export const STAT_TONE: Record<StatTone, string> = { warn: 'text-amber-600', bad: 'text-red-600' };

const IconSquare: React.FC<{ icon: LucideIcon }> = ({ icon: Icon }) => (
  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
    <Icon className="h-4 w-4" />
  </span>
);

export const CardTop: React.FC<{
  title: string;
  icon: LucideIcon;
  /** A fact shown under the title (a total, when it was measured). */
  sub?: React.ReactNode;
  /** What the card is about; kept off the card, read by pointing at the title. */
  hint?: string;
  right?: React.ReactNode;
}> = ({ title, icon, sub, hint, right }) => {
  const { tLabel } = useLanguage();
  return (
    <div className="flex min-h-[56px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <IconSquare icon={icon} />
      {/* a wide control (the chart tabs) moves under the title instead of cutting it off */}
      <div className="min-w-[9rem] flex-1">
        <h2 className="truncate text-sm font-medium text-slate-900" title={hint}>{tLabel(title)}</h2>
        {sub && <p className="truncate text-xs text-slate-500">{typeof sub === 'string' ? tLabel(sub) : sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
};

export interface StatTileData {
  title: string;
  value: number | string | null | undefined;
  icon: LucideIcon;
  /** Set only when the figure needs attention. */
  tone?: StatTone;
  footValue?: number | string;
  footLabel?: string;
  loading?: boolean;
}

/** One figure. `standalone` makes the tile a named region of its own (a card by itself, not one of a row inside a card). */
export const StatTile: React.FC<StatTileData & { standalone?: boolean }> = ({ title, value, icon: Icon, tone, footValue, footLabel, loading, standalone }) => {
  const { tLabel } = useLanguage();
  const Root = standalone ? 'section' : 'div';
  return (
    <Root aria-label={standalone ? tLabel(title) : undefined} className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-[13px] font-medium leading-5 text-slate-600">{tLabel(title)}</h3>
        <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
      </div>
      <div className={cn('mt-1 text-[30px] font-semibold leading-9 tracking-[-.03em] tabular-nums', tone ? STAT_TONE[tone] : 'text-slate-900')}>
        {loading ? <span aria-hidden className="my-1 block h-7 w-12 animate-pulse rounded-md bg-slate-100" />
          : typeof value === 'number' ? <CountUp value={value} /> : <span>{value ?? '—'}</span>}
      </div>
      {footLabel && (
        <p className="mt-1 flex min-w-0 gap-1 text-xs text-slate-500">
          {footValue !== undefined && (
            <span className="font-medium tabular-nums text-slate-700">{typeof footValue === 'number' ? footValue.toLocaleString() : footValue}</span>
          )}
          <span className="truncate">{tLabel(footLabel)}</span>
        </p>
      )}
    </Root>
  );
};
