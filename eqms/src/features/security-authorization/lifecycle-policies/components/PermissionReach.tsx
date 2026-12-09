import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { settingsApi } from "@/api/settings";
import { ROUTES } from "@/config/routes";
import { usePermissions } from "@/hooks/usePermissions";
import { tr, trFormat } from "@/i18n";

/** How many active people hold a permission. Read only, from Access Explorer; asked once per code while the screen is open. */
const counts = new Map<string, Promise<number>>();
const activeHolders = (code: string) => {
  let known = counts.get(code);
  if (!known) {
    known = settingsApi.getAccessExplorerHolders(code, { activeOnly: true, page: 0, size: 1 }).then((r) => r.activeHolderCount);
    known.catch(() => counts.delete(code));
    counts.set(code, known);
  }
  return known;
};

function useReach(code: string | undefined, enabled: boolean) {
  const [count, setCount] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!enabled || !code) { setCount(undefined); return; }
    let live = true;
    setCount(undefined);
    activeHolders(code).then((n) => live && setCount(n)).catch(() => live && setCount(null));
    return () => { live = false; };
  }, [code, enabled]);
  return count;
}

function useCanSeeReach() {
  const { hasPermission } = usePermissions();
  return hasPermission("settings.user.view");
}

/** One line for the matrix drawer: "N people hold this permission", with a link to the list of who they are. */
export const PermissionReach: React.FC<{ code: string }> = ({ code }) => {
  const enabled = useCanSeeReach();
  const count = useReach(code, enabled);
  if (!enabled || count === undefined || count === null) return null;
  return (
    <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
      <span>{tr("People who hold it")}</span>
      <Link className="font-medium text-emerald-700 hover:underline" to={ROUTES.SECURITY.ACCESS_EXPLORER_DETAIL(code)}>
        {trFormat("{count} active", { count })}
      </Link>
    </div>
  );
};

/** For the rule form: how many active people hold the permission the rule has today (before) and the one chosen now (after). */
export const PermissionReachChange: React.FC<{ before?: string; after?: string }> = ({ before, after }) => {
  const enabled = useCanSeeReach();
  const was = useReach(before, enabled);
  const now = useReach(after, enabled);
  if (!enabled || !after || now === undefined || now === null) return null;
  const changed = !!before && before !== after && was !== undefined && was !== null;
  return (
    <p className="mt-1.5 text-xs text-slate-500">
      {changed
        ? trFormat("Before: {before} active people hold the old permission. After this change: {after}.", { before: was as number, after: now })
        : trFormat("{count} active people hold this permission.", { count: now })}
    </p>
  );
};
