import React from 'react';
import { IconHistory } from '@tabler/icons-react';
import { TabNav, type TabItem } from '@/components/ui/tabs';
import { getCatalogLanguage } from "@/i18n";

/** The last tab of every page that is split into tabs: the Audit Trail of that page of Configuration. */
export const HISTORY_TAB = { id: 'history', label: 'History', icon: IconHistory } as const;

interface ConfigTabsProps<T extends string> {
  tabs: ReadonlyArray<TabItem & { id: T }>;
  activeTab: T;
  onChange: (tab: T) => void;
  /** Tabs that hold a change that is not saved yet; they get a dot. */
  changed?: ReadonlySet<T>;
  /** Tabs with something wrong that blocks saving; they get a red dot. */
  invalid?: ReadonlySet<T>;
  /** Retained for caller compatibility; resetting uses the page-header Reset action. */
  onReset?: (tab: T) => void;
  ariaLabel: string;
  /** Makes the ids of the tabs and panels unique when two pages are ever open together. */
  idPrefix: string;
  children: React.ReactNode;
}

/**
 * The tab bar of a Configuration page and the panel under it. The page keeps one draft and one Save button; the tabs only choose which part of
 * the draft is on the screen, so changing tab never loses an edit.
 */
export function ConfigTabs<T extends string>({ tabs, activeTab, onChange, changed, invalid, ariaLabel, idPrefix, children }: ConfigTabsProps<T>) {
  const items = React.useMemo(
    () =>
      tabs.map((tab) =>
        invalid?.has(tab.id)
          ? { ...tab, dot: true, dotLabel: 'Needs correction', dotTone: 'danger' as const }
          : changed?.has(tab.id)
            ? { ...tab, dot: true, dotLabel: 'Not saved yet' }
            : tab,
      ),
    [tabs, changed, invalid, getCatalogLanguage()],
  );
  return (
    <div>
      <TabNav
        tabs={items}
        activeTab={activeTab}
        onChange={(id) => onChange(id as T)}
        ariaLabel={ariaLabel}
        tabIdPrefix={`${idPrefix}-tab`}
        panelIdPrefix={`${idPrefix}-panel`}
      />
      <div role="tabpanel" id={`${idPrefix}-panel-${activeTab}`} aria-labelledby={`${idPrefix}-tab-${activeTab}`} className="p-4 md:p-5">
        {children}
      </div>
    </div>
  );
}

/** The tab named in the address, or the first tab when there is none or it is not one of the tabs. */
export function tabFromParam<T extends string>(ids: ReadonlyArray<T>, value: string | null | undefined): T {
  return (ids as ReadonlyArray<string>).includes(value ?? '') ? (value as T) : ids[0];
}

/** The tabs that hold a change that is not saved yet, found by comparing the draft with what was last saved, field by field. */
export function changedTabs<T extends string>(
  draft: object | undefined | null,
  saved: object | undefined | null,
  fields: Record<T, ReadonlyArray<string>>,
): Set<T> {
  const changed = new Set<T>();
  if (!draft || !saved) return changed;
  const d = draft as Record<string, unknown>;
  const s = saved as Record<string, unknown>;
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  (Object.keys(fields) as T[]).forEach((id) => {
    if (fields[id].some((key) => !same(d[key], s[key]))) changed.add(id);
  });
  return changed;
}

/** The draft with the named fields put back to their saved values (a field the saved copy does not have is removed). */
export function revertFields<C extends object>(draft: C, saved: C | null | undefined, fields: ReadonlyArray<string>): C {
  if (!saved) return draft;
  const next = { ...(draft as Record<string, unknown>) };
  const source = saved as Record<string, unknown>;
  fields.forEach((key) => {
    if (key in source) next[key] = JSON.parse(JSON.stringify(source[key]));
    else delete next[key];
  });
  return next as C;
}
