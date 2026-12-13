import React, { useState } from "react";
import { Lock, Pin, PinOff, SlidersHorizontal } from "lucide-react";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button/Button";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { DraggableReorderList } from "@/components/ui/draggable-reorder-list/DraggableReorderList";
import { cn } from "@/components/ui/utils";
import { MAX_PINNED_COLUMNS, normalizeColumnOrder, type CustomizableColumn } from "./useTableColumnPreferences";
import { IconLock, IconPin, IconPinnedOff } from "@tabler/icons-react";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { useLanguage, tr, trFormat } from "@/i18n";

/** Every row of the drawer, movable or fixed, is this high, whatever it holds (a switch, a pin button or only a lock). */
const ROW_HEIGHT = "min-h-[50px]";
const FIXED_ROW = `flex ${ROW_HEIGHT} items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3`;

interface CustomColumnDrawerProps {
  columns: CustomizableColumn[];
  onApply: (columns: CustomizableColumn[]) => void | Promise<void>;
  onReset: () => void | Promise<void>;
  disabled?: boolean;
  /** Columns the table always shows in a fixed position (for example Action). Listed locked, without a switch. */
  fixedColumns?: { id: string; label: string }[];
  /** Pinning needs a horizontally scrolling desktop table. Off on mobile, where the table scrolls natively. */
  allowPin?: boolean;
}

/** Pinned columns must stay a continuous block at the start of the movable list. */
function pinnedBlockIsContiguous(list: CustomizableColumn[]): boolean {
  const firstUnpinned = list.findIndex((column) => !(column.pinned && column.visible));
  if (firstUnpinned < 0) return true;
  return list.slice(firstUnpinned).every((column) => !(column.pinned && column.visible));
}

/**
 * Shared "Custom Column" control for every data table. Changes are made on a draft inside a drawer
 * and only saved for the signed-in user when Apply is pressed.
 *
 * Rules (enforced here and in normalizeColumnOrder):
 * - Locked columns cannot be hidden or dragged. No. and Expand can be pinned independently.
 * - Fixed columns (Action) cannot be changed.
 * - Only a continuous run from the left can be pinned, right after the locked columns. A drag that
 *   would break that run is ignored.
 * - At most MAX_PINNED_COLUMNS columns can be pinned.
 * - A hidden column is never pinned.
 * - The last pinned column carries a divider line in the table.
 */
