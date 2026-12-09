import React, { useMemo, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/components/ui/utils";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { tr } from "@/i18n";
import { Drawer, type DrawerHandle } from "@/components/ui/drawer/Drawer";

// ─── FilterAccordionItem ──────────────────────────────────────────────
interface FilterAccordionItemProps {
  label: string;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}

export const FilterAccordionItem: React.FC<FilterAccordionItemProps> = ({
  label,
  isExpanded,
  onToggle,
  children,
  disabled,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const transitionConfig = useMemo(
    () =>
      shouldReduceMotion
        ? { duration: 0 }
        : { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const },
    [shouldReduceMotion]
  );

  return (
    <div className="border-b border-slate-100 last:border-0">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between py-3 text-left group"
      >
        <div className="flex items-center gap-2">
          <span className={cn(
            "text-sm font-medium transition-colors duration-200",
            disabled
              ? "text-slate-400"
              : isExpanded
                ? "text-emerald-600"
                : "text-slate-900"
          )}>
            {label}
          </span>
          {disabled && (
            <Badge size="xs" color="slate">{tr("Read Only")}</Badge>
          )}
        </div>
        <motion.div
          animate={{ rotate: isExpanded ? 180 : 0 }}
          transition={transitionConfig}
          className={cn(
            "w-7 h-7 flex items-center justify-center",
            isExpanded ? "text-emerald-600" : "text-slate-300"
          )}
        >
          <ChevronDown className="h-4 w-4" />
        </motion.div>
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0, y: -4 }}
            animate={{ height: "auto", opacity: 1, y: 0 }}
            exit={{ height: 0, opacity: 0, y: -4 }}
            transition={{
              height: transitionConfig,
              opacity: { duration: shouldReduceMotion ? 0 : 0.24 },
              y: transitionConfig,
            }}
            style={{ overflow: "hidden" }}
            className={cn(
              "will-change-[height,opacity,transform]",
              disabled && "pointer-events-none grayscale-[0.2] opacity-60",
            )}
          >
            {/* a button centres its text by default; a long option that wraps must still read from the left */}
            <div className="px-0.5 [&_button]:text-left [&_button_svg]:shrink-0">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};


// ─── FilterDrawer Shell ──────────────────────────────────────────────
interface FilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onClear: () => void;
  onApply: () => void;
  title?: string;
  subTitle?: string;
  children: React.ReactNode;
  clearLabel?: string;
  applyLabel?: string;
}

export const FilterDrawer: React.FC<FilterDrawerProps> = ({
  isOpen,
  onClose,
  onClear,
  onApply,
  title = "Filter Options",
  subTitle,
  children,
  clearLabel = "Clear All",
  applyLabel = "Show Results",
}) => {
  const drawer = useRef<DrawerHandle>(null);

  return (
    <Drawer
      ref={drawer}
      open={isOpen}
      mobileOnly
      title={tr(title)}
      subtitle={subTitle ? tr(subTitle) : undefined}
      subtitlePlacement="below"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="outline"
            className="flex-1 h-10"
            onClick={() => {
              onClear();
              drawer.current?.close();
            }}
          >
            {tr(clearLabel)}
          </Button>
          <Button variant="default" className="flex-1 h-10" onClick={onApply}>
            {tr(applyLabel)}
          </Button>
        </>
      }
    >
      {children}
    </Drawer>
  );
};
