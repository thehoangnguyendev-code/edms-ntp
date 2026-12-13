import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/components/ui/utils";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { tr } from "@/i18n";
import { Drawer, type DrawerHandle } from "@/components/ui/drawer/Drawer";
import { useBranding } from "@/components/branding/BrandLogo";
import { FilterDrawerContext } from "@/components/ui/filter/FilterDrawerContext";
import { fieldContent, type FilterDraft, type FilterDrawerField } from "@/components/ui/filter/FilterDrawerFields";
import { useFilterDraft } from "@/components/ui/filter/useFilterDraft";

/**
 * The drawer is drawn in one of two looks, chosen by the administrator (Configuration, General, Appearance):
 * an accordion, or a rail of fields on the left with the values of the selected field on the right.
 * Screens write the same FilterAccordionItem children for both; in the rail look each item hands its
 * label to the rail and its content to the pane, so no screen has to know which look is on.
 */
interface RailState {
  railEl: HTMLElement | null;
  paneEl: HTMLElement | null;
  active: string | null;
  setActive: React.Dispatch<React.SetStateAction<string | null>>;
  /** Picks a field and remembers whether it lies below (1) or above (-1) the one that was open, so the values slide in from that side. */
  select: (label: string) => void;
  direction: 1 | -1;
}
const RailContext = createContext<RailState | null>(null);

// ─── FilterAccordionItem ──────────────────────────────────────────────
interface FilterAccordionItemProps {
  label: string;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  /** What is chosen, in words ("Effective", "3 selected"); shown beside the field so a closed field still says what it filters. Nothing is shown when empty. */
  summary?: string;
  /** False when nothing is chosen (the summary then reads "All" in plain grey instead of a green chip). True when omitted. */
  summaryActive?: boolean;
}

/** What is chosen in a field: a green chip when a value is set, plain grey text when the field shows "All". */
const SummaryChip: React.FC<{ text: string; active?: boolean }> = ({ text, active = true }) => (
  <span className={cn("max-w-[11rem] truncate text-xs", active ? "rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700" : "text-slate-400")}>{text}</span>
);

const RailFilterItem: React.FC<FilterAccordionItemProps & { rail: RailState }> = ({ label, children, disabled, summary, summaryActive = true, rail }) => {
  const { railEl, paneEl, active, setActive, select, direction } = rail;
  const reducedMotion = useReducedMotion();
  // the first field that arrives is the one shown, until the person picks another
  // every field asks in the same commit; the first one to ask is kept
  useEffect(() => { if (active === null) setActive((current) => current ?? label); }, [active, label, setActive]);
  const selected = active === label;
  return (
    <>
      {railEl && createPortal(
        <button
          type="button"
          role="tab"
          aria-selected={selected}
          data-label={label}
          onClick={() => select(label)}
          className={cn(
            "relative flex min-h-10 w-full flex-col justify-center px-3 py-2 text-left transition-colors duration-200",
            selected ? "text-emerald-700" : "text-slate-700",
          )}
        >
          {/* one marker for the whole rail: it slides from the field that was open to the one that is picked */}
          {selected && (
            <motion.span
              aria-hidden="true"
              layoutId="filter-rail-marker"
              transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
              className="pointer-events-none absolute inset-0 border-l-2 border-emerald-500 bg-white"
            />
          )}
          <span className={cn("relative text-sm", selected ? "font-semibold" : "font-medium", disabled && "text-slate-400")}>{tr(label)}</span>
          {summary && <span className={cn("relative mt-0.5 truncate text-xs", summaryActive ? "font-medium text-emerald-600" : "text-slate-400")}>{summary}</span>}
        </button>,
        railEl,
      )}
      {paneEl && selected && createPortal(
        <motion.div
          key={label}
          initial={{ opacity: 0, y: reducedMotion ? 0 : direction * 18 }}
          animate={{ opacity: disabled ? 0.6 : 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.3, ease: [0.16, 1, 0.3, 1] }}
          className={cn(disabled && "pointer-events-none grayscale-[0.2]")}
        >
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{tr(label)}</h3>
            {disabled && <Badge size="xs" color="slate">{tr("Read Only")}</Badge>}
          </div>
          {/* a button centres its text by default; a long option that wraps must still read from the left */}
          <div className="[&_button]:text-left [&_button_svg]:shrink-0">{children}</div>
        </motion.div>,
        paneEl,
      )}
    </>
  );
};

export const FilterAccordionItem: React.FC<FilterAccordionItemProps> = (props) => {
  const rail = useContext(RailContext);
  return rail ? <RailFilterItem {...props} rail={rail} /> : <AccordionFilterItem {...props} />;
};