export const CustomColumnDrawer: React.FC<CustomColumnDrawerProps> = ({
  columns,
  onApply,
  onReset,
  disabled = false,
  fixedColumns = [],
  allowPin = true,
}) => {
  const { t, tLabel } = useLanguage();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CustomizableColumn[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const openDrawer = () => {
    setDraft(normalizeColumnOrder(columns));
    setQuery("");
    setOpen(true);
  };

  const ordered = normalizeColumnOrder(draft);
  const movable = ordered.filter((column) => !column.locked);
  const lockedColumns = ordered.filter((column) => column.locked);
  const pinnedCount = movable.filter((column) => column.pinned && column.visible).length;
  const searching = query.trim().length > 0;
  const needle = query.trim().toLowerCase();
  const matches = (label: string) => tr(label).toLowerCase().includes(needle);

  const update = (id: string, patch: Partial<CustomizableColumn>) =>
    setDraft((previous) =>
      previous.map((column) => {
        if (column.id !== id) return column;
        const next = { ...column, ...patch };
        if (next.visible === false) next.pinned = false;
        return next;
      }),
    );

  const togglePin = (column: CustomizableColumn) => {
    if (!column.pinned && pinnedCount >= MAX_PINNED_COLUMNS) return;
    update(column.id, { pinned: !column.pinned });
  };

  // Accepts the reordered movable list only if the pinned columns still form a block at its start.
  const reorder = (next: CustomizableColumn[]) => {
    if (searching || !pinnedBlockIsContiguous(next)) return;
    setDraft((previous) => {
      const lockedFirst = normalizeColumnOrder(previous).filter((column) => column.locked);
      const merged = [...lockedFirst, ...next].map((column, index) => ({ ...column, order: index }));
      return merged;
    });
  };

  const apply = async () => {
    // The drawer closes at once and the table changes under it, so the motion of the columns does not wait for the server to answer and is not played behind the drawer.
    // If the server refuses, the table returns to what it was and the screen says so.
    setOpen(false);
    setSaving(true);
    try {
      await onApply(normalizeColumnOrder(draft));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setOpen(false);
    setSaving(true);
    try {
      await onReset();
    } finally {
      setSaving(false);
    }
  };

  const visibleMovable = movable.filter((column) => matches(column.label));
  const visibleLocked = lockedColumns.filter((column) => matches(column.label));
  const visibleFixed = fixedColumns.filter((column) => matches(column.label));
  const nothingMatches = visibleMovable.length === 0 && visibleLocked.length === 0 && visibleFixed.length === 0;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-haspopup="dialog"
        disabled={disabled || saving}
        onClick={openDrawer}
        title={tLabel("Custom Column")}
        aria-label={tLabel("Custom Column")}
        className="h-9 w-9 shrink-0 md:h-9 md:w-9"
      >
        {/* Icon only: the name is the tooltip and what a screen reader reads. As high as the buttons beside it in a filter row (Filter, Clear Filters: h-9); the icon-sm size has no horizontal padding, so the icon cannot be squeezed. */}
        <SlidersHorizontal className="h-4 w-4 shrink-0" />
      </Button>

      {open && (
        <Drawer
          title={tLabel("Custom Column")}
          subtitlePlacement="below"
          subtitle={t("customColumns.subtitle", "Pin No. and Expand independently. Show, hide, pin and reorder up to {count} additional columns.").replace("{count}", String(MAX_PINNED_COLUMNS))}
          onClose={() => setOpen(false)}
          footer={
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={saving}>
                {t("customColumns.reset", "Reset to Default")}
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
                  {tr("Cancel")}
                </Button>
                <Button type="button" size="sm" onClick={apply} disabled={saving}>
                  {tr("Apply")}
                </Button>
              </div>
            </div>
          }
        >
          <div className="mb-3">
            <FilterSearchInput
              aria-label={tr("Search columns")}
              placeholder={tr("Search columns...")}
              value={query}
              onChange={setQuery}
              debounceMs={SEARCH_DEBOUNCE_MS}
            />
          </div>

          <DraggableReorderList
            items={visibleMovable}
            onReorder={reorder}
            header={visibleLocked.map((column) => (
              <div key={column.id} className={FIXED_ROW}>
                <IconLock aria-label={tr("Always visible")} className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{tr(column.label)}</span>
                {allowPin && (column.rowNumber || column.id === "expand") && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn("h-7 w-7 md:h-7 md:w-7", column.pinned ? "text-emerald-600" : "text-slate-400")}
                    aria-label={`${column.pinned ? tr("Unpin") : tr("Pin")} ${tr(column.label)}`}
                    aria-pressed={Boolean(column.pinned)}
                    onClick={() => update(column.id, { pinned: !column.pinned })}
                  >
                    {column.pinned ? <IconPin className="h-4 w-4" /> : <IconPinnedOff className="h-4 w-4" />}
                  </Button>
                )}
              </div>
            ))}
            footer={visibleFixed.map((column) => (
              <LockedRow key={column.id} label={tr(column.label)} />
            ))}
            rowClassName={ROW_HEIGHT}
            renderRow={(column) => (
              <div className="flex items-center gap-2">
                {allowPin && <button
                  type="button"
                  aria-label={column.pinned ? `${tr("Unpin")} ${tr(column.label)}` : `${tr("Pin")} ${tr(column.label)}`}
                  aria-pressed={Boolean(column.pinned)}
                  disabled={!column.pinned && (!column.visible || pinnedCount >= MAX_PINNED_COLUMNS)}
                  title={
                    !column.pinned && pinnedCount >= MAX_PINNED_COLUMNS
                      ? trFormat("You can pin at most {count} columns", { count: MAX_PINNED_COLUMNS })
                      : !column.pinned && !column.visible
                        ? tr("Show the column before pinning it")
                        : undefined
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => togglePin(column)}
                  className={cn(
                    "rounded-md p-1 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40",
                    column.pinned ? "text-emerald-600" : "text-slate-400",
                  )}
                >
                  {column.pinned ? <IconPin className="h-4 w-4" /> : <IconPinnedOff className="h-4 w-4" />}
                </button>}
                <span onPointerDown={(event) => event.stopPropagation()}>
                  <Switch checked={column.visible} onChange={(checked) => update(column.id, { visible: checked })} />
                </span>
              </div>
            )}
            className={cn(searching && "opacity-90")}
          />

          {nothingMatches && (
            <p className="py-6 text-center text-sm text-slate-500">{trFormat("No columns match \"{query}\".", { query: query.trim() })}</p>
          )}
        </Drawer>
      )}
    </>
  );
};

/** A row the user cannot change: it shows a lock and no switch. */
const LockedRow: React.FC<{ label: string }> = ({ label }) => (
  <div className={FIXED_ROW}>
    <IconLock aria-label={tr("Fixed column")} className="h-4 w-4 shrink-0 text-slate-400" />
    <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{label}</span>
  </div>
);
