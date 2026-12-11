import React, { useState } from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { AnimatePresence, motion } from "framer-motion";

interface TooltipProps {
  /** The words of the tooltip. It is a hint only: the control keeps its own aria-label. */
  label: string;
  side?: "top" | "right" | "bottom" | "left";
  /** A disabled button receives no pointer, so its wrapper carries the tooltip that says why. */
  disabled?: boolean;
  /** Nothing is shown, as while the menu of the control is open under it. The control stays where it is. */
  hidden?: boolean;
  children: React.ReactElement;
}

/** White tooltip with black text, after the Base UI tooltip of Animate UI (it grows out of its control with a spring). */
export const Tooltip = ({ label, side = "bottom", disabled = false, hidden = false, children }: TooltipProps) => {
  const [open, setOpen] = useState(false);

  return (
    <BaseTooltip.Root open={open && !hidden} onOpenChange={setOpen}>
      <BaseTooltip.Trigger delay={0} closeOnClick render={disabled ? <span className="inline-flex">{children}</span> : children} />
      <AnimatePresence>
        {open && !hidden && (
          <BaseTooltip.Portal keepMounted>
            <BaseTooltip.Positioner side={side} sideOffset={8} collisionPadding={8} className="z-[100]">
              <BaseTooltip.Popup
                render={
                  <motion.div
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.5 }}
                    transition={{ type: "spring", stiffness: 300, damping: 25 }}
                  />
                }
                className="max-w-xs origin-[var(--transform-origin)] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 shadow-lg"
              >
                {label}
                <BaseTooltip.Arrow className="h-2 w-2 rotate-45 border-slate-200 bg-white data-[side=bottom]:-top-[5px] data-[side=bottom]:border-l data-[side=bottom]:border-t data-[side=left]:-right-[5px] data-[side=left]:border-r data-[side=left]:border-t data-[side=right]:-left-[5px] data-[side=right]:border-b data-[side=right]:border-l data-[side=top]:-bottom-[5px] data-[side=top]:border-b data-[side=top]:border-r" />
              </BaseTooltip.Popup>
            </BaseTooltip.Positioner>
          </BaseTooltip.Portal>
        )}
      </AnimatePresence>
    </BaseTooltip.Root>
  );
};
