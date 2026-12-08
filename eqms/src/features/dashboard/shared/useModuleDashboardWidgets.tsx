import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, ClipboardCheck, FileBarChart, GraduationCap, History, MailWarning, PenLine, TimerOff, type LucideIcon } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { Badge } from '@/components/ui/badge/Badge';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import { usePermissions } from '@/hooks/usePermissions';
import { dashboardApi } from '@/features/dashboard/api/dashboard';
import { notificationApi } from '@/api/notifications';
import { myTrainingApi } from '@/api/myTraining';
import { trainingActivitiesApi, trainingRecordsApi } from '@/api/trainingActivities';
import { reportsApi } from '@/api/reports';
import { humanize, runStatusColor, runStatusLabel } from '@/utils/labels/reportLabels';
import { formatDate, formatDateTime } from '@/utils/format';
import { formatAuditActionLabel } from '@/components/audit-trail/utils/actionBadge';
import { formatWorkflowStatusLabel } from '@/components/audit-trail/utils/statusLabel';
import { PanelError, RowsSkeleton } from '@/components/dashboard/dashboardParts';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop, StatTile, type StatTileData } from '@/components/dashboard/dashboardCards';
import { useDashboardResource, type DashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';
import { tr, getCatalogLanguage } from "@/i18n";

const dash = '—';
const LIST_ROWS = 5;

/** One figure from one read. Until it is read it shows a dash, and a failed read says so with a retry, never a zero. */
function KpiCard<T>({ label, icon, resource, cell }: { label: string; icon: LucideIcon; resource: DashboardResource<T>; cell: (data: T) => Omit<StatTileData, 'title' | 'icon'> & { title?: string } }) {
  const shown = resource.data ? cell(resource.data) : { value: dash, footLabel: resource.loading ? 'Loading…' : 'Unavailable' };
  return (
    <>
      <StatTile standalone icon={icon} {...shown} title={label} />
      {resource.error && <PanelError message={`${label} could not be loaded.`} onRetry={resource.reload} />}
    </>
  );
}

type Row = { id: string; title: string; detail?: string; at?: string; badge?: ReactNode; unread?: boolean; onOpen?: () => void };

/** The newest few of something, one line each. Empty says so; a failed read says so with a retry. */
function RecentCard({ title, icon, subtitle, rows, loading, error, onRetry, empty, openAll }: {
  title: string; icon: LucideIcon; subtitle: string; rows: Row[] | null; loading: boolean; error: boolean; onRetry: () => void; empty: string; openAll?: { label: string; onClick: () => void };
}) {
  return (
    <Card aria-label={title}>
      <CardTop title={title} icon={icon} hint={subtitle} right={openAll && <Button size="sm" variant="ghost" onClick={openAll.onClick}>{openAll.label}</Button>} />
      {error ? (
        <PanelError message={`${title} could not be loaded.`} onRetry={onRetry} />
      ) : !rows ? (
        loading ? <RowsSkeleton rows={LIST_ROWS} /> : null
      ) : rows.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {rows.map((row) => {
            const body = (
              <>
                {rows.some((item) => item.unread) && <span aria-hidden className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', row.unread ? 'bg-emerald-500' : 'bg-transparent')} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{row.title}</span>
                  {row.detail && <span className="mt-0.5 block truncate text-xs text-slate-500">{row.detail}</span>}
                </span>
                {row.badge}
                {row.at && <span className="hidden shrink-0 text-xs tabular-nums text-slate-500 sm:block">{formatDateTime(row.at)}</span>}
              </>
            );
            return (
              <li key={row.id}>
                {row.onOpen ? (
                  <Button variant="ghost" fullWidth onClick={row.onOpen} className="!h-auto items-start justify-start gap-3 rounded-none px-4 py-2.5 text-left font-normal">{body}</Button>
                ) : (
                  <div className="flex items-start gap-3 px-4 py-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const NotificationsRecent = () => {
  const navigate = useNavigate();
  const list = useDashboardResource(() => notificationApi.getNotifications({ page: 1, limit: LIST_ROWS }), []);
  const rows = list.data?.data.slice(0, LIST_ROWS).map<Row>((n) => ({
    id: n.id, title: n.title, detail: n.description, at: n.createdAt, unread: !n.readAt,
    onOpen: () => navigate(n.actionUrl || ROUTES.NOTIFICATIONS),
  })) ?? null;
  return <RecentCard icon={Bell} title={tr("Recent notifications")} subtitle={tr("Your newest notifications")} rows={rows} loading={list.loading} error={list.error} onRetry={list.reload} empty={tr("You have no notifications.")} openAll={{ label: tr("Open all"), onClick: () => navigate(ROUTES.NOTIFICATIONS) }} />;
};

const NotificationsDeliveryFailures = () => {
  const failures = useDashboardResource(() => notificationApi.getDeliveryFailures({ page: 1, limit: 1 }), []);
  return <KpiCard icon={MailWarning} label={tr("Failed notification deliveries")} resource={failures} cell={(f) => ({ tone: f.pagination.total > 0 ? 'bad' : undefined, value: f.pagination.total, footLabel: 'Listed on the notification policy screen' })} />;
};

const TrainingTaskList = () => {
  const navigate = useNavigate();
  const tasks = useDashboardResource(() => myTrainingApi.tasks({ page: 1, limit: LIST_ROWS }), []);
  const rows = tasks.data?.data.slice(0, LIST_ROWS).map<Row>((task) => ({
    id: task.participantId, title: task.trainingNumber,
    detail: [task.topics, task.dueDate ? `Due ${formatDate(task.dueDate)}` : null].filter(Boolean).join(' · ') || undefined,
    badge: <Badge color="slate" size="sm">{humanize(task.state)}</Badge>,
    onOpen: () => navigate(ROUTES.TRAINING.MY_TASKS),
  })) ?? null;
  return <RecentCard icon={GraduationCap} title={tr("My trainings to do")} subtitle={tr("Your waiting trainings and their due days")} rows={rows} loading={tasks.loading} error={tasks.error} onRetry={tasks.reload} empty={tr("No training is waiting for you.")} openAll={{ label: tr("Open all"), onClick: () => navigate(ROUTES.TRAINING.MY_TASKS) }} />;
};

const TrainingApprovalList = () => {
  const navigate = useNavigate();
  const approvals = useDashboardResource(() => myTrainingApi.approvals({ page: 1, limit: LIST_ROWS }), []);
  const rows = approvals.data?.data.slice(0, LIST_ROWS).map<Row>((item) => ({
    id: item.id, title: item.trainingNumber || item.subject, detail: item.subject, at: item.assignedAt,
    onOpen: () => navigate(ROUTES.TRAINING.MY_TASKS),
  })) ?? null;
  return <RecentCard icon={PenLine} title={tr("Training signatures asked of me")} subtitle={tr("What you are asked to sign, newest first")} rows={rows} loading={approvals.loading} error={approvals.error} onRetry={approvals.reload} empty={tr("Nothing is waiting for your signature.")} openAll={{ label: tr("Open all"), onClick: () => navigate(ROUTES.TRAINING.MY_TASKS) }} />;
};

const TrainingMyRecords = () => {
  const navigate = useNavigate();
  const records = useDashboardResource(() => trainingRecordsApi.mine({ page: 1, limit: LIST_ROWS }), []);
  const rows = records.data?.data.slice(0, LIST_ROWS).map<Row>((record) => ({
    id: record.id, title: record.trainingNumber, detail: record.topicText, at: record.completedOn,
    badge: <Badge color={record.voidedAt ? 'red' : 'emerald'} size="sm">{record.voidedAt ? 'Voided' : humanize(record.result)}</Badge>,
    onOpen: () => navigate(ROUTES.TRAINING.MY_RECORDS),
  })) ?? null;
  return <RecentCard icon={ClipboardCheck} title={tr("My recent training records")} subtitle={tr("The trainings you completed most recently")} rows={rows} loading={records.loading} error={records.error} onRetry={records.reload} empty={tr("You have no training record yet.")} openAll={{ label: tr("Open all"), onClick: () => navigate(ROUTES.TRAINING.MY_RECORDS) }} />;
};

/** How many training activities the server finds for a filter; the figure is the server's own total, not a count of rows loaded. */
const ActivityCount = ({ label, icon, tone, filter, foot }: { label: string; icon: LucideIcon; tone?: 'warn' | 'bad'; filter: Record<string, string | boolean>; foot: string }) => {
  const total = useDashboardResource(() => trainingActivitiesApi.list({ ...filter, page: 1, limit: 1 }).then((page) => page.pagination.total), []);
  return <KpiCard icon={icon} label={label} resource={total} cell={(value) => ({ tone: value > 0 ? tone : undefined, value, footLabel: foot })} />;
};

const ReportsRecentRuns = () => {
  const navigate = useNavigate();
  const runs = useDashboardResource(() => reportsApi.listRuns({ page: 1, limit: LIST_ROWS, sortBy: 'queuedAt', sortDirection: 'desc' }), []);
  const rows = runs.data?.data.slice(0, LIST_ROWS).map<Row>((run) => ({
    id: run.id, title: run.reportTitle || run.definitionCode, detail: run.artifactFilename, at: run.completedAt ?? run.queuedAt,
    badge: <Badge color={runStatusColor(run.status)} size="sm">{runStatusLabel(run.status)}</Badge>,
    onOpen: () => navigate(`/report/runs/${run.id}`),
  })) ?? null;
  return <RecentCard icon={FileBarChart} title={tr("Recent report runs")} subtitle={tr("The newest runs and how each ended")} rows={rows} loading={runs.loading} error={runs.error} onRetry={runs.reload} empty={tr("No report has been run.")} openAll={{ label: tr("Open all"), onClick: () => navigate(ROUTES.REPORT.HISTORY) }} />;
};

/** A run that ended badly is Failed, or Dead-lettered once its retries are used up; both count. */
const ReportsFailedRuns = () => {
  const failed = useDashboardResource(async () => {
    const [failedRuns, deadLettered] = await Promise.all(['FAILED', 'DEAD_LETTERED'].map((status) => reportsApi.listRuns({ status, page: 1, limit: 1 })));
    return { failed: failedRuns.pagination.total, deadLettered: deadLettered.pagination.total };
  }, []);
  return <KpiCard icon={FileBarChart} label={tr("Failed report runs")} resource={failed} cell={(f) => ({ tone: f.failed + f.deadLettered > 0 ? 'bad' : undefined, value: f.failed + f.deadLettered, footValue: f.deadLettered, footLabel: 'Dead-lettered' })} />;
};

const statusWord = (status: string | null) => (status ? tr(formatWorkflowStatusLabel(status)) : dash);
const AuditRecentEvents = () => {
  const recent = useDashboardResource(() => dashboardApi.getRecentActivity(), []);
  const rows = recent.data?.slice(0, LIST_ROWS).map<Row>((event) => ({
    id: event.id,
    // the record type and the action in words, as the Audit Trail screen shows them, never the raw codes
    title: [event.entityType ? formatAuditActionLabel(event.entityType) : null, event.entityCode || event.entityName].filter(Boolean).join(' · '),
    detail: [
      // the status change only when there was one (a view keeps the status), in words
      `${formatAuditActionLabel(event.action || event.actionType || '')}${(event.fromStatus || event.toStatus) && event.fromStatus !== event.toStatus ? ` (${statusWord(event.fromStatus)} → ${statusWord(event.toStatus)})` : ''}`,
      event.userFullName || tr('System'),
    ].filter(Boolean).join(' · '),
    at: event.eventTime,
  })) ?? null;
  return <RecentCard icon={History} title={tr("Recent audit events")} subtitle={tr("The newest events written to the audit trail")} rows={rows} loading={recent.loading} error={recent.error} onRetry={recent.reload} empty={tr("No audit events.")} />;
};

/**
 * Cards of the other modules. A card is listed only for a person who may use its module, by the permission of that module's own menu
 * (the server checks again on every read); all of them are in the widget library and none is on a dashboard until it is added.
 */
export function useModuleDashboardWidgets(): DashboardWidget[] {
  const { hasPermission } = usePermissions();
  const training = hasPermission('training.self.view');
  const reports = hasPermission('report.module.view');
  const admin = hasPermission('dashboard.admin.view');
  const activities = hasPermission('training.activity.view');
  const notificationPolicy = hasPermission('settings.notification_policy.manage');
  return useMemo<DashboardWidget[]>(() => {
    const off = { defaultVisible: false } as const;
    return [
      { id: 'notifications-recent', label: tr('Recent notifications'), width: 'full', ...off, content: <NotificationsRecent /> },
      ...(notificationPolicy ? [{ id: 'notifications-delivery-failures', label: tr('Failed notification deliveries'), width: 'half' as const, ...off, content: <NotificationsDeliveryFailures /> }] : []),
      ...(training ? [
        { id: 'training-my-task-list', label: tr('My trainings to do'), width: 'full' as const, ...off, content: <TrainingTaskList /> },
        { id: 'training-my-approval-list', label: tr('Training signatures asked of me (list)'), width: 'full' as const, ...off, content: <TrainingApprovalList /> },
        { id: 'training-my-records', label: tr('My recent training records'), width: 'full' as const, ...off, content: <TrainingMyRecords /> },
      ] : []),
      ...(activities ? [
        { id: 'training-activities-in-progress', label: tr('Training activities in progress'), width: 'half' as const, ...off, content: <ActivityCount label={tr("Training activities in progress")} icon={GraduationCap} filter={{ status: 'IN_PROGRESS' }} foot="Started, not finished" /> },
        { id: 'training-activities-overdue', label: tr('Overdue training activities'), width: 'half' as const, ...off, content: <ActivityCount label={tr("Overdue training activities")} icon={TimerOff} tone="bad" filter={{ overdue: true }} foot="Past their due date" /> },
        { id: 'training-activities-awaiting-qa', label: tr('Trainings awaiting QA confirmation'), width: 'half' as const, ...off, content: <ActivityCount label={tr("Awaiting QA confirmation")} icon={CalendarClock} tone="warn" filter={{ status: 'PENDING_QA_CONFIRMATION' }} foot="Waiting for QA" /> },
      ] : []),
      ...(reports ? [
        { id: 'reports-recent-runs', label: tr('Recent report runs'), width: 'full' as const, ...off, content: <ReportsRecentRuns /> },
        { id: 'reports-failed-runs', label: tr('Failed report runs'), width: 'half' as const, ...off, content: <ReportsFailedRuns /> },
      ] : []),
      ...(admin ? [{ id: 'audit-recent-events', label: tr('Recent audit events'), width: 'full' as const, ...off, content: <AuditRecentEvents /> }] : []),
    ];
  }, [training, reports, admin, activities, notificationPolicy, getCatalogLanguage()]);
}
