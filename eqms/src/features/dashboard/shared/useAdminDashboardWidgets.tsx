import { useMemo } from 'react';
import { History } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import { dashboardApi } from '@/features/dashboard/api/dashboard';
import { ActivityBarChart } from '@/features/dashboard/shared/ActivityBarChart';
import { fillAuditDays } from '@/features/dashboard/shared/dashboardMetrics';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop } from '@/components/dashboard/dashboardCards';
import { DocumentsByStatusPanel } from '@/features/dashboard/shared/DocumentsByStatusPanel';
import { useSystemMonitoringWidgets } from '@/features/dashboard/shared/useSystemMonitoringWidgets';
import { useDashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';
import { tr, trFormat } from "@/i18n";

/**
 * The cards of the whole system, for a holder of `dashboard.admin.view` only (the server checks again on every read).
 * Like every "Admin Only" card they wait in the widget library until the person adds them.
 */
export function useAdminDashboardWidgets(): DashboardWidget[] {
  const { hasPermission } = usePermissions();
  const allowed = hasPermission('dashboard.admin.view');
  const monitoringWidgets = useSystemMonitoringWidgets(allowed);
  const stats = useDashboardResource(async () => (allowed ? dashboardApi.getAdminStats() : null), [allowed]);
  const st = stats.data;
  // Computed once per response: a new array on every render would make the chart play its entrance again each time another request lands.
  const auditSeries = useMemo(() => (st ? fillAuditDays(st.auditActivityByDay) : []), [st]);

  if (!allowed) return [];
  return [
    { id: 'audit-activity', label: tr('Audit activity'), width: 'half', defaultVisible: false, content: <Card aria-label={tr("Audit activity")} className="flex flex-col justify-between">
        <CardTop icon={History} title={tr("Audit activity")} sub={st ? trFormat("{count} events in the last 30 days, per UTC day", { count: st.auditEventsLast30Days.toLocaleString() }) : tr('Audit events per day')} />
        {st ? (
          auditSeries.some((point) => point.value > 0)
            ? <ActivityBarChart data={auditSeries} color="#10b981" valueLabel={tr("Audit events")} tickEvery={5} />
            : <p className="flex h-[232px] items-center justify-center text-sm text-slate-400">{tr("No audit events")}</p>
        ) : (
          <p className="flex h-[232px] items-center justify-center text-sm text-slate-400">{stats.loading ? tr("Loading…") : tr("Unavailable")}</p>
        )}
      </Card> },
    { id: 'documents-by-status', label: tr('Documents by status'), width: 'half', defaultVisible: false, content: <DocumentsByStatusPanel stats={stats} /> },
    ...monitoringWidgets,
  ];
}
