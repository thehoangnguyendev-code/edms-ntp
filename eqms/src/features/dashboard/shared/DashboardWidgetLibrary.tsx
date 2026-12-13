import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ImageOff, Plus, Trash2 } from "lucide-react";
import { SuccessCheck } from "@/components/ui/success-check/SuccessCheck";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/Button";
import { FormModal } from "@/components/ui/modal";
import { SearchInput } from "@/components/ui/form/SearchInput";
import { cn } from "@/components/ui/utils";
import { ADMIN_ONLY_WIDGETS, DASHBOARD_WIDGET_INFO, WIDGET_MODULES, type WidgetModule } from "@/components/dashboard/dashboardWidgetCatalog";
import type { DashboardWidgetSetting } from "@/components/dashboard/dashboardLayout";
import { useLanguage } from "@/i18n";

type Props = {
  /** Every card this person may have, on the dashboard (visible) or in the library (not visible). */
  items: DashboardWidgetSetting[];
  disabled?: boolean;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
};

const ALL = "all";
const EASE = [0.22, 1, 0.36, 1] as const;
const infoOf = (id: string) => DASHBOARD_WIDGET_INFO[id] ?? { module: "Document Control" as WidgetModule, description: "" };

/** A module chip: the app's Badge inside a button; the count is the number of cards of the module this person may have. */
function Chip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className="shrink-0 rounded-full transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40">
      <Badge color={active ? "emerald" : "slate"} className={cn("!px-3 !py-1.5 !text-sm", !active && "bg-white hover:bg-slate-50")}>
        {label}
        <span className={cn("rounded-full px-1.5 text-2xs tabular-nums", active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>{count}</span>
      </Badge>
    </button>
  );
}

/**
 * One card of the library (owner chose option A, 2026-12-03): the real card as a preview (built when it comes near the window), its name and what it shows,
 * then a footer that says in words whether the card is on the dashboard, with one button: Add, or Remove (it only takes the card off the dashboard).
 */
function PreviewCard({ item, disabled, onAdd, onRemove }: {
  item: DashboardWidgetSetting; disabled?: boolean; onAdd: () => void; onRemove: () => void;
}) {
  const { t, tLabel, language } = useLanguage();
  const info = infoOf(item.id);
  const [missing, setMissing] = useState(false);
  return (
    <article
      className={cn(
        "group flex w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-white transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-16px_rgb(15_23_42/0.35)] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        item.visible ? "border-emerald-200 hover:border-emerald-300" : "border-slate-200 hover:border-slate-300",
      )}
      data-widget-library-item={item.id}
    >
      {/* a sample picture of the card, taken once and shipped with the app: the library reads no data */}
      <div className="grid h-44 place-items-center overflow-hidden border-b border-slate-100 bg-slate-50 p-3">
        {missing ? (
          <span className="flex flex-col items-center gap-1.5 text-xs text-slate-500"><ImageOff className="h-5 w-5 text-slate-400" aria-hidden />{tLabel("No preview")}</span>
        ) : (
          <img src={`/dashboard-previews/${item.id}.webp`} alt="" loading="lazy" decoding="async" onError={() => setMissing(true)} draggable={false}
            className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
        )}
      </div>
      <div className="flex-1 px-4 pt-3.5">
        <div className="flex items-start justify-between gap-2">
          <h4 className="line-clamp-2 min-w-0 text-sm font-medium text-slate-900">{tLabel(item.label)}</h4>
          {ADMIN_ONLY_WIDGETS.has(item.id) && <Badge color="amber" size="sm" className="shrink-0">{tLabel("Admin Only")}</Badge>}
        </div>
        {info.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{tLabel(info.description)}</p>}
      </div>
      <div className="mt-3 flex min-h-[52px] items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
        {item.visible ? (
          <>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-emerald-700">
              <SuccessCheck />
              <span className="truncate">{tLabel("On your dashboard")}</span>
            </span>
            <Button size="sm" variant="ghost" disabled={disabled} aria-label={language === "vi" ? `Bỏ ${item.label} khỏi bảng điều khiển` : `Remove ${item.label}`} onClick={onRemove}
              className="shrink-0 gap-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-4 w-4" aria-hidden />
              {language === "vi" ? "Bỏ" : "Remove"}
            </Button>
          </>
        ) : (
          <>
            <span className="min-w-0 truncate text-xs text-slate-500">{tLabel(info.module)}</span>
            <Button size="sm" variant="outline-emerald" disabled={disabled} aria-label={language === "vi" ? `Thêm ${item.label}` : `Add ${item.label}`} onClick={onAdd}
              className="shrink-0 gap-1.5 !border-emerald-700 !text-emerald-700">
              <Plus className="h-4 w-4" aria-hidden />
              {t("common.add", "Add")}
            </Button>
          </>
        )}
      </div>
    </article>
  );
}

