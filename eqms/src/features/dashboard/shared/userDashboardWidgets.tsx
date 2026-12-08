import { GitBranch } from 'lucide-react';
import { MyDocumentsPanel } from '@/features/dashboard/user/MyDocumentsPanel';
import { share } from '@/features/dashboard/shared/dashboardMetrics';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop } from '@/components/dashboard/dashboardCards';
import type { DashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';
import type { DashboardSummary } from '@/features/dashboard/api/dashboard';
import { tr, trFormat } from "@/i18n";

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
        <CardTop icon={GitBranch} title={tr("Workflow pipeline")} sub={s ? trFormat('{count} revisions in review, approval or training', { count: openItems.toLocaleString() }) : tr('Revisions waiting in each stage')} />
        {s ? (
          // the stages in the order a revision passes them, each with its share of the open ones
          <ul className="border-t border-slate-100">
            {[{ stage: 'Review', value: s.pendingReview }, { stage: 'Approval', value: s.pendingApproval }, { stage: 'Training', value: s.pendingTraining }].map(({ stage, value }) => (
              <li key={stage} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm text-slate-700">{tr(stage)}</span>
                  <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                    <span className="text-lg font-medium text-slate-900">{value.toLocaleString()}</span>
                    <span className="w-9 text-right text-xs text-slate-400">{share(value, openItems)}%</span>
                  </span>
                </div>
                <div aria-hidden className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-emerald-500/75 transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${share(value, openItems)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex h-[200px] items-center justify-center text-sm text-slate-400">{summary.loading ? 'Loading…' : 'Unavailable'}</p>
        )}
      </Card> },

    { id: 'my-documents', label: tr('My documents'), width: 'half', defaultVisible, content: <MyDocumentsPanel /> },
  ];
}
