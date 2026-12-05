import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { cn } from '@/components/ui/utils';
import { tr } from '@/i18n';
import {
  Popover as GooeyPopover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/beui/components/motion/popover';

export interface PopoverProps {
  title?: string;
  content: string | React.ReactNode;
  trigger?: React.ReactNode;
  triggerAriaLabel?: string;
  triggerClassName?: string;
  contentClassName?: string;
  /** Preferred direction; automatically flips and clamps to the viewport. */
  placement?: 'top' | 'bottom';
}

/** Existing EQMS API backed by Be UI Gooey. Information opens only on activation. */
export const Popover: React.FC<PopoverProps> = ({
  title, content, trigger, triggerAriaLabel, triggerClassName, contentClassName,
  placement = 'bottom',
}) => {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const label = triggerAriaLabel || title || tr('Open popover');

  return (
    <span
      className="inline-flex align-middle"
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}

    >
      <GooeyPopover open={open} onOpenChange={(next) => { setOpen(next); if (next) setHasOpened(true); }} trigger="click" side={placement} align="end" sideOffset={8} panelRadius={12} gooStrength={5}>
        <PopoverTrigger>
          <button
            type="button"
            aria-label={label}
            className={cn(
              'inline-flex items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
              !trigger && 'p-2 hover:bg-slate-100',
              triggerClassName,
            )}
          >
            {trigger || <Info className="h-4 w-4 text-slate-400" />}
          </button>
        </PopoverTrigger>
        {hasOpened && <PopoverContent label={title || label} className={cn('rounded-xl border border-slate-200 bg-white p-3 shadow-[0_18px_40px_rgba(15,23,42,0.16)]', contentClassName)}>
          {title && <h4 className="mb-2 border-b border-slate-200 pb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>}
          <div className="text-xs leading-relaxed text-slate-700">{content}</div>
        </PopoverContent>}
      </GooeyPopover>
    </span>
  );
};
