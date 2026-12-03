import { tr } from "@/i18n";
import { useAuth } from '@/contexts/AuthContext';
import { dashboardApi } from '@/services/api/dashboard';
import { useBackupDashboardWidgets } from '@/features/backup-restore/dashboard/BackupDashboardWidgets';
import { EffectiveByTypePanel } from '../shared/EffectiveByTypePanel';
import { useDashboardResource } from '../shared/useDashboardResource';
import { useOverviewWidgets } from '../shared/DashboardOverview';
import { DashboardWidgets } from '../shared/DashboardWidgets';
import { useModuleDashboardWidgets } from '../shared/moduleDashboardWidgets';
import { useInsightDashboardWidgets } from '../shared/insightDashboardWidgets';
import { userDashboardWidgets } from '../shared/userDashboardWidgets';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function UserDashboard() {
  const { user } = useAuth();
  const backupWidgets = useBackupDashboardWidgets();
  const moduleWidgets = useModuleDashboardWidgets();
  const insightWidgets = useInsightDashboardWidgets();
  const summary = useDashboardResource(() => dashboardApi.getSummary(), []);
  const overviewWidgets = useOverviewWidgets(summary);
  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.username || 'User';

  return (
    <div className="w-full space-y-4">
      <DashboardWidgets title={`${greeting()}, ${fullName}`} widgets={[
      ...overviewWidgets,
      ...userDashboardWidgets(summary),
      { id: 'effective-by-type', label: tr('Effective documents by type'), width: 'half', content: <EffectiveByTypePanel /> },
      ...backupWidgets,
      ...moduleWidgets,
      ...insightWidgets,
      ]} />
    </div>
  );
}