const AccordionFilterItem: React.FC<FilterAccordionItemProps> = ({
  label,
  isExpanded,
  onToggle,
  children,
  disabled,
  summary,
  summaryActive = true,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const transitionConfig = useMemo(
    () =>
      shouldReduceMotion
        ? { duration: 0 }
        : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
    [shouldReduceMotion]
  );

  return (
    <div className="border-b border-slate-100 last:border-0">
      <button
        onClick={onToggle}
        className="w-full touch-manipulation flex items-center justify-between py-3 text-left group"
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
            {tr(label)}
          </span>
          {disabled && (
            <Badge size="xs" color="slate">{tr("Read Only")}</Badge>
          )}
        </div>
        {summary && !isExpanded && <span className="ml-auto mr-1"><SummaryChip text={summary} active={summaryActive} /></span>}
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
  /** Called when the drawer closes, however it was closed; the picks are already applied or dropped by then. */
  onClose: () => void;
  /** Clears every filter of the screen (and its search); the drawer closes after it. */
  onClear: () => void;
  /** The fields the drawer draws itself; a screen lists them instead of writing the rows. */
  fields?: FilterDrawerField[];
  /** A draft the screen created with useFilterDraft, when its own rows (children) must read the same picks. */
  draft?: FilterDraft;
  /** Runs once after Show Results has written the picks into the screen (the list goes back to page 1). */
  onApplied?: () => void;
  title?: string;
  subTitle?: string;
  children?: React.ReactNode;
  clearLabel?: string;
  applyLabel?: string;
}

export const FilterDrawer: React.FC<FilterDrawerProps> = ({
  isOpen,
  onClose,
  onClear,
  fields,
  draft: screenDraft,
  onApplied,
  title = "Filter Options",
  subTitle,
  children,
  clearLabel = "Clear All",
  applyLabel = "Show Results",
}) => {
  const drawer = useRef<DrawerHandle>(null);
  const ownDraft = useFilterDraft(onApplied);
  const draft = screenDraft ?? ownDraft;
  const [openFields, setOpenFields] = useState<Set<string>>(() => new Set(fields?.[0] ? [fields[0].id] : []));
  const toggleField = (id: string) => setOpenFields((previous) => {
    const next = new Set(previous);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const { mobileFilterLayout } = useBranding();
  const [railEl, setRailEl] = useState<HTMLElement | null>(null);
  const [paneEl, setPaneEl] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const groupId = useId();
  const select = useCallback((label: string) => {
    const tabs = Array.from(railEl?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []);
    const from = tabs.findIndex((tab) => tab.dataset.label === active);
    const to = tabs.findIndex((tab) => tab.dataset.label === label);
    setDirection(from >= 0 && to >= 0 && to < from ? -1 : 1);
    setActive(label);
  }, [railEl, active]);
  const rail = useMemo<RailState | null>(
    () => (mobileFilterLayout === "RAIL" ? { railEl, paneEl, active, setActive, select, direction } : null),
    [mobileFilterLayout, railEl, paneEl, active, select, direction],
  );

  return (
    <Drawer
      ref={drawer}
      open={isOpen}
      mobileOnly
      title={tr(title)}
      subtitle={subTitle ? tr(subTitle) : undefined}
      subtitlePlacement="below"
      onClose={() => { draft.reset(); onClose(); }}
      footer={
        <>
          <Button
            variant="outline"
            className="flex-1 h-10"
            onClick={() => {
              draft.reset();
              onClear();
              drawer.current?.close();
            }}
          >
            {tr(clearLabel)}
          </Button>
          <Button variant="default" className="flex-1 h-10" onClick={() => { draft.apply(); drawer.current?.close(); }}>
            {tr(applyLabel)}
          </Button>
        </>
      }
    >
      <FilterDrawerContext.Provider value>
      <LayoutGroup id={groupId}>
      <RailContext.Provider value={rail}>
        {rail && (
          <div className="flex items-start gap-3">
            <div ref={setRailEl} role="tablist" aria-orientation="vertical" className="sticky top-0 w-32 shrink-0 overflow-hidden rounded-lg bg-slate-50 py-1" />
            <div ref={setPaneEl} role="tabpanel" className="min-w-0 flex-1" />
          </div>
        )}
        {fields?.filter((field) => field.visible !== false).map((field) => {
          const content = fieldContent(field, draft);
          return (
            <FilterAccordionItem
              key={field.id}
              label={field.label}
              isExpanded={openFields.has(field.id)}
              onToggle={() => toggleField(field.id)}
              disabled={field.disabled}
              summary={content.summary}
              summaryActive={content.summaryActive}
            >
              {content.body}
            </FilterAccordionItem>
          );
        })}
        {children}
      </RailContext.Provider>
      </LayoutGroup>
      </FilterDrawerContext.Provider>
    </Drawer>
  );
};
