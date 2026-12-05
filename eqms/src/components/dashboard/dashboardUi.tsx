import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CountUp } from '@/components/ui/animated-card';
import { cn } from '@/components/ui/utils';
import { LazyMount } from '@/components/dashboard/LazyMount';
import { useLanguage } from '@/i18n';

/**
 * Flat building blocks for the dashboard: white cards on a 1px slate border, small medium-weight
 * titles, and tables with ruled cells. Nothing here invents data; every figure is passed in.
 */

export const Card: React.FC<React.HTMLAttributes<HTMLElement>> = ({ className, ...props }) => {
  const { tLabel } = useLanguage();
  const ariaLabel = typeof props['aria-label'] === 'string' ? tLabel(props['aria-label']) : props['aria-label'];
  return <section className={cn('min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white', className)} {...props} aria-label={ariaLabel} />;
};

export const CardHeader: React.FC<{ title: string; subtitle?: React.ReactNode; right?: React.ReactNode; className?: string; badge?: React.ReactNode }> = ({ title, subtitle, right, className, badge }) => {
  const { tLabel } = useLanguage();
  const displayTitle = tLabel(title);
  const displaySubtitle = typeof subtitle === 'string' ? tLabel(subtitle) : subtitle;
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-3.5', className)}>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-[15px] font-medium text-slate-900">{displayTitle}</h2>
          {badge}
        </div>
        {displaySubtitle && <p className="mt-0.5 text-xs text-slate-500">{displaySubtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
};

export interface KpiCellData {
  title: string;
  /** Colour of the bar in front of the title. */
  accent: string;
  value: number | string;
  /** Small coloured text next to the value, e.g. a real share such as "53% of open". */
  chip?: string;
  footValue: number | string;
  footLabel: string;
}

const KpiCell: React.FC<KpiCellData> = ({ title, accent, value, chip, footValue, footLabel }) => {
  const { tLabel } = useLanguage();
  return (
  <div className="flex min-w-0 flex-col bg-white">
    <div className="px-4 pb-3 pt-3.5">
      <div className="flex items-center gap-2">
        <span aria-hidden className="h-3.5 w-[3px] shrink-0 rounded-full" style={{ backgroundColor: accent }} />
        <h3 className="truncate text-[13px] font-medium text-slate-800">{tLabel(title)}</h3>
      </div>
      <div className="mt-2.5 flex items-baseline gap-2">
        <span className="text-[28px] font-medium leading-none tracking-tight text-slate-900">
          {typeof value === 'number' ? <CountUp value={value} /> : <span className="tabular-nums">{value}</span>}
        </span>
        {chip && <span className="truncate text-[10px] font-medium" style={{ color: accent }}>{chip}</span>}
      </div>
    </div>
    <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs">
      <span className="inline-flex items-center gap-2 font-medium tabular-nums text-slate-800">
        <span aria-hidden className="grid h-3.5 w-3.5 place-items-center rounded-full border" style={{ borderColor: accent }}>
          <span className="h-1 w-1 rounded-full" style={{ backgroundColor: accent }} />
        </span>
        {typeof footValue === 'number' ? footValue.toLocaleString() : footValue}
      </span>
      <span className="truncate text-slate-600">{tLabel(footLabel)}</span>
    </div>
  </div>
  );
};

/** Four metrics in one ruled block, as in the reference. */
export const KpiStrip: React.FC<{ cells: KpiCellData[]; label: string; /** Replaces the default columns, e.g. for a pane narrower than the window. */ className?: string }> = ({ cells, label, className }) => {
  const { tLabel } = useLanguage();
  return (
    <section aria-label={tLabel(label)} className={cn('grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {cells.map((cell) => <KpiCell key={cell.title} {...cell} />)}
    </section>
  );
};

export interface GrowthColumn {
  title: string;
  value: number;
  chip?: string;
  /** Text at the foot of the filled block. */
  caption: string;
  pattern: 'hatch' | 'solid' | 'lines';
  /** Tint of the filled block. */
  tint: string;
}

const BASE_PATTERN: Record<GrowthColumn['pattern'], string> = {
  hatch: 'repeating-linear-gradient(-45deg, #047857 0 3px, #10b981 3px 6px)',
  solid: 'linear-gradient(to right, #34d399, #6ee7b7)',
  lines: 'repeating-linear-gradient(90deg, #cfd6e0 0 2px, #f1f4f8 2px 5px)',
};

const PLOT_HEIGHT = 168;
/** The patterned strip at the foot of every block. */
const BASE_HEIGHT = 22;
/** A block this tall has room for its caption above the strip; a shorter one would cut the caption off, so it is written above the block. */
const CAPTION_ROOM = BASE_HEIGHT + 40;
const GROWTH_EASE = [0.2, 0.8, 0.3, 1] as const;

const blockHeight = (value: number, max: number) =>
  value > 0 ? Math.max(BASE_HEIGHT + 12, Math.round((value / max) * PLOT_HEIGHT)) : BASE_HEIGHT;

/**
 * Three figures side by side; each filled block is as tall as its value relative to the largest. The columns rise one after
 * the other when they come into view, and a column lifts a little under the pointer.
 */
export const GrowthColumns: React.FC<{ columns: GrowthColumn[] }> = ({ columns }) => {
  const reduceMotion = useReducedMotion();
  const max = Math.max(1, ...columns.map((column) => column.value));
  return (
    <LazyMount
      className="min-h-[250px] px-4 pb-4 pt-3"
      placeholder={<div className="grid h-[226px] grid-cols-3 gap-3" aria-hidden>{columns.map((column) => <div key={column.title} className="animate-pulse rounded-lg bg-slate-50" />)}</div>}
    >
      <div className="grid grid-cols-3 gap-3">
        {columns.map((column, index) => {
          const height = blockHeight(column.value, max);
          const captionInside = height >= CAPTION_ROOM;
          const rise = reduceMotion ? 0 : 0.15 + index * 0.12;
          const caption = (
            <motion.span
              data-caption={captionInside ? 'inside' : 'above'}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: reduceMotion ? 0 : 0.85 + index * 0.12 }}
              className={cn('truncate text-sm text-slate-500', captionInside ? 'absolute bottom-[30px] left-3 right-2' : 'mb-1.5 block')}
            >
              {column.caption}
            </motion.span>
          );
          return (
            <motion.div
              key={column.title}
              className="min-w-0"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: reduceMotion ? 0 : index * 0.1, ease: GROWTH_EASE }}
            >
              <h3 className="truncate text-sm font-medium text-slate-800">{column.title}</h3>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-[30px] font-medium leading-none tracking-tight text-slate-900"><CountUp value={column.value} /></span>
                {column.chip && <span className="truncate text-[10px] font-medium text-emerald-600">{column.chip}</span>}
              </div>
              <motion.div
                role="img"
                aria-label={`${column.title}: ${column.value}, ${column.caption}`}
                className="mt-3 flex flex-col justify-end"
                style={{ height: PLOT_HEIGHT }}
                whileHover={reduceMotion ? undefined : { y: -3 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              >
                {!captionInside && caption}
                <motion.div
                  className="relative w-full shrink-0 overflow-hidden rounded-t-[3px]"
                  style={{ backgroundImage: column.value > 0 ? `linear-gradient(to bottom, transparent, ${column.tint})` : undefined }}
                  initial={reduceMotion ? false : { height: BASE_HEIGHT }}
                  animate={{ height }}
                  transition={{ duration: 0.9, delay: rise, ease: GROWTH_EASE }}
                >
                  {captionInside && caption}
                  <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ height: BASE_HEIGHT, backgroundImage: BASE_PATTERN[column.pattern] }} />
                </motion.div>
              </motion.div>
            </motion.div>
          );
        })}
      </div>
    </LazyMount>
  );
};

export const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, type = 'button', ...props }) => (
  <button
    type={type}
    className={cn('inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2', className)}
    {...props}
  />
);

export const OutlineButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, type = 'button', ...props }) => (
  <button
    type={type}
    className={cn('inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500', className)}
    {...props}
  />
);