/**
 * The widget library: a dialog with one chip per module (named as its menu is). A chip shows the cards of that module, each with a sample picture of the card,
 * its name and what it shows. Adding puts a card at the end of the dashboard. The search looks through the cards of the chosen chip.
 */
export function DashboardWidgetLibrary({ items, disabled, onAdd, onRemove, onClose }: Props) {
  const { t, tLabel, language } = useLanguage();
  const reduce = useReducedMotion();
  const [query, setQuery] = useState("");
  const [module, setModule] = useState<string>(ALL);
  const needle = query.trim().toLowerCase();

  const modules = useMemo(
    () => WIDGET_MODULES.map((name) => ({ name, count: items.filter((item) => infoOf(item.id).module === name).length })).filter((entry) => entry.count > 0),
    [items],
  );
  const shown = useMemo(
    () => items.filter((item) => (module === ALL || infoOf(item.id).module === module)
      && (!needle || `${tLabel(item.label)} ${item.label} ${tLabel(infoOf(item.id).description)}`.toLowerCase().includes(needle))),
    [items, module, needle, tLabel],
  );
  const added = items.filter((item) => item.visible).length;

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={t("dashboard.widgetLibrary", "Widget Library")}
      size="3xl"
      className="!max-w-6xl"
      showCancel={false}
      confirmText={t("dashboard.done", "Done")}
      footerLeft={<span className="text-xs text-slate-500">{language === "vi" ? `${added}/${items.length} thẻ đang có trên bảng điều khiển.` : `${added} of ${items.length} cards are on your dashboard.`}</span>}
    >
      <div className="space-y-4">
        {/* search and chips stay at the top of the dialog while the cards scroll under them */}
        <div className="sticky -top-4 z-10 -mx-4 -mt-4 space-y-3 border-b border-slate-100 bg-white px-4 pb-3 pt-4 sm:-top-5 sm:-mx-6 sm:-mt-5 sm:px-6 sm:pt-5">
        <SearchInput value={query} onChange={setQuery} placeholder={t("dashboard.searchCards", "Search cards…")} ariaLabel={t("dashboard.searchCards", "Search cards")} />
        <div className="flex min-w-0 gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0" role="group" aria-label={tLabel("Modules")}>
          <Chip label={tLabel("All")} count={items.length} active={module === ALL} onClick={() => setModule(ALL)} />
          {modules.map((entry) => (
            <Chip key={entry.name} label={tLabel(entry.name)} count={entry.count} active={module === entry.name} onClick={() => setModule(entry.name)} />
          ))}
        </div>
        </div>
        {shown.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500">{t("dashboard.noCardMatch", "No card matches.")}</p>
        ) : (
          <div key={module} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence initial={false}>
              {shown.map((item, index) => (
                <motion.div
                  key={item.id}
                  className="flex min-w-0"
                  // each card rises in when it scrolls into view, the cards of one row one after the other
                  initial={reduce ? false : { opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "0px 0px -40px 0px" }}
                  exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.15 } }}
                  transition={{ duration: 0.4, ease: EASE, delay: reduce ? 0 : (index % 3) * 0.06 }}
                >
                  <PreviewCard item={item} disabled={disabled} onAdd={() => onAdd(item.id)} onRemove={() => onRemove(item.id)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </FormModal>
  );
}
