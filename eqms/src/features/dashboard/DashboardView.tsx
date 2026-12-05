import { usePermissions } from '@/hooks/usePermissions';
import { AdminDashboardView } from '@/features/dashboard/admin/AdminDashboardView';
import { UserDashboard } from '@/features/dashboard/user/UserDashboard';

export function DashboardView() {
  const { hasPermission } = usePermissions();
  return hasPermission('dashboard.admin.view') ? <AdminDashboardView /> : <UserDashboard />;
}
