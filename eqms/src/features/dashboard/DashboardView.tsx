import { tr } from "@/i18n";
import { useAuth } from '@/contexts/AuthContext';
import { dashboardApi } from '@/features/dashboard/api/dashboard';
import { EffectiveByTypePanel } from '@/features/dashboard/shared/EffectiveByTypePanel';
import { useDashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import { useOverviewWidgets } from '@/features/dashboard/shared/useOverviewWidgets';
import { DashboardWidgets } from '@/features/dashboard/shared/DashboardWidgets';
import { useAdminDashboardWidgets } from '@/features/dashboard/shared/useAdminDashboardWidgets';
import { useModuleDashboardWidgets } from '@/features/dashboard/shared/useModuleDashboardWidgets';
import { useInsightDashboardWidgets } from '@/features/dashboard/shared/useInsightDashboardWidgets';
import { userDashboardWidgets } from '@/features/dashboard/shared/userDashboardWidgets';
import { timeDashboardWidgets } from '@/features/dashboard/shared/timeDashboardWidgets';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** One dashboard for everybody. What a person may add to it follows their permissions; the system-wide cards are marked "Admin Only" in the widget library. */
export function DashboardView() {
  const { user } = useAuth();
  const adminWidgets = useAdminDashboardWidgets();
  const moduleWidgets = useModuleDashboardWidgets();
  const insightWidgets = useInsightDashboardWidgets();
  const summary = useDashboardResource(() => dashboardApi.getSummary(), []);
  const overviewWidgets = useOverviewWidgets(summary);
  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.username || 'User';

  return (
    <div className="w-full space-y-4">
      <DashboardWidgets title={`${greeting()}, ${fullName}`} widgets={[
      ...overviewWidgets,
      ...timeDashboardWidgets(),
      ...userDashboardWidgets(summary),
      { id: 'effective-by-type', label: tr('Effective documents by type'), width: 'half', content: <EffectiveByTypePanel /> },
      ...adminWidgets,
      ...moduleWidgets,
      ...insightWidgets,
      ]} />
    </div>
  );
}
