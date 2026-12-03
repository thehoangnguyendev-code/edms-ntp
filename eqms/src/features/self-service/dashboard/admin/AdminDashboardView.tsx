import { useMemo } from 'react';
import { Workflow } from 'lucide-react';
import { dashboardApi } from '@/services/api/dashboard';
import { ActivityBarChart } from '../shared/ActivityBarChart';
import { fillAuditDays } from '../shared/dashboardMetrics';
import { Card, CardHeader, PrimaryButton } from '../shared/dashboardUi';
import { DocumentsByStatusPanel } from './DocumentsByStatusPanel';
import { useSystemMonitoringWidgets } from './SystemMonitoringSection';
import { EffectiveByTypePanel } from '../shared/EffectiveByTypePanel';
import { useDashboardResource } from '../shared/useDashboardResource';
import { useOverviewWidgets } from '../shared/DashboardOverview';
import { DashboardWidgets } from '../shared/DashboardWidgets';
import { useModuleDashboardWidgets } from '../shared/moduleDashboardWidgets';
import { useInsightDashboardWidgets } from '../shared/insightDashboardWidgets';
import { userDashboardWidgets } from '../shared/userDashboardWidgets';
import { useBackupDashboardWidgets } from '@/features/backup-restore/dashboard/BackupDashboardWidgets';
import { tr, trFormat } from "@/i18n";

export function AdminDashboardView() {
  const monitoringWidgets = useSystemMonitoringWidgets();
  const backupWidgets = useBackupDashboardWidgets();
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
      { id: 'audit-activity', label: tr('Audit activity'), width: 'half', content: <Card aria-label={tr("Audit activity")} className="flex flex-col justify-between">
          <CardHeader title={tr("Audit activity")} subtitle={st ? trFormat("{count} events in the last 30 days, per UTC day", { count: st.auditEventsLast30Days.toLocaleString() }) : tr('Audit events per day')} />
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

      // Library only: the cards about the administrator's own work, and the backup cards (which show for those who may view Backup & Restore).
      ...userDashboardWidgets(summary, true),
      ...backupWidgets,
      ...moduleWidgets,
      ...insightWidgets,
      ]} />
    </div>
  );
}
