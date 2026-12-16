import { useMemo, useState } from "react";
import { tr } from "@/i18n";
import { useNavTaskCounts } from "@/lib/navTaskCounts";
import { useAuth } from "@/contexts/AuthContext";
import type { ReportSelectFilter } from "@/components/table/ReportListToolbar";

/**
 * The "Waiting for me" switch of a list whose menu entry carries a count: with it on, the server returns exactly what the count counts.
 * `params` goes into the query of the list; `WaitingTabsFrame` draws the two tabs and `assignedFilter` is the locked person filter.
 * `showCount` is off where one menu number covers two lists, so that neither list claims the total.
 */
export function useWaitingForMe(menuId: string, onChange: () => void, showCount = true) {
  const { counts, shared } = useNavTaskCounts();
  const { user } = useAuth();
  /** Undefined while the server has not said (not read yet, or the read failed): an unknown number is never shown as 0. */
  const count: number | undefined = counts[menuId] ?? shared[menuId];
  const [on, setOn] = useState(false);
  const params = useMemo(() => ({ waitingForMe: on || undefined }), [on]);
  /** For a list that shows it as a filter option and tabs instead of the switch: `select(true)` turns it on. */
  const select = (value: boolean) => { if (value !== on) { setOn(value); onChange(); } };
  /**
   * The "Assigned to" filter that goes with the tabs: All by default; on the Waiting-for-me tab it shows the signed-in person and is locked.
   * Choosing the person's own name on the All tab opens the Waiting-for-me tab.
   */
  const assignedFilter: ReportSelectFilter = {
    id: "assigned", label: tr("Assigned to"), value: on ? "mine" : "", disabled: on,
    options: [{ label: "All", value: "" }, { label: user?.fullName || tr("Me"), value: "mine" }],
    onChange: (v: string) => select(v === "mine"),
  };
  return { on, params, count, select, assignedFilter, showCount };
}
