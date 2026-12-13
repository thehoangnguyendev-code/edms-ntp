import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";

/** A small box that opens under or over its button, inside the panel; it closes on a click outside, on Escape and when `close` is called. */
export const AssistantMenu: React.FC<{
  label: string;
  className: string;
  button: React.ReactNode;
  up?: boolean;
  align?: "left" | "right";
  width?: string;
  disabled?: boolean;
  onOpen?: () => void;
  /** The button is named by the shared tooltip instead of the browser's own. */
  tooltip?: boolean;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, className, button, up, align = "right", width = "w-64", disabled, onOpen, tooltip, children }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const still = useReducedMotion();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const control = (
    <button ref={trigger} type="button" aria-label={label} title={tooltip ? undefined : label} aria-haspopup="true" aria-expanded={open} disabled={disabled}
      onClick={() => { if (!open) onOpen?.(); setOpen(!open); }} className={className}>
      {button}
    </button>
  );

  return (
    <div ref={box} className="relative min-w-0" onKeyDown={(event) => {
      // Escape closes the menu, not the assistant behind it
      if (open && event.key === "Escape") { event.stopPropagation(); close(); trigger.current?.focus(); }
    }}>
      {tooltip ? <Tooltip label={label} hidden={open} side={up ? "top" : "bottom"}>{control}</Tooltip> : control}
      <AnimatePresence>
        {open && (
          <motion.div initial={still ? false : { opacity: 0, y: up ? 10 : -10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={still ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: up ? 8 : -8, scale: 0.96, transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] } }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute z-30 ${width} ${align === "right" ? "right-0" : "left-0"} ${up ? "bottom-full mb-2 origin-bottom" : "top-full mt-1.5 origin-top"} max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-[0_16px_40px_-8px_rgba(15,23,42,0.22)]`}>
            {children(close)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const MENU_ITEM = "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none disabled:opacity-40";
export const MENU_TITLE = "px-2.5 pb-1 pt-1.5 text-2xs font-medium text-slate-500";
