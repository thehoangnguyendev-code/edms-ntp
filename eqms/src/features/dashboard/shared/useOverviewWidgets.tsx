import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  BadgeAlert, BookOpenCheck, ChevronRight, CircleCheck, FileClock, FileWarning, GraduationCap, Hourglass, ListTodo, MailWarning, PenLine, PlugZap,
  RotateCcw, ShieldAlert, TimerOff, TriangleAlert, UserX, type LucideIcon,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { Badge } from '@/components/ui/badge/Badge';
import { statusColor } from '@/components/ui/badge/statusColors';
import { Button } from '@/components/ui/button/Button';
import { CardTop, StatTile, type StatTileData } from '@/components/dashboard/dashboardCards';
import { usePermissions } from '@/hooks/usePermissions';
import { tr, trFormat } from '@/i18n';
import { dashboardApi, type DashboardAttentionItem, type DashboardPendingWorkflowAction, type DashboardSummary } from '@/features/dashboard/api/dashboard';
import { myTrainingApi } from '@/api/myTraining';
import type { TrainingTask } from '@/api/trainingActivities';
import { cn } from '@/lib/utils';
import { PanelError, RowsSkeleton } from '@/components/dashboard/dashboardParts';
import { insightCardInfo } from '@/features/dashboard/shared/useInsightDashboardWidgets';
import { useDashboardResource, type DashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';

/**
 * Three cards of the dashboard (owner chose layout A + C, concise text, 2026-12-03): my own figures, the work waiting for me, and what needs attention in
 * the modules the person may open. They are ordinary widgets: they can be moved, resized and removed like any other card, and they come first by default.
 * Every figure is read from the server; a figure that cannot be read shows a dash and a retry, never a zero.
 */

const dash = '—';
const LIST_ROWS = 6;
const EASE = [0.22, 1, 0.36, 1] as const;

const DAY_MS = 86_400_000;
/** Whole days from today (site time of the browser) to a date; negative = in the past. */
const daysUntil = (iso: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / DAY_MS);
};

/* ------------------------------------------------------------------ motion */

function useMotion() {
  const reduce = useReducedMotion();
  return useMemo(() => {
    const list: Variants = { hidden: {}, shown: { transition: reduce ? {} : { staggerChildren: 0.04, delayChildren: 0.08 } } };
    const row: Variants = reduce
      ? { hidden: { opacity: 1 }, shown: { opacity: 1 } }
      : { hidden: { opacity: 0, x: -6 }, shown: { opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE } } };
    return { reduce, list, row };
  }, [reduce]);
}

/* ------------------------------------------------------------------ building blocks */

const Panel: React.FC<{ title: string; icon: LucideIcon; right?: ReactNode; children: ReactNode }> = ({ title, icon, right, children }) => (
  <section aria-label={title} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
    <CardTop title={title} icon={icon} right={right} />
    <div className="flex flex-1 flex-col pb-1">{children}</div>
  </section>
);

type Kpi = StatTileData & { id: string };

interface WorkRow { id: string; title: string; badge: ReactNode; rank: number; onOpen: () => void }

const RowLink: React.FC<{ onOpen: () => void; children: ReactNode; label: string; variants: Variants }> = ({ onOpen, children, label, variants }) => (
  <motion.li variants={variants} layout="position">
    <button type="button" onClick={onOpen} aria-label={label}
      className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
      {children}
    </button>
  </motion.li>
);

/* ------------------------------------------------------------------ my work */

