import React from "react";
import { Link } from "react-router-dom";
import { IconArrowRight, IconChecklist } from "@tabler/icons-react";
import { NAV_CONFIG } from "@/config/menu";
import { tr } from "@/i18n";
import { useNavTaskCounts, type NavTaskCounts } from "@/lib/navTaskCounts";
import type { NavItem } from "@/types/app";

export interface Waiting { id: string; names: string[]; path: string; count: number; shared: boolean }

/** The entries of the menu with something waiting, the closest one only: a parent that adds up its entries is not listed beside them. */
export const waitingEntries = (items: NavItem[], counts: NavTaskCounts, above: string[] = []): Waiting[] =>
  items.flatMap((item) => {
    const names = [...above, item.label];
    const below = waitingEntries(item.children ?? [], counts, names);
    if (below.length > 0) return below;
    const own = counts.counts[item.id];
    const count = own ?? counts.shared[item.id];
    return count > 0 && item.path ? [{ id: item.id, names, path: item.path, count, shared: own === undefined }] : [];
  });

/** What waits for the signed-in person, from the same numbers as the menu. No AI service is asked. */
export const WaitingList: React.FC<{ onNavigate?: () => void; whenNone?: React.ReactNode }> = ({ onNavigate, whenNone = null }) => {
  const waiting = waitingEntries(NAV_CONFIG, useNavTaskCounts());
  if (waiting.length === 0) return <>{whenNone}</>;
  return (
    <section aria-label={tr("Waiting for you")} className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-left">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900"><IconChecklist className="h-4 w-4 text-emerald-600" />{tr("Waiting for you")}</p>
      <ul className="space-y-0.5">
        {waiting.map((entry) => (
          <li key={entry.id}>
            <Link to={entry.path} onClick={onNavigate} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-xs text-slate-700 hover:bg-emerald-50">
              <span className="min-w-6 rounded-full bg-emerald-50 px-1.5 py-0.5 text-center text-2xs font-semibold tabular-nums text-emerald-700">{entry.count}</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {entry.names.map((name) => tr(name)).join(" › ")}
                {entry.shared && <span className="text-slate-400"> · {tr("Shared queue")}</span>}
              </span>
              <IconArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
