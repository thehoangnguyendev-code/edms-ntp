import { useMemo } from 'react';
import { History } from 'lucide-react';
import { dashboardApi } from '@/features/dashboard/api/dashboard';
import { ActivityBarChart } from '@/features/dashboard/shared/ActivityBarChart';
import { fillAuditDays } from '@/features/dashboard/shared/dashboardMetrics';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop } from '@/components/dashboard/dashboardCards';
import { DocumentsByStatusPanel } from '@/features/dashboard/admin/DocumentsByStatusPanel';
import { useSystemMonitoringWidgets } from '@/features/dashboard/admin/SystemMonitoringSection';
import { EffectiveByTypePanel } from '@/features/dashboard/shared/EffectiveByTypePanel';
import { useDashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import { useOverviewWidgets } from '@/features/dashboard/shared/useOverviewWidgets';
import { DashboardWidgets } from '@/features/dashboard/shared/DashboardWidgets';
import { useModuleDashboardWidgets } from '@/features/dashboard/shared/useModuleDashboardWidgets';
import { useInsightDashboardWidgets } from '@/features/dashboard/shared/useInsightDashboardWidgets';
import { userDashboardWidgets } from '@/features/dashboard/shared/userDashboardWidgets';
import { timeDashboardWidgets } from '@/features/dashboard/shared/timeDashboardWidgets';
import { tr, trFormat } from "@/i18n";

export function AdminDashboardView() {
  const monitoringWidgets = useSystemMonitoringWidgets();
  const moduleWidgets = useModuleDashboardWidgets();
  const insightWidgets = useInsightDashboardWidgets();
  const summary = useDashboardResource(() => dashboardApi.getSummary(), []);
  const overviewWidgets = useOverviewWidgets(summary);
  const stats = useDashboardResource(() => dashboardApi.getAdminStats(), []);

  const st = stats.data;
  // Computed once per response: a new array on every render would make the chart play its entrance again each time another request lands.
  const auditSeries = useMemo(() => (st ? fillAuditDays(st.auditActivityByDay) : []), [st]);

  return (
    <div className="w-full space-y-4">
      <DashboardWidgets title={tr('Dashboard')} widgets={[
      ...overviewWidgets,
      ...timeDashboardWidgets(),
      { id: 'audit-activity', label: tr('Audit activity'), width: 'half', content: <Card aria-label={tr("Audit activity")} className="flex flex-col justify-between">
          <CardTop icon={History} title={tr("Audit activity")} sub={st ? trFormat("{count} events in the last 30 days, per UTC day", { count: st.auditEventsLast30Days.toLocaleString() }) : tr('Audit events per day')} />
          {st ? (
            auditSeries.some((point) => point.value > 0)
              ? <ActivityBarChart data={auditSeries} color="#10b981" valueLabel={tr("Audit events")} tickEvery={5} />
              : <p className="flex h-[232px] items-center justify-center text-sm text-slate-400">{tr("No audit events")}</p>
          ) : (
            <p className="flex h-[232px] items-center justify-center text-sm text-slate-400">{stats.loading ? tr("Loading…") : tr("Unavailable")}</p>
          )}
        </Card> },

      { id: 'effective-by-type', label: tr('Effective documents by type'), width: 'half', content: <EffectiveByTypePanel /> },
      { id: 'documents-by-status', label: tr('Documents by status'), width: 'half', content: <DocumentsByStatusPanel stats={stats} /> },

      ...monitoringWidgets,

      // Library only: the cards about the administrator's own work.
      ...userDashboardWidgets(summary, true),
      ...moduleWidgets,
      ...insightWidgets,
      ]} />
    </div>
  );
}
