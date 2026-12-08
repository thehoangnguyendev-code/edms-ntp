import React, { useRef } from "react";
import { cn } from "@/components/ui/utils";
import { useRadioCardFrame } from "./useRadioCardFrame";
import { useLanguage } from "@/i18n";

export interface VisibilityOption {
  value: string;
  label: string;
  description: string;
  /** An optional icon drawn at the left of the card. */
  icon?: React.ReactNode;
  disabled?: boolean;
}

/**
 * The levels of a record-visibility choice side by side, one compact card each (the name and one line under it), so that three levels take one row
 * instead of three tall cards. A real radio input sits inside each card, so the keyboard and screen readers work as for any radio group.
 *
 * The emerald frame of the chosen card is one element that travels from card to card (GSAP): it only moves (it never changes size), runs a little past the new card and settles back
 * on it, like something with weight. It is put on the chosen card at once when the group is first drawn, whenever the layout of the cards changes, and with "reduce motion"; the cards
 * themselves never carry the frame, so a card is never drawn as chosen before the frame has arrived.
 */
export const VisibilityOptions: React.FC<{
  name: string;
  value: string;
  options: readonly VisibilityOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Optional accessible group name. */
  ariaLabel?: string;
  /** Settings keep their existing thumbnail row and two-column layout. */
  presentation?: "compact" | "settings";
}> = ({ name, value, options, onChange, disabled = false, ariaLabel, presentation = "compact" }) => {
  const { tLabel } = useLanguage();
  const group = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useRadioCardFrame(group, frame, value, options.length);

  return (
    <div ref={group} data-radio-card-group="" role="radiogroup" aria-label={ariaLabel ? tLabel(ariaLabel) : undefined} className={cn("relative grid grid-cols-1", presentation === "settings" ? "gap-3 md:grid-cols-2" : "gap-2", presentation !== "settings" && (options.length === 2 ? "md:grid-cols-2" : options.length === 4 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"))}>
      {options.map((option) => {
        const checked = value === option.value;
        const off = disabled || option.disabled;
        return (
          <label
            key={option.value}
            data-radio-card=""
            data-selected={checked}
            className={cn(
              presentation === "settings"
                ? "relative flex min-w-0 cursor-pointer items-start rounded-lg border-2 border-slate-200 bg-white p-4 pr-12 transition-colors"
                : "relative flex min-w-0 cursor-pointer flex-col gap-0.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 pr-10 transition-colors",
              !checked && "hover:border-emerald-400",
              off && "cursor-default opacity-70 hover:border-slate-200",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              aria-disabled={off || undefined}
              tabIndex={off ? -1 : undefined}
              onChange={() => { if (!off) onChange(option.value); }}
              className="peer sr-only"
            />
            {presentation === "settings" ? (
              <span className="block min-w-0 flex-1">
                <span className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">{option.icon}<span>{tLabel(option.label)}</span></span>
                <span className="block text-[10px] text-slate-600 sm:text-xs">{tLabel(option.description)}</span>
              </span>
            ) : option.icon ? (
              <>
                <span className={cn("mb-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-200", checked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{option.icon}</span>
                <span className="text-sm font-medium text-slate-900">{tLabel(option.label)}</span>
                <span className="text-xs leading-snug text-slate-500">{tLabel(option.description)}</span>
              </>
            ) : (
              <>
                <span className="text-sm font-medium text-slate-900">{tLabel(option.label)}</span>
                <span className="text-xs leading-snug text-slate-500">{tLabel(option.description)}</span>
              </>
            )}
            <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("absolute right-3 top-3 block h-5 w-5 shrink-0 transition-colors duration-200", checked ? "text-emerald-600" : "text-slate-300", presentation === "settings" && "right-4 top-4")}>
              <circle cx="10" cy="10" r="9" fill="white" stroke="currentColor" strokeWidth="2" />
              {checked && <circle cx="10" cy="10" r="5" fill="currentColor" />}
            </svg>
          </label>
        );
      })}
      <div
        ref={frame}
        aria-hidden="true"
        data-testid="visibility-frame"
        className={cn("pointer-events-none absolute left-0 top-0 z-10 rounded-lg border border-emerald-500 ring-1 ring-emerald-500/20", presentation === "settings" && "border-2")}
        style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", margin: 0, opacity: 0, visibility: "hidden" }}
      />
    </div>
  );
};
