import { MyDocumentsPanel } from '@/features/dashboard/user/MyDocumentsPanel';
import { share } from '@/features/dashboard/shared/dashboardMetrics';
import { Card, CardHeader, GrowthColumns } from '@/components/dashboard/dashboardUi';
import type { DashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';
import type { DashboardSummary } from '@/features/dashboard/api/dashboard';
import { tr } from "@/i18n";

/**
 * The Document Control cards about the signed-in person's work. The figures are counted on the server for that person, through the row
 * filters of the Document and Revision lists, so every one belongs in every dashboard's library; `inLibraryOnly` keeps them off a
 * dashboard (an administrator's) until the person adds them.
 */
export function userDashboardWidgets(summary: DashboardResource<DashboardSummary>, inLibraryOnly = false): DashboardWidget[] {
  const s = summary.data;
  const openItems = s ? s.pendingReview + s.pendingApproval + s.pendingTraining : 0;
  const defaultVisible = inLibraryOnly ? false : undefined;

  return [
    { id: 'workflow-pipeline', label: tr('Workflow pipeline'), width: 'half', defaultVisible, content: <Card aria-label={tr("Workflow pipeline")}>
        <CardHeader title={tr("Workflow pipeline")} subtitle={s ? `${openItems.toLocaleString()} revisions in review, approval or training` : tr('Revisions waiting in each stage')} />
        {s ? (
          <GrowthColumns
            columns={[
              { title: 'Review', value: s.pendingReview, chip: `${share(s.pendingReview, openItems)}%`, caption: 'Share of open items', pattern: 'hatch', tint: '#d1fae5' },
              { title: 'Approval', value: s.pendingApproval, chip: `${share(s.pendingApproval, openItems)}%`, caption: 'Share of open items', pattern: 'solid', tint: '#ccfbf1' },
              { title: 'Training', value: s.pendingTraining, chip: `${share(s.pendingTraining, openItems)}%`, caption: 'Share of open items', pattern: 'lines', tint: '#ecf3f0' },
            ]}
          />
        ) : (
          <p className="flex h-[250px] items-center justify-center text-sm text-slate-400">{summary.loading ? 'Loading…' : 'Unavailable'}</p>
        )}
      </Card> },

    { id: 'my-documents', label: tr('My documents'), width: 'half', defaultVisible, content: <MyDocumentsPanel /> },
  ];
}
