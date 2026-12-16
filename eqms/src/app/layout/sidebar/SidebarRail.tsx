import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IconStar } from "@tabler/icons-react";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { cn } from "@/components/ui/utils";
import { APP_SIDEBAR_COLLAPSED_WIDTH } from "@/config/sidebarWidths";
import { tr } from "@/i18n";
import type { NavItem } from "@/types/app";

const EASE = [0.22, 1, 0.36, 1] as const;

/** The list beside the rail, keyed by what it lists: its rows arrive one after the other from the side the pressed icon lies on (1 below, -1 above, 0 no move). */
export const PaneShift: React.FC<{ direction: number; children: React.ReactNode }> = ({ direction, children }) => {
  const still = useReducedMotion() || direction === 0;
  return (
    // its own presence: the one around the whole menu (`initial={false}`) would keep these rows from animating in
    <AnimatePresence>
      {React.Children.map(children, (child, index) => (
        <motion.div
          initial={still ? false : { opacity: 0, y: direction * 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: EASE, delay: Math.min(index, 8) * 0.035 }}
        >
          {child}
        </motion.div>
      ))}
    </AnimatePresence>
  );
};

/** The name of what is listed, changing with the same move as its rows. */
export const PaneTitle: React.FC<{ direction: number; text: string }> = ({ direction, text }) => {
  const still = useReducedMotion() || direction === 0;
  return (
    <motion.h2
      key={text}
      initial={still ? false : { opacity: 0, y: direction * 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE }}
      className="min-w-0 truncate text-base font-bold text-slate-900"
    >
      {text}
    </motion.h2>
  );
};

interface SidebarRailProps {
  items: NavItem[];
  logo: React.ReactNode;
  icons: Record<string, React.ComponentType<{ className?: string }>>;
  /** The module whose entries are listed beside the rail; null while the favourites are listed. */
  selectedId: string | null;
  favouritesLabel: string;
  favouritesOpen: boolean;
  onFavourites: () => void;
  onSelect: (item: NavItem, event: React.MouseEvent<HTMLButtonElement>) => void;
  /** The list beside the rail is closed: the rail is the whole sidebar. */
  collapsed: boolean;
  /** What stands at the foot of the rail while it is the whole sidebar. */
  footer: React.ReactNode;
  isWaiting: (item: NavItem) => boolean;
}

const BUTTON =
  "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500";

/** The first level of the two-level sidebar: one icon per module, named by its tooltip. */
export const SidebarRail: React.FC<SidebarRailProps> = ({ items, logo, icons, selectedId, favouritesLabel, favouritesOpen, onFavourites, onSelect, isWaiting, collapsed, footer }) => {
  const still = useReducedMotion();
  const tone = (on: boolean) => (on ? "text-emerald-700" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900");
  // one tile for the whole rail: it slides from the icon that was open to the one pressed
  const tile = (
    <motion.span
      layoutId="activeRailTile"
      aria-hidden="true"
      className="absolute inset-0 rounded-xl bg-emerald-100"
      transition={still ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
    />
  );
  const divider = <div className="mx-auto my-1 w-8 shrink-0 border-t border-slate-200" />;
  // Alone, the icons stand halfway down, as in the one-level collapsed sidebar. Two growing spaces can be eased, `justify-content` cannot; half each, so they move for the whole time.
  const centring = <div aria-hidden="true" data-rail-space="" className="w-full" style={{ flexGrow: collapsed ? 0.5 : 0, transition: still ? "none" : "flex-grow 560ms cubic-bezier(0.22, 1, 0.36, 1)" }} />;
  return (
    <div
      className={cn("flex shrink-0 flex-col border-r", collapsed ? "border-transparent" : "border-slate-200")}
      // the same curve and time as the width of the sidebar, so the icons glide to its middle with the edge
      style={{ width: collapsed ? APP_SIDEBAR_COLLAPSED_WIDTH - 1 : 64, transition: still ? "none" : "width 560ms cubic-bezier(0.22, 1, 0.36, 1)" }}
    >
      <div className="flex h-14 shrink-0 items-center justify-center border-b border-slate-100">
        <div className="flex h-10 w-10 items-center justify-center">{logo}</div>
      </div>
      <motion.nav layoutScroll aria-label={tr("Main menu")} className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto py-3 [scrollbar-width:none]">
        {centring}
        <Tooltip label={favouritesLabel} side="right">
          <button type="button" aria-label={favouritesLabel} aria-pressed={favouritesOpen} onClick={onFavourites} className={cn(BUTTON, tone(favouritesOpen))}>
            {favouritesOpen && tile}
            <IconStar className="relative h-5 w-5" />
          </button>
        </Tooltip>
        {divider}
        {items.map((item) => {
          const Icon = typeof item.icon === "string" ? icons[item.icon] : item.icon;
          const selected = item.id === selectedId;
          return (
            <React.Fragment key={item.id}>
              {item.showDividerBefore && divider}
              <Tooltip label={item.label} side="right">
                <button type="button" aria-label={item.label} aria-pressed={selected} onClick={(event) => onSelect(item, event)} className={cn(BUTTON, tone(selected))}>
                  {selected && tile}
                  {Icon && <Icon className="relative h-5 w-5" />}
                  {/* the open module shows its numbers beside its entries */}
                  {(!selected || collapsed) && isWaiting(item) && (
                    <span data-testid={`waiting-dot-${item.id}`} className="pointer-events-none absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white">
                      <span className="sr-only">{tr("Work is waiting")}</span>
                    </span>
                  )}
                </button>
              </Tooltip>
              {item.showDividerAfter && divider}
            </React.Fragment>
          );
        })}
        {centring}
      </motion.nav>
      <AnimatePresence initial={false}>
        {footer && (
          <motion.div
            key="rail-footer"
            className="shrink-0"
            initial={still ? false : { opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: still ? 0 : 0.56, ease: EASE }}
          >
            {footer}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