function workRows(actions: DashboardPendingWorkflowAction[], trainings: TrainingTask[], navigate: (to: string) => void): WorkRow[] {
  const rows: WorkRow[] = [];
  for (const task of trainings) {
    const days = task.dueDate ? daysUntil(task.dueDate) : null;
    const badge = days == null ? null
      : days < 0 ? <Badge color={statusColor('OVERDUE')} size="sm">{trFormat('Overdue {count} days', { count: -days })}</Badge>
        : <Badge color={statusColor(days <= 7 ? 'DUE' : 'NOT_STARTED')} size="sm">{trFormat('{count} days left', { count: days })}</Badge>;
    rows.push({
      id: `training-${task.participantId}`,
      title: [task.trainingNumber, task.topics].filter(Boolean).join(' – '),
      badge,
      // overdue first, then by how close the due date is; no due date at the end
      rank: days == null ? 10_000 : days,
      onOpen: () => navigate(ROUTES.TRAINING.MY_TASKS),
    });
  }
  for (const action of actions) {
    const waited = -daysUntil(action.createdAt);
    rows.push({
      id: `revision-${action.revisionId}-${action.taskType}`,
      title: trFormat(action.taskType === 'APPROVAL' ? 'Approve {document}, revision {revision}' : 'Review {document}, revision {revision}',
        { document: `${action.documentNumber} – ${action.documentName}`, revision: action.revisionNumber }),
      badge: <Badge color={statusColor(waited >= 14 ? 'DUE' : 'NOT_STARTED')} size="sm">{trFormat('Waiting {count} days', { count: Math.max(0, waited) })}</Badge>,
      // a review or approval has no due date: it ranks by how long it has waited, after the overdue trainings
      rank: -waited / 1000,
      onOpen: () => navigate(`/documents/${action.documentId}/revisions/${action.revisionId}`),
    });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

const MyWorkPanel: React.FC<{
  actions: DashboardResource<DashboardPendingWorkflowAction[]>;
  trainings: DashboardResource<TrainingTask[]> | null;
}> = ({ actions, trainings }) => {
  const navigate = useNavigate();
  const { list, row } = useMotion();
  const loading = actions.loading || !!trainings?.loading;
  const failed = actions.error || !!trainings?.error;
  const rows = workRows(actions.data ?? [], trainings?.data ?? [], navigate);
  const shown = rows.slice(0, LIST_ROWS);
  const openAll = () => navigate((actions.data?.length ?? 0) > 0 || !trainings ? ROUTES.DOCUMENTS.REVISIONS.ALL : ROUTES.TRAINING.MY_TASKS);

  return (
    <Panel title={tr('Work waiting for me')} icon={ListTodo}
      right={<Button size="sm" variant="ghost" onClick={openAll}>{tr('Open')}</Button>}>
      {failed ? (
        <PanelError message={tr('Work waiting for me could not be loaded.')} onRetry={() => { actions.reload(); trainings?.reload(); }} />
      ) : loading ? (
        <RowsSkeleton rows={4} />
      ) : shown.length === 0 ? (
        <p className="flex min-h-[160px] flex-1 items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500"><CircleCheck className="h-4 w-4 text-emerald-600" aria-hidden />{tr('Nothing is waiting for you.')}</p>
      ) : (
        <motion.ul variants={list} initial="hidden" animate="shown" className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
          {shown.map((item) => (
            <RowLink key={item.id} onOpen={item.onOpen} label={item.title} variants={row}>
              <p className="min-w-0 flex-1 truncate text-sm text-slate-900">{item.title}</p>
              {item.badge}
              <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-slate-500" />
            </RowLink>
          ))}
        </motion.ul>
      )}
    </Panel>
  );
};

/* ------------------------------------------------------------------ needs attention */

const ATTENTION: Record<string, { text: string; icon: LucideIcon; open: string }> = {
  'doc-review-due': { text: '{count} documents overdue for periodic review', icon: FileClock, open: ROUTES.DOCUMENTS.ALL },
  'training-self-reading': { text: '{count} self-readings past the due date', icon: BookOpenCheck, open: ROUTES.TRAINING.ACTIVITIES },
  'doc-publishing-failures': { text: '{count} publishing jobs failed in 30 days', icon: FileWarning, open: ROUTES.DOCUMENTS.REVISIONS.ALL },
  'system-notification-queue': { text: '{count} e-mails failed in 30 days', icon: MailWarning, open: ROUTES.SETTINGS.NOTIFICATIONS },
  'system-integrations': { text: '{count} connected services not answering', icon: PlugZap, open: ROUTES.SETTINGS.SYSTEM_INFO },
  'training-certificates-expiring': { text: '{count} certificates expired', icon: BadgeAlert, open: ROUTES.TRAINING.COMPLIANCE },
  'security-sod-violations': { text: '{count} segregation of duties violations', icon: ShieldAlert, open: ROUTES.SECURITY.SOD_VIOLATION_REVIEW },
  'doc-stuck-revisions': { text: '{count} revisions waiting 14 days or more in one step', icon: Hourglass, open: ROUTES.DOCUMENTS.REVISIONS.ALL },
  'training-absent-makeup': { text: '{count} people absent, waiting for a make-up', icon: UserX, open: ROUTES.TRAINING.ACTIVITIES },
  'training-failed-retraining': { text: '{count} people failed, waiting for retraining', icon: RotateCcw, open: ROUTES.TRAINING.ACTIVITIES },
  'security-temporary-access-expiring': { text: '{count} time-limited accesses end within 7 days', icon: TimerOff, open: ROUTES.SECURITY.TIME_LIMITED_USERS },
};

const TILE = { CRITICAL: 'bg-red-50 text-red-700', WARNING: 'bg-amber-50 text-amber-700', FAILED: 'bg-slate-100 text-slate-500' } as const;

const AttentionRow: React.FC<{ item: DashboardAttentionItem; variants: Variants }> = ({ item, variants }) => {
  const navigate = useNavigate();
  const info = insightCardInfo(item.key);
  const meta = ATTENTION[item.key];
  const Icon = item.failed ? TriangleAlert : meta?.icon ?? TriangleAlert;
  const text = item.failed
    ? trFormat('{title} could not be loaded.', { title: tr(info?.title ?? item.key) })
    : trFormat(meta?.text ?? '{count}', { count: (item.count ?? 0).toLocaleString() });
  const target = meta?.open ?? info?.open;
  return (
    <motion.li variants={variants} layout="position" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 transition-colors duration-150 hover:bg-slate-50">
      <span aria-hidden className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', TILE[item.failed ? 'FAILED' : item.severity])}><Icon className="h-4 w-4" /></span>
      {/* on a narrow card the button moves under the text instead of squeezing it to one word a line */}
      <p className="min-w-[9rem] flex-1 text-sm text-slate-900">{text}</p>
      {target && (
        <Button size="sm" variant="outline" onClick={() => navigate(target)} className="group ml-auto shrink-0 gap-1">
          {tr('Handle')}<ChevronRight aria-hidden className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </Button>
      )}
    </motion.li>
  );
};

const AttentionPanel: React.FC<{ attention: DashboardResource<DashboardAttentionItem[]> }> = ({ attention }) => {
  const { list, row, reduce } = useMotion();
  const items = attention.data ?? [];
  const groups = [
    { id: 'CRITICAL', label: 'To act on', dot: 'bg-red-600', items: items.filter((item) => item.severity === 'CRITICAL') },
    { id: 'WARNING', label: 'To watch', dot: 'bg-amber-500', items: items.filter((item) => item.severity === 'WARNING') },
  ].filter((group) => group.items.length > 0);

  return (
    <Panel title={tr('Needs attention')} icon={TriangleAlert}>
      {attention.error ? (
        <PanelError message={tr('Needs attention could not be loaded.')} onRetry={attention.reload} />
      ) : attention.loading ? (
        <RowsSkeleton rows={4} />
      ) : groups.length === 0 ? (
        <p className="flex min-h-[160px] flex-1 items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500"><CircleCheck className="h-4 w-4 text-emerald-600" aria-hidden />{tr('Nothing needs attention.')}</p>
      ) : (
        // a fixed height: a long list scrolls inside the card, so the card beside it in the row is not stretched with it
        <div className="mt-2 max-h-[312px] overflow-y-auto border-t border-slate-100 [scrollbar-gutter:stable]">
          <AnimatePresence initial={false}>
            {groups.map((group) => (
              <motion.div key={group.id} layout={!reduce} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="sticky top-0 z-[1] flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600">
                  <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', group.dot)} />
                  {tr(group.label)} · {group.items.length}
                </div>
                <motion.ul variants={list} initial="hidden" animate="shown" className="divide-y divide-slate-100">
                  {group.items.map((item) => <AttentionRow key={item.key} item={item} variants={row} />)}
                </motion.ul>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </Panel>
  );
};

/* ------------------------------------------------------------------ the three cards */

/** Ids of the three cards; they lead the dashboard by default, also for a person whose saved layout predates them. */
export const OVERVIEW_WIDGET_IDS = ['overview-my-figures', 'overview-my-work', 'overview-attention'] as const;

const MyFigures: React.FC<{ kpis: Kpi[]; failed: boolean; onRetry: () => void }> = ({ kpis, failed, onRetry }) => (
  <div className="min-w-0">
    {/* the columns follow the width of the card (full or half), not the screen */}
    <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-4" aria-label={tr('My figures')} role="group">
      {kpis.map(({ id, ...kpi }) => <StatTile key={id} {...kpi} />)}
    </div>
    {failed && (
      <p className="mt-2 flex items-center gap-2 text-xs text-slate-500">
        {tr('Some of your figures could not be loaded.')}
        <button type="button" className="font-medium text-emerald-700 hover:underline" onClick={onRetry}>{tr('Try again')}</button>
      </p>
    )}
  </div>
);

export function useOverviewWidgets(summary: DashboardResource<DashboardSummary>): DashboardWidget[] {
  const { hasPermission } = usePermissions();
  const training = hasPermission('training.self.view');
  const documents = hasPermission('documents.module.view');

  const actions = useDashboardResource(() => dashboardApi.getPendingWorkflowActions(''), []);
  const counts = useDashboardResource(() => (training ? myTrainingApi.counts() : Promise.resolve(null)), [training]);
  const trainingTasks = useDashboardResource(
    () => (training ? myTrainingApi.tasks({ page: 1, limit: LIST_ROWS }).then((page) => page.data) : Promise.resolve([] as TrainingTask[])), [training]);
  const myReview = useDashboardResource(() => (documents ? dashboardApi.getInsight('doc-my-review-due') : Promise.resolve(null)), [documents]);
  const attention = useDashboardResource(() => dashboardApi.getAttention(), []);

  const kpis: Kpi[] = [
    { id: 'work', title: 'Work waiting for me', value: summary.data?.myPendingTasks, icon: ListTodo, loading: summary.loading },
    ...(documents ? [{ id: 'review', title: 'My documents due for review', value: myReview.data?.total ?? myReview.data?.value, icon: FileClock,
      tone: (myReview.data?.total ?? myReview.data?.value ?? 0) > 0 ? 'warn' as const : undefined, loading: myReview.loading }] : []),
    ...(training ? [
      { id: 'training', title: 'My trainings', value: counts.data?.tasks, icon: GraduationCap, loading: counts.loading },
      { id: 'signatures', title: 'Signatures waiting for me', value: counts.data?.signatures, icon: PenLine, loading: counts.loading },
    ] : []),
  ];
  const kpiFailed = summary.error || myReview.error || counts.error;

  return [
    { id: 'overview-my-figures', label: tr('My figures'), width: 'full', leading: true,
      content: <MyFigures kpis={kpis} failed={kpiFailed} onRetry={() => { summary.reload(); myReview.reload(); counts.reload(); }} /> },
    { id: 'overview-my-work', label: tr('Work waiting for me'), width: 'half', leading: true,
      content: <MyWorkPanel actions={actions} trainings={training ? trainingTasks : null} /> },
    { id: 'overview-attention', label: tr('Needs attention'), width: 'half', leading: true,
      content: <AttentionPanel attention={attention} /> },
  ];
}
