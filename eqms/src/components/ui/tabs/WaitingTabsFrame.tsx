import type { ReactNode } from "react";
import { tr } from "@/i18n";
import { TabNav } from "@/components/ui/tabs/TabNav";

/** What the "Waiting for me" tabs need from `useWaitingForMe`. */
interface WaitingState { on: boolean; count?: number; select: (value: boolean) => void; showCount: boolean }

/**
 * The card that holds a list under the two tabs "All <things>" and "Waiting for me (n)". The count is the person's own: the server counts
 * what waits for the signed-in user, the same number as the menu entry. Put the list toolbar inside with `framed={false}`.
 */
export function WaitingTabsFrame({ waiting, allLabel, ariaLabel, idPrefix, children }: {
  waiting: WaitingState; allLabel: string; ariaLabel: string; idPrefix: string; children: ReactNode;
}) {
  const tab = waiting.on ? "mine" : "all";
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <TabNav
        tabs={[{ id: "all", label: allLabel }, { id: "mine", label: tr("Waiting for me"), count: waiting.showCount ? waiting.count : undefined }]}
        activeTab={tab}
        onChange={(id) => waiting.select(id === "mine")}
        variant="underline"
        ariaLabel={ariaLabel}
        tabIdPrefix={`${idPrefix}-tab`}
        panelIdPrefix={`${idPrefix}-panel`}
      />
      <div id={`${idPrefix}-panel-${tab}`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${tab}`} className="min-w-0">{children}</div>
    </div>
  );
}
