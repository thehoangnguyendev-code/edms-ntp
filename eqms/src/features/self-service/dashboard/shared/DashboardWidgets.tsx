import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { SlidersHorizontal, Check, X, RotateCcw, LayoutGrid, MoveDiagonal2 } from "lucide-react";
import ReactGridLayout, { useContainerWidth, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { DashboardWidgetLibrary } from "./DashboardWidgetLibrary";
import { DashboardWidgetTile, DRAG_HANDLE_CLASS } from "./DashboardWidgetTile";
import { useDashboardEntrance } from "./useDashboardEntrance";
import {
  FREE_GRID_MIN_PX,
  GAP_PX,
  GRID_COLS,
  MAX_H,
  MIN_H,
  MIN_W,
  ROW_PX,
  flowLayout,
  readSaved,
  readingOrder,
  spanOf,
  toSavedWidget,
  type DashboardWidgetSetting,
} from "./dashboardLayout";
import styles from "./DashboardWidgets.module.css";
import { useLanguage, tr } from "@/i18n";
import { expandDashboardWidgets } from "./dashboardWidgetCatalog";
import { useToast } from "@/components/ui/toast/Toast";
import { api } from "@/services/api/client";
import {
  DASHBOARD_LAYOUT_PREFERENCE,
  userUiPreferencesApi,
  type DashboardLayoutPreference,
} from "@/services/api/userUiPreferences";

export type DashboardWidget = {
  id: string;
  label: string;
  width: "half" | "full";
  content: ReactNode;
  /** false: the card is in the widget library and appears on the dashboard only once a person adds it. */
  defaultVisible?: boolean;
  /** true: a card that leads the dashboard; a saved layout that does not know it yet shows it first, not last. */
  leading?: boolean;
};
type Widget = DashboardWidget;
type Setting = DashboardWidgetSetting;
type Unplaced = Omit<Setting, "x" | "y"> & { x?: number; y?: number };

/** A card's height before its content has been measured, in rows. */
const FIRST_ROWS = 10;
/** The row below the lowest of these cards (y only orders the cards: the grid moves every card up as far as it can). */
const rowBelow = (items: Array<{ y: number; h?: number }>) => items.reduce((max, item) => Math.max(max, item.y + (item.h ?? 1)), 0);

/** Visible cards without a place are laid out row after row from `top`; hidden ones get any place (it is not shown). */
function place(items: Unplaced[], top: number): Setting[] {
  const flowed = flowLayout(items.filter((item) => item.visible && (item.x === undefined || item.y === undefined)));
  let next = 0;
  return items.map((item) => {
    if (item.x !== undefined && item.y !== undefined) return item as Setting;
    if (!item.visible) return { ...item, x: 0, y: 0 };
    const placed = flowed[next++];
    return { ...item, x: placed.x, y: placed.y + top };
  });
}

/** The places of the grid, as it shows them now, written into the cards (a height only for cards that have their own). */
function takePlaces(items: Setting[], places: Layout): Setting[] {
  const at = new Map(places.map((entry) => [entry.i, entry]));
  return items.map((item) => {
    const entry = at.get(item.id);
    return entry && item.visible ? { ...item, x: entry.x, y: entry.y, w: entry.w } : item;
  });
}

/**
 * The dashboard cards on a 12-column grid (react-grid-layout). While customising, a card is moved by its bar and resized from its bottom-right corner:
 * the card follows the pointer or finger, a dashed outline shows where it will land and the other cards glide out of its way. On a narrow dashboard the cards
 * are listed in reading order (two columns, then one) and only added or removed.
 * Only caller-provided, authorized widgets can be rendered; a stored ID cannot grant data access.
 * `title` sits at the left of the toolbar, and stays above the editing bar while the layout is being customised.
 */
export function DashboardWidgets({ widgets, title }: { widgets: Widget[]; title?: ReactNode }) {
  const { t } = useLanguage();
  const defaults = useMemo<Unplaced[]>(
    () => widgets.map(({ id, label, width, defaultVisible }) => ({ id, label, w: spanOf(width) ?? 6, visible: defaultVisible !== false })),
    [widgets],
  );
  const [saved, setSaved] = useState<DashboardLayoutPreference["widgets"]>();
  const [draft, setDraft] = useState<Setting[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [arranging, setArranging] = useState(false);
  /** Measured content height, in rows, of the cards without a height of their own. */
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const free = width >= FREE_GRID_MIN_PX;
  useDashboardEntrance(containerRef, mounted);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();
  /** The places the grid shows now (after it moved the cards up), used by the keyboard, the library and saving. */
  const shown = useRef<Layout>([]);

  useEffect(() => {
    let active = true;
    userUiPreferencesApi
      .get<DashboardLayoutPreference>(DASHBOARD_LAYOUT_PREFERENCE)
      .then(async (value) => {
        if (!Array.isArray(value.widgets)) {
          try {
            value = (await api.get<DashboardLayoutPreference>("/dashboard/layout/default")).data;
          } catch {
            /* The built-in layout remains available if role defaults are unavailable. */
          }
        }
        if (active && Array.isArray(value.widgets)) setSaved(value.widgets);
      })
      .catch(() => {
        if (active) showToast({ type: "error", title: tr("Dashboard settings unavailable"), message: tr("The default layout is shown.") });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const ordered = useMemo<Setting[]>(() => {
    if (!saved) return place(defaults, 0);
    const lookup = new Map(defaults.map((item) => [item.id, item]));
    const known: Unplaced[] = [];
    for (const raw of expandDashboardWidgets(saved)) {
      const item = readSaved(raw);
      const original = item && lookup.get(item.id);
      if (item && original) {
        known.push({ ...original, visible: item.visible, w: item.w, h: item.h, x: item.x, y: item.y });
        lookup.delete(item.id);
      }
    }
    // cards the saved layout does not know yet: a leading card comes first, any other at the end
    const leading = new Set(widgets.filter((widget) => widget.leading).map((widget) => widget.id));
    const unknown = [...lookup.values()];
    const first = place(unknown.filter((item) => leading.has(item.id)), 0);
    const shift = rowBelow(first.filter((item) => item.visible).map(({ y }) => ({ y })));
    const middle = place(known, 0).map((item) => (item.visible ? { ...item, y: item.y + shift } : item));
    const end = place(unknown.filter((item) => !leading.has(item.id)), rowBelow(middle.filter((item) => item.visible)) + 1);
    return [...first, ...middle, ...end];
  }, [defaults, saved, widgets]);

  const layout = editing ? draft : ordered;
  const visible = useMemo(() => layout.filter((item) => item.visible), [layout]);
  const rowsOf = useCallback((item: Setting) => item.h ?? measured[item.id] ?? FIRST_ROWS, [measured]);
  const gridLayout = useMemo<Layout>(
    () => visible.map((item) => ({ i: item.id, x: item.x, y: item.y, w: item.w, h: rowsOf(item), minW: MIN_W, minH: MIN_H, maxH: MAX_H })),
    [visible, rowsOf],
  );

  const update = (id: string, patch: Partial<Setting>) => setDraft((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  /** A card added from the library goes below every card, where it is seen. */
  const addFromLibrary = (id: string) =>
    setDraft((items) => {
      const bottom = shown.current.reduce((max, entry) => Math.max(max, entry.y + entry.h), 0);
      return items.map((item) => (item.id === id ? { ...item, visible: true, x: 0, y: bottom } : item));
    });
  /** Keyboard move: a column left or right, or swap places with the card before or after it in reading order. */
  const keyMove = (id: string, direction: "left" | "right" | "up" | "down") =>
    setDraft((items) => {
      const current = takePlaces(items, shown.current);
      const order = readingOrder(current.filter((item) => item.visible));
      const index = order.findIndex((item) => item.id === id);
      const card = order[index];
      if (!card) return items;
      if (direction === "left" || direction === "right") {
        const x = Math.max(0, Math.min(GRID_COLS - card.w, card.x + (direction === "left" ? -1 : 1)));
        return current.map((item) => (item.id === id ? { ...item, x } : item));
      }
      const other = order[index + (direction === "up" ? -1 : 1)];
      if (!other) return items;
      const [upper, lower] = direction === "up" ? [card, other] : [other, card];
      // the two cards swap places; the one that goes up is put just above the other so the grid keeps that order
      return current.map((item) => {
        if (item.id === upper.id) return { ...item, x: Math.min(Math.min(card.x, other.x), GRID_COLS - item.w), y: Math.min(card.y, other.y) };
        if (item.id === lower.id) return { ...item, x: Math.min(Math.max(card.x, other.x), GRID_COLS - item.w), y: Math.min(card.y, other.y) + 1 };
        return item;
      });
    });
  /** Keyboard resize: a column narrower or wider, a row lower or taller (the card then keeps that height). */
  const keyResize = (id: string, dw: number, dh: number) =>
    setDraft((items) =>
      takePlaces(items, shown.current).map((item) => {
        if (item.id !== id) return item;
        const w = Math.max(MIN_W, Math.min(GRID_COLS, item.w + dw));
        const h = dh ? Math.max(MIN_H, Math.min(MAX_H, rowsOf(item) + dh)) : item.h;
        return { ...item, w, x: Math.min(item.x, GRID_COLS - w), h };
      }),
    );

  const save = async () => {
    setSaving(true);
    try {
      const unrelated = (saved ?? []).filter((item) => !defaults.some((allowed) => allowed.id === item.id));
      const next = [...takePlaces(draft, free ? shown.current : []).map(toSavedWidget), ...unrelated];
      await userUiPreferencesApi.save(DASHBOARD_LAYOUT_PREFERENCE, { widgets: next });
      setSaved(next);
      setOpen(false);
      setEditing(false);
    } catch {
      showToast({ type: "error", title: tr("Unable to save dashboard"), message: tr("Please try again.") });
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    setSaving(true);
    try {
      await api.delete(`/user-ui-preferences/${DASHBOARD_LAYOUT_PREFERENCE}`);
      const fallback = await api.get<DashboardLayoutPreference>("/dashboard/layout/default").catch(() => undefined);
      setSaved(Array.isArray(fallback?.data?.widgets) ? fallback.data.widgets : undefined);
      setOpen(false);
      setEditing(false);
    } catch {
      showToast({ type: "error", title: t("dashboard.resetFailed", "Unable to reset dashboard"), message: t("knowledge.pleaseTryAgain", "Please try again.") });
    } finally {
      setSaving(false);
    }
  };
  const startEditing = (library: boolean) => {
    setDraft(takePlaces(ordered, free ? shown.current : []));
    setEditing(true);
    setOpen(library);
  };

  const tile = (item: Setting) => (
    <DashboardWidgetTile
      item={item}
      rows={rowsOf(item)}
      editing={editing}
      arrangeable={free}
      disabled={saving}
      onMeasure={(rows) => setMeasured((current) => (current[item.id] === rows ? current : { ...current, [item.id]: rows }))}
      onKeyMove={(direction) => keyMove(item.id, direction)}
      onKeyResize={(dw, dh) => keyResize(item.id, dw, dh)}
      onAutoHeight={() => update(item.id, { h: undefined })}
      onRemove={() => update(item.id, { visible: false })}
    >
      {widgets.find((widget) => widget.id === item.id)?.content}
    </DashboardWidgetTile>
  );

  return (
    <div className="space-y-4">
      {editing && title && <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight text-slate-900">{title}</h1>}
      <div
        className={
          editing
            ? "sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3 shadow-sm"
            : title ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" : "flex justify-end"
        }
      >
        {editing ? (
          <>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">{t("dashboard.customize", "Customize Dashboard")}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {free
                  ? t("dashboard.customizeHint", "Drag a card to move it. Drag its bottom-right corner to resize it. Add more cards from the Widget Library.")
                  : tr("Widen the window to move or resize cards. You can still add and remove cards.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={saving || arranging} onClick={() => setOpen(true)}>
                <LayoutGrid className="mr-1.5 h-4 w-4" />
                {t("dashboard.widgetLibrary", "Widget Library")}
              </Button>
              <Button variant="ghost" size="sm" disabled={saving || arranging} onClick={() => void reset()}>
                <RotateCcw className="mr-1.5 h-4 w-4" />
                {t("dashboard.reset", "Reset")}
              </Button>
              <Button variant="outline" size="sm" disabled={saving || arranging} onClick={() => { setOpen(false); setEditing(false); }}>
                <X className="mr-1.5 h-4 w-4" />
                {t("shell.cancel", "Cancel")}
              </Button>
              <Button size="sm" loading={saving} disabled={arranging} onClick={() => void save()}>
                <Check className="mr-1.5 h-4 w-4" />
                {t("dashboard.saveLayout", "Save Layout")}
              </Button>
            </div>
          </>
        ) : (
          <>
            {title && <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight text-slate-900">{title}</h1>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={loading} className="gap-2" onClick={() => startEditing(true)}>
                <LayoutGrid className="h-4 w-4" />
                {t("dashboard.addWidgets", "Add Widgets")}
              </Button>
              <Button variant="outline" size="sm" disabled={loading} className="gap-2" onClick={() => startEditing(false)}>
                <SlidersHorizontal className="h-4 w-4" />
                {t("dashboard.customize", "Customize Dashboard")}
              </Button>
            </div>
          </>
        )}
      </div>
      <div ref={containerRef} aria-label={t("dashboard.widgets", "Dashboard widgets")}>
        {mounted && free && (
          <ReactGridLayout
            width={width}
            layout={gridLayout}
            className={cn(styles.grid, editing && styles.editing, arranging && styles.arranging)}
            gridConfig={{ cols: GRID_COLS, rowHeight: ROW_PX, margin: [GAP_PX, GAP_PX], containerPadding: [0, 0] }}
            dragConfig={{ enabled: editing && !saving, handle: `.${DRAG_HANDLE_CLASS}`, enableUserSelectHack: false }}
            resizeConfig={{
              enabled: editing && !saving,
              handles: ["se"],
              enableUserSelectHack: false,
              handleComponent: (axis, ref) => (
                <span ref={ref as Ref<HTMLSpanElement>} className={cn(styles.resize, `react-resizable-handle react-resizable-handle-${axis}`)} aria-hidden
                  title={tr("Drag to resize")}>
                  <MoveDiagonal2 className="h-3.5 w-3.5" />
                </span>
              ),
            }}
            onLayoutChange={(next) => {
              shown.current = next;
              if (editing) setDraft((items) => {
                const placed = takePlaces(items, next);
                return placed.every((item, index) => item.x === items[index].x && item.y === items[index].y && item.w === items[index].w) ? items : placed;
              });
            }}
            onDragStart={() => setArranging(true)}
            onDragStop={() => setArranging(false)}
            onResizeStart={() => setArranging(true)}
            onResizeStop={(_layout, oldItem, newItem) => {
              setArranging(false);
              // a height dragged by hand is kept; a width change alone leaves an automatic height automatic
              if (newItem && oldItem && newItem.h !== oldItem.h) update(newItem.i, { h: newItem.h });
            }}
          >
            {visible.map((item) => <div key={item.id}>{tile(item)}</div>)}
          </ReactGridLayout>
        )}
        {mounted && !free && (
          <div className={cn(styles.list, editing && styles.editing)}>
            {readingOrder(visible).map((item) => <div key={item.id} className={item.w > 6 ? styles.wide : undefined}>{tile(item)}</div>)}
          </div>
        )}
      </div>
      {!layout.some((item) => item.visible) && (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-12 text-center text-sm text-slate-500">
          {t("dashboard.noCard", "No card is on the dashboard. Open the Widget Library to add one.")}
        </div>
      )}
      {open && (
        <DashboardWidgetLibrary
          items={draft}
          disabled={saving}
          onAdd={addFromLibrary}
          onRemove={(id) => update(id, { visible: false })}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
