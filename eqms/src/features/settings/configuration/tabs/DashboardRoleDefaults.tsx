import { trFormat as __ariaTrFormat } from "@/i18n";
import { DASHBOARD_WIDGETS as WIDGETS, LIBRARY_ONLY_WIDGETS, expandDashboardWidgets } from '@/features/self-service/dashboard/shared/dashboardWidgetCatalog';
import { GRID_COLS, flowLayout, readSaved, spanOf, toSavedWidget, widthFraction } from '@/features/self-service/dashboard/shared/dashboardLayout';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '@/services/api/client';
import { Button } from '@/components/ui/button/Button';
import { Checkbox } from '@/components/ui/checkbox/Checkbox';
import { Select } from '@/components/ui/select/Select';
import { DraggableReorderList } from '@/components/ui/draggable-reorder-list/DraggableReorderList';
import { useToast } from '@/components/ui/toast/Toast';
import { tr } from "@/i18n";

/** The widths a default can give a card, in columns of 12 (1/4 … full). */
const WIDTHS = [3, 4, 6, 8, 9, GRID_COLS];
type Item = { id: string; label: string; visible: boolean; w: number; h?: number };
type Role = { id: string; name: string };
type RoleLayout = { roleId: string; priority: number; layout: { widgets: Omit<Item, 'label'>[] } };
const initial = (): Item[] => WIDGETS.map(([id, label, width]) => ({ id, label, w: spanOf(width) ?? 6, visible: !LIBRARY_ONLY_WIDGETS.has(id) }));

export function DashboardRoleDefaults() {
  const [roles, setRoles] = useState<Role[]>([]), [saved, setSaved] = useState<RoleLayout[]>([]);
  const [selected, setSelected] = useState(''), [priority, setPriority] = useState(100), [items, setItems] = useState<Item[]>(initial);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();
  const load = async () => {
    try {
      const [options, layouts] = await Promise.all([api.get<Role[]>('/dashboard/layout/roles/options'), api.get<RoleLayout[]>('/dashboard/layout/roles')]);
      setRoles(options.data); setSaved(layouts.data);
    } catch { showToast({ type: 'error', title: tr('Unable to load dashboard defaults'), message: tr('Please try again.') }); }
  };
  useEffect(() => { void load(); }, []);
  const select = (id: string) => {
    setSelected(id);
    const record = saved.find(row => row.roleId === id), lookup = new Map(initial().map(item => [item.id, item]));
    const ordered: Item[] = [];
    // the list follows the reading order of the saved places (top to bottom, left to right); an older default is already in its order
    const read = expandDashboardWidgets((record?.layout.widgets ?? []) as Array<{ id: string }>).map(readSaved).filter((entry) => entry !== null);
    const inOrder = read.map((entry, index) => ({ entry, index })).sort((a, b) => (a.entry.y ?? 0) - (b.entry.y ?? 0) || (a.entry.x ?? 0) - (b.entry.x ?? 0) || a.index - b.index);
    for (const { entry } of inOrder) { const item = lookup.get(entry.id); if (item) { ordered.push({ ...item, visible: entry.visible, w: entry.w, h: entry.h }); lookup.delete(entry.id); } }
    setItems([...ordered, ...lookup.values()]); setPriority(record?.priority ?? 100);
  };
  // the same move as dragging, for the keyboard and for touch screens
  const move = (index: number, delta: number) => setItems(rows => {
    const next = [...rows], target = index + delta;
    if (target < 0 || target >= next.length) return rows;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api.put(`/dashboard/layout/roles/${selected}`, { priority, layout: { widgets: [...flowLayout(items.filter((item) => item.visible)), ...items.filter((item) => !item.visible).map((item) => ({ ...item, x: 0, y: 0 }))].map(toSavedWidget) } });
      await load(); showToast({ type: 'success', title: tr('Dashboard defaults saved'), message: 'The access profile defaults have been updated.' });
    } catch { showToast({ type: 'error', title: tr('Unable to save dashboard defaults'), message: tr('Please try again.') }); }
    finally { setSaving(false); }
  };
  return <section className="space-y-3 border-t border-slate-100 pt-4">
    <p className="text-xs font-semibold uppercase text-slate-500">{tr("Dashboard defaults by access profile")}</p>
    <p className="text-xs text-slate-500">{tr("Lower priority numbers take precedence. Users can customize their own layout; widget access still follows their permissions.")}</p>
    <div className="grid gap-3 sm:grid-cols-2"><Select label={tr("Access profile")} value={selected} options={roles.map(role => ({ label: role.name, value: role.id }))} onChange={select} placeholder={tr("Select access profile")} />
      <label className="text-sm text-slate-700">{tr("Priority")}<input type="number" min={1} max={100000} value={priority} onChange={e => setPriority(Math.max(1, Math.min(100000, Number(e.target.value) || 1)))} className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3" /></label></div>
    {selected && <><DraggableReorderList items={items} onReorder={setItems} renderRow={item => <div className="flex items-center gap-2" onPointerDown={e => e.stopPropagation()}><Button size="icon-sm" variant="ghost" aria-label={__ariaTrFormat("Move {v1} up", { v1: item.label })} disabled={items[0]?.id === item.id} onClick={() => move(items.findIndex(row => row.id === item.id), -1)}><ChevronUp className="h-4 w-4" /></Button><Button size="icon-sm" variant="ghost" aria-label={__ariaTrFormat("Move {v1} down", { v1: item.label })} disabled={items.at(-1)?.id === item.id} onClick={() => move(items.findIndex(row => row.id === item.id), 1)}><ChevronDown className="h-4 w-4" /></Button><Checkbox label={tr("Show")} checked={item.visible} onChange={visible => setItems(rows => rows.map(row => row.id === item.id ? { ...row, visible } : row))} /><Button variant="outline" size="sm" onClick={() => setItems(rows => rows.map(row => row.id === item.id ? { ...row, w: WIDTHS[(WIDTHS.indexOf(row.w) + 1) % WIDTHS.length] } : row))} aria-label={__ariaTrFormat("Width of {v1}", { v1: item.label })} className="tabular-nums">{widthFraction(item.w)}</Button></div>} /><Button size="sm" loading={saving} onClick={() => void save()}>{tr("Save Dashboard Defaults")}</Button></>}
  </section>;
}
