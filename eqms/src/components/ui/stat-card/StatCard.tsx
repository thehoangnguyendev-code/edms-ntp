import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { useBranding } from "@/components/branding/BrandLogo";
import { cn } from "@/components/ui/utils";

/**
 * Figures at a glance. Which look is drawn is the administrator's choice for the whole system
 * (Configuration, General, Appearance), so a screen only says what the figures are:
 * - STRIP: one framed block, the figures divided by hairlines, a dot on those that mean something (default).
 * - TINT: separate cards whose background takes the tone.
 * The tone says what the figure means; the label always says it in words too. Nothing here computes data.
 * While the figures are read again only the figures show it: the cards and their labels stay, and the digits roll to the new values.
 */

export type StatTone = "neutral" | "success" | "warning" | "danger";

export interface StatItem {
  label: string;
  value: number | string;
  tone?: StatTone;
  /** A line under the label or the figure, only when it says something the figure does not. */
  hint?: string;
  /** Makes the card a button, for a figure that leads to the list behind it. */
  onClick?: () => void;
  /** What pressing it does, shown on hover. */
  actionLabel?: string;
}

/** A plain figure, with or without a decimal part and a per cent sign; anything else (a dash, words) is shown as it is. */
const FIGURE = /^(\d+)(?:\.(\d+))?(%?)$/;

function Figure({ value, loading, small, className }: { value: number | string; loading: boolean; small: boolean; className: string }) {
  // The rolling digits need these two of the browser; where one is missing the figure is written as it is. A person who asks for less motion gets no roll (the component does that).
  const still = typeof window.matchMedia !== "function" || typeof IntersectionObserver === "undefined";
  const text = String(value);
  // Nothing to show yet: a bar holds the place of the figure.
  if (loading && text === "") return <span aria-busy="true" className={cn("inline-block animate-pulse rounded-md bg-slate-200", small ? "h-[18px] w-8 shrink-0" : "h-6 w-16 sm:h-[30px]")} />;
  const parts = still ? null : FIGURE.exec(text);
  return (
    <span aria-busy={loading || undefined} className={cn("font-semibold leading-none tabular-nums transition-opacity", loading && "animate-pulse opacity-40", className)}>
      {parts ? (
        <>
          <SlidingNumber number={Number(`${parts[1]}.${parts[2] ?? 0}`)} decimalPlaces={parts[2]?.length ?? 0} />
          {parts[3]}
        </>
      ) : text}
    </span>
  );
}

export interface StatGroupProps {
  items: StatItem[];
  /** `sm` is for the figures beside the main ones: label and number on one line, a zero is muted. */
  size?: "md" | "sm";
  label?: string;
  /** The figures are being read: only they show it. Give an empty value for a figure that has never been read. */
  loading?: boolean;
  className?: string;
}

const TONES: Record<StatTone, { dot: string; card: string; figure: string }> = {
  neutral: { dot: "", card: "border-slate-200 bg-white", figure: "text-slate-900" },
  success: { dot: "bg-emerald-600", card: "border-emerald-200 bg-emerald-50", figure: "text-emerald-800" },
  warning: { dot: "bg-amber-500", card: "border-amber-200 bg-amber-50", figure: "text-amber-800" },
  danger: { dot: "bg-red-600", card: "border-red-200 bg-red-50", figure: "text-red-800" },
};

function StatCard({ label, value, tone = "neutral", hint, onClick, actionLabel, tinted, small, loading }: StatItem & { tinted: boolean; small: boolean; loading: boolean }) {
  const colours = TONES[tone];
  const figureColour = small && value === 0 ? "text-slate-400" : tinted ? colours.figure : "text-slate-900";
  const layout = cn("flex h-full w-full min-w-0 text-left", small ? "items-center justify-between gap-3 px-3 py-2.5" : "flex-col justify-between gap-2 p-4");
  const body = (
    <>
      <span className="flex min-w-0 items-start gap-1.5">
        {!tinted && tone !== "neutral" && <span aria-hidden className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", colours.dot)} />}
        {/* The labels of this application are written to follow a number, so they start in lower case. */}
        <span className={cn("min-w-0 first-letter:uppercase", small ? "text-sm text-slate-700" : "text-xs", !small && (tinted ? "text-slate-700" : "text-slate-500"))}>{label}</span>
      </span>
      <Figure value={value} loading={loading} small={small} className={cn(small ? "shrink-0 text-lg" : "text-2xl sm:text-3xl", figureColour)} />
      {hint && !small && <span className="text-xs text-slate-600">{hint}</span>}
    </>
  );
  return (
    <li className={cn("min-w-0 grow", small ? "basis-64" : "basis-32", tinted ? cn("overflow-hidden rounded-xl border", colours.card) : "bg-white")}>
      {onClick ? (
        <button type="button" onClick={onClick} title={actionLabel} className={cn(layout, "transition-colors hover:bg-slate-900/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500")}>
          {body}
        </button>
      ) : (
        <div className={layout}>{body}</div>
      )}
    </li>
  );
}

/** A row of stat cards that wraps; the cards of the last line grow, so no hole is left. */
export function StatGroup({ items, size = "md", label, className, loading = false }: StatGroupProps) {
  const tinted = useBranding().statCardStyle === "TINT";
  return (
    <ul
      aria-label={label}
      data-style={tinted ? "TINT" : "STRIP"}
      className={cn("flex flex-wrap", tinted ? "gap-3" : "gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200", className)}
    >
      {items.map((item) => <StatCard key={item.label} {...item} tinted={tinted} small={size === "sm"} loading={loading} />)}
    </ul>
  );
}
