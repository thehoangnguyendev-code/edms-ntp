import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, BookOpen, FileBarChart, FileText, GraduationCap, History, Server, ShieldCheck, type LucideIcon } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { Badge } from '@/components/ui/badge/Badge';
import { statusColor } from '@/components/ui/badge/statusColors';
import { Button } from '@/components/ui/button/Button';
import { dashboardApi, type DashboardInsight, type DashboardInsightItem, type DashboardInsightPoint } from '@/features/dashboard/api/dashboard';
import { formatDate, formatDateTime, formatFileSize } from '@/utils/format';
import { ActivityBarChart } from '@/features/dashboard/shared/ActivityBarChart';
import { PanelError, RowsSkeleton } from '@/components/dashboard/dashboardParts';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop, STAT_TONE } from '@/components/dashboard/dashboardCards';
import { useDashboardResource } from '@/features/dashboard/shared/useDashboardResource';
import type { DashboardWidget } from '@/types/dashboard.types';
import { tr, trFormat, getCatalogLanguage } from '@/i18n';
import { METHOD_LABEL } from '@/utils/labels/trainingLabels';

/*
 * The module cards of the widget library (DASH-INSIGHTS-2026-12-03). The server decides which cards a person may add and counts each one within
 * what the person may see on the card's own screen; this file only lays the figures out. Nothing here invents a figure: a card that has not
 * loaded shows a dash, a failed one says so with a retry.
 */

const dash = '—';
const GREEN = '#10b981';

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted';
/** Quiet until something is wrong: only a warning or a problem takes a colour. */
const toneClass = (tone?: Tone) => (tone === 'warn' || tone === 'bad' ? STAT_TONE[tone] : 'text-slate-900');
/** The icon of a card is the one of its module, read from the key. */
const MODULE_ICON: Record<string, LucideIcon> = { doc: FileText, training: GraduationCap, report: FileBarChart, audit: History, security: ShieldCheck, system: Server, knowledge: BookOpen };

interface Bucket { code: string; label: string; tone: Tone }
interface Row { id: string; title: string; detail?: string | null; at?: string | null; badge?: ReactNode; onOpen?: () => void }

interface InsightSpec {
  key: string;
  title: string;
  width: 'half' | 'full';
  /** The big figure and what it is. */
  headline: (d: DashboardInsight) => { value: number | string | null; caption: string; tone?: Tone };
  /** The breakdown, in this order; `dynamic` lists every bucket the server sent, named by translating its code. */
  buckets?: Bucket[] | 'dynamic';
  /** English labels of the codes of dynamic buckets; a code not named here is shown as it comes (menu names, storage areas). */
  bucketLabels?: Record<string, string>;
  /** How a bucket figure is written (bytes, days...). */
  bucketValue?: (count: number) => string;
  series?: { valueLabel: string; monthly?: boolean; value?: (p: DashboardInsightPoint) => number; bytes?: boolean };
  row?: (item: DashboardInsightItem, go: (path: string) => void) => Row;
  empty?: string;
  open?: string;
  /** A sentence shown instead of the figures in a special case the server reports (no department, never scanned...). */
  notice?: (d: DashboardInsight) => string | null;
}

const isBucket = (item: DashboardInsightItem) => item.label == null && item.id == null;
const bucketCount = (d: DashboardInsight, code: string) => d.items.find((item) => isBucket(item) && item.code === code)?.count ?? 0;
const hasBucket = (d: DashboardInsight, code: string) => d.items.some((item) => isBucket(item) && item.code === code);
const whenText = (at?: string | null) => (!at ? null : at.length <= 10 ? formatDate(at) : formatDateTime(at));
const num = (value: number | null | undefined) => (value == null ? dash : value.toLocaleString());
const days = (count: number | null | undefined) => (count == null ? dash : trFormat('{count} days', { count }));
/** The server writes "<verb> · <who>"; the verb is an English word of the audit vocabulary, the name is left as it is. */
const translateVerb = (detail: string | null | undefined) => {
  if (!detail) return null;
  const [verb, ...rest] = detail.split(' · ');
  return [tr(verb), ...rest].join(' · ');
};
const noDepartment = (d: DashboardInsight) => (hasBucket(d, 'NO_DEPARTMENT') ? tr('Your account belongs to no department of the dictionary, so there is no department to count.') : null);

/** One card: the headline, the breakdown, then a chart or the few records it concerns. */
function InsightCard({ spec }: { spec: InsightSpec }) {
  const navigate = useNavigate();
  const insight = useDashboardResource(() => dashboardApi.getInsight(spec.key), [spec.key]);
  const d = insight.data;
  const chart = useMemo(() => (d && spec.series
    ? d.series.map((point) => ({ label: point.bucket, value: spec.series?.value ? spec.series.value(point) : point.count }))
    : []), [d, spec.series]);
  const notice = d && spec.notice ? spec.notice(d) : null;
  const head = d && !notice ? spec.headline(d) : null;
  const buckets: Bucket[] = !d || !spec.buckets ? []
    : spec.buckets === 'dynamic'
      ? d.items.filter((item) => isBucket(item) && item.code !== 'MEASURED_AT').map((item) => ({ code: item.code ?? '', label: spec.bucketLabels?.[item.code ?? ''] ?? item.code ?? '', tone: 'info' as Tone }))
      : spec.buckets;
  const rows = d && spec.row ? d.items.filter((item) => !isBucket(item)).map((item) => spec.row!(item, navigate)) : [];

  return (
    <Card aria-label={spec.title}>
      <CardTop title={spec.title} icon={MODULE_ICON[spec.key.split('-')[0]] ?? FileText}
        right={spec.open && (
          <Button size="sm" variant="ghost" onClick={() => navigate(spec.open!)} className="gap-1">{tr('Open')}<ArrowUpRight aria-hidden className="h-3.5 w-3.5" /></Button>
        )} />
      {insight.error ? (
        <PanelError message={trFormat('{title} could not be loaded.', { title: tr(spec.title) })} onRetry={insight.reload} />
      ) : !d ? (
        <RowsSkeleton rows={3} />
      ) : notice ? (
        <p className="px-4 py-10 text-center text-sm text-slate-500">{notice}</p>
      ) : (
        <div className="pb-2">
          {head && (
            <div className="px-4">
              <span className={`block text-[30px] font-semibold leading-9 tracking-[-.03em] tabular-nums ${toneClass(head.tone)}`}>
                {typeof head.value === 'number' ? head.value.toLocaleString() : head.value ?? dash}
              </span>
              <span className="block text-xs text-slate-500">{head.caption}</span>
            </div>
          )}
          {buckets.length > 0 && (
            <div className="mt-3 overflow-hidden border-t border-slate-100">
            <dl className="-mr-px grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
              {buckets.map((bucket) => {
                const count = bucketCount(d, bucket.code);
                return (
                  <div key={bucket.code} className="flex min-w-0 flex-col justify-between gap-1 border-b border-r border-slate-100 px-4 py-2.5">
                    <dt className="text-xs leading-4 text-slate-500">{tr(bucket.label)}</dt>
                    <dd className={`text-lg font-medium leading-6 tabular-nums ${count > 0 ? toneClass(bucket.tone) : 'text-slate-400'}`}>
                      {spec.bucketValue ? spec.bucketValue(count) : num(count)}
                    </dd>
                  </div>
                );
              })}
            </dl>
            </div>
          )}
          {spec.series && (
            chart.length === 0
              ? <p className="px-4 py-8 text-center text-sm text-slate-500">{tr(spec.empty ?? 'Nothing to show yet.')}</p>
              : <div className="px-2 pt-3">
                  <ActivityBarChart data={chart} color={GREEN} valueLabel={tr(spec.series.valueLabel)} height={180}
                    tickEvery={spec.series.monthly ? 1 : 5}
                    shortLabel={(label) => (spec.series?.monthly ? label.slice(5) + '/' + label.slice(2, 4) : label.slice(8) + '/' + label.slice(5, 7))}
                    titleFor={(label) => (spec.series?.monthly ? label.slice(5) + '/' + label.slice(0, 4) : formatDate(label))} />
                </div>
          )}
          {spec.row && (
            rows.length === 0 ? (
              !spec.series && <p className="px-4 py-6 text-center text-sm text-slate-500">{tr(spec.empty ?? 'Nothing to show.')}</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
                {rows.map((row) => {
                  const body = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{row.title}</span>
                        {row.detail && <span className="mt-0.5 block truncate text-xs text-slate-500">{row.detail}</span>}
                      </span>
                      {row.badge}
                      {row.at && <span className="hidden shrink-0 text-xs tabular-nums text-slate-500 sm:block">{whenText(row.at)}</span>}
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
            )
          )}
        </div>
      )}
    </Card>
  );
}

const codeBadge = (code: string | null, label?: string) =>
  code ? <Badge color={statusColor(code)} size="sm">{tr(label ?? code)}</Badge> : null;
const countBadge = (count: number | null, suffix?: string) =>
  count == null ? null : <Badge color="slate" size="sm">{suffix ? trFormat(suffix, { count }) : count.toLocaleString()}</Badge>;

const STEP_LABEL: Record<string, string> = {
  PENDING_REVIEW: 'Pending Review', PENDING_APPROVAL: 'Pending Approval', PENDING_TRAINING: 'Pending Training', READY_FOR_PUBLISHING: 'Ready for Publishing',
};

/** Every card of the library, in the order of the modules on the menu. */
const SPECS: InsightSpec[] = [
  // ---- Document Control
  {
    key: 'doc-review-due', title: 'Periodic review due', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('overdue or due within 30 days'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'OVERDUE', label: 'Overdue', tone: 'bad' }, { code: 'DUE_30', label: 'Within 30 days', tone: 'warn' }, { code: 'DUE_60', label: '31–60 days', tone: 'info' }, { code: 'DUE_90', label: '61–90 days', tone: 'muted' }],
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, badge: codeBadge(item.code === 'OVERDUE' ? 'OVERDUE' : null, 'Overdue'), onOpen: item.id ? () => go(ROUTES.DOCUMENTS.DETAIL(item.id!)) : undefined }),
    empty: 'No periodic review is due within 90 days.',
  },
  {
    key: 'doc-my-review-due', title: 'My documents due for periodic review', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('overdue or due within 30 days'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'OVERDUE', label: 'Overdue', tone: 'bad' }, { code: 'DUE_30', label: 'Within 30 days', tone: 'warn' }, { code: 'DUE_60', label: '31–60 days', tone: 'info' }, { code: 'DUE_90', label: '61–90 days', tone: 'muted' }],
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, badge: codeBadge(item.code === 'OVERDUE' ? 'OVERDUE' : null, 'Overdue'), onOpen: item.id ? () => go(ROUTES.DOCUMENTS.DETAIL(item.id!)) : undefined }),
    empty: 'None of your documents is due within 90 days.',
  },
  {
    key: 'doc-stuck-revisions', title: 'Stuck revisions', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('of {total} revisions waiting in a step', { total: num(d.total) }), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'PENDING_REVIEW', label: 'Pending Review', tone: 'info' }, { code: 'PENDING_APPROVAL', label: 'Pending Approval', tone: 'warn' }, { code: 'PENDING_TRAINING', label: 'Pending Training', tone: 'good' }, { code: 'READY_FOR_PUBLISHING', label: 'Ready for Publishing', tone: 'muted' }],
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: [item.code ? tr(STEP_LABEL[item.code] ?? item.code) : null, item.detail].filter(Boolean).join(' · '), badge: countBadge(item.count, '{count} days'), onOpen: item.id ? () => go(ROUTES.DOCUMENTS.REVISIONS.DETAIL(item.id!)) : undefined }),
    empty: 'No revision has been waiting 14 days or more.',
  },
  {
    key: 'doc-cycle-time', title: 'Time to effective', width: 'full',
    // the server rounds to whole days: 0 with revisions counted means less than a day, not "no time at all"
    headline: (d) => ({ value: !d.total ? null : d.value === 0 ? '<1' : d.value, caption: trFormat('days on average over {count} revisions, last 6 months', { count: num(d.total) }) }),
    series: { valueLabel: 'Average days', monthly: true, value: (p) => p.average ?? 0 },
    empty: 'No revision became effective in the last 6 months.',
  },
  {
    key: 'doc-new-effective', title: 'Newly effective documents', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('{count} revisions will become effective later', { count: num(d.total) }), tone: 'good' }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, onOpen: item.id ? () => go(ROUTES.DOCUMENTS.DETAIL(item.id!)) : undefined }),
    empty: 'No document became effective in the last 30 days.',
  },
  {
    key: 'doc-controlled-copies', title: 'Controlled copies', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('copies in use') }),
    buckets: [{ code: 'DISTRIBUTED', label: 'Distributed', tone: 'good' }, { code: 'EXPIRING_30', label: 'Expiring within 30 days', tone: 'warn' }, { code: 'READY_FOR_DISTRIBUTION', label: 'Ready for Distribution', tone: 'info' }],
    open: ROUTES.DOCUMENTS.CONTROLLED_COPIES.ALL,
  },
  {
    key: 'doc-uncontrolled-copies', title: 'Uncontrolled copies handed out', width: 'full',
    headline: (d) => ({ value: d.value, caption: trFormat('this month · {count} in 6 months', { count: num(d.total) }) }),
    series: { valueLabel: 'Copies', monthly: true },
  },
  {
    key: 'doc-publishing-failures', title: 'Failed publishing jobs', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('of {count} jobs in 30 days', { count: num(d.total) }), tone: (d.value ?? 0) > 0 ? 'bad' : 'good' }),
    row: (item) => ({ id: item.id ?? '', title: item.label ?? tr('Revision not found'), detail: item.detail, at: item.at }),
    empty: 'No publishing job failed in the last 30 days.',
  },
  // ---- Training Management
  {
    key: 'training-compliance', title: 'Training compliance', width: 'half',
    headline: (d) => ({ value: d.percent == null ? null : `${d.percent}%`, caption: trFormat('{done} of {required} required trainings done', { done: num(d.value), required: num(d.total) }), tone: d.percent == null ? undefined : d.percent >= 90 ? 'good' : d.percent >= 70 ? 'warn' : 'bad' }),
    row: (item) => ({ id: item.id ?? item.label ?? '', title: item.label ?? '', badge: countBadge(item.count, '{count}%') }),
    notice: noDepartment, open: ROUTES.TRAINING.COMPLIANCE, empty: 'Your department has no effective training matrix yet.',
  },
  {
    key: 'training-gaps', title: 'Training gaps', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('to redo after a new revision'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'UPDATE_NEEDED', label: 'Update needed', tone: 'warn' }, { code: 'MISSING', label: 'Never done', tone: 'bad' }, { code: 'DUE', label: 'Yearly training due', tone: 'info' }],
    row: (item) => ({ id: item.id ?? item.label ?? '', title: item.label ?? '', badge: countBadge(item.count, '{count} people') }),
    notice: noDepartment, open: ROUTES.TRAINING.COMPLIANCE, empty: 'Nobody in your department owes a training.',
  },
  {
    key: 'training-sessions-upcoming', title: 'Training sessions in the next 7 days', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('sessions planned') }),
    row: (item) => ({ id: item.id ?? '', title: item.label ?? '', detail: [item.code ? METHOD_LABEL[item.code] ?? item.code : null, item.detail].filter(Boolean).join(' · '), at: item.at, badge: countBadge(item.count, '{count} people') }),
    open: ROUTES.TRAINING.ACTIVITIES, empty: 'No session is planned in the next 7 days.',
  },
  {
    key: 'training-absent-makeup', title: 'Absent, waiting for a make-up', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('people still to train'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, badge: countBadge(item.count, '{count} people'), onOpen: item.id ? () => go(ROUTES.TRAINING.ACTIVITY_DETAIL(item.id!)) : undefined }),
    empty: 'Nobody is waiting for a make-up.',
  },
  {
    key: 'training-failed-retraining', title: 'Failed, waiting for retraining', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('people to retrain'), tone: (d.value ?? 0) > 0 ? 'bad' : 'good' }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, badge: countBadge(item.count, '{count} people'), onOpen: item.id ? () => go(ROUTES.TRAINING.ACTIVITY_DETAIL(item.id!)) : undefined }),
    empty: 'Nobody is waiting for retraining.',
  },
  {
    key: 'training-self-reading', title: 'Self-reading progress', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('not read yet, of {total}', { total: num(d.total) }), tone: bucketCount(d, 'OVERDUE') > 0 ? 'bad' : (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'NOT_READ', label: 'Not read yet', tone: 'warn' }, { code: 'OVERDUE', label: 'Past the due date', tone: 'bad' }, { code: 'READ_CONFIRMED', label: 'Read Confirmed', tone: 'good' }],
  },
  {
    key: 'training-pending-approval', title: 'Trainings pending approval', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('{count} wait for you', { count: num(d.total) }), tone: (d.total ?? 0) > 0 ? 'warn' : undefined }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, onOpen: item.id ? () => go(ROUTES.TRAINING.ACTIVITY_DETAIL(item.id!)) : undefined }),
    open: ROUTES.TRAINING.ACTIVITIES, empty: 'No training activity is waiting for approval.',
  },
  {
    key: 'training-matrix-gaps', title: 'Training matrix gaps', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('points to settle'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'PEOPLE_WITHOUT_POSITION', label: 'People without a training position', tone: 'warn' }, { code: 'NEW_EMPLOYEES_WITH_GAPS', label: 'New employees with gaps', tone: 'info' }, { code: 'NO_EFFECTIVE_MATRIX', label: 'No effective matrix', tone: 'bad' }],
    notice: noDepartment, open: ROUTES.TRAINING.COMPLIANCE,
  },
  {
    key: 'training-certificates-expiring', title: 'Certificates expiring', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('certificates to renew'), tone: bucketCount(d, 'EXPIRED') > 0 ? 'bad' : (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'EXPIRED', label: 'Expired', tone: 'bad' }, { code: 'EXPIRING', label: 'Within 60 days', tone: 'warn' }],
    row: (item, go) => ({ id: `${item.id}-${item.detail}-${item.at}`, title: item.label ?? '', detail: item.detail, at: item.at, onOpen: item.id ? () => go(ROUTES.SETTINGS.USERS_PROFILE(item.id!)) : undefined }),
    empty: 'No certificate expires within 60 days.',
  },
  // ---- Reports
  {
    key: 'report-schedules-upcoming', title: 'Scheduled reports in the next 7 days', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('runs due') }),
    buckets: [{ code: 'NEXT_RUNS', label: 'Due in 7 days', tone: 'info' }, { code: 'ACTIVE', label: 'Active', tone: 'good' }, { code: 'STOPPED', label: 'Paused or suspended', tone: 'warn' }],
    row: (item) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at }),
    open: ROUTES.REPORT.SCHEDULED, empty: 'No scheduled run in the next 7 days.',
  },
  {
    key: 'report-templates-pending-approval', title: 'Report templates pending approval', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('waiting for approval'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    row: (item) => ({ id: `${item.id}-${item.detail}`, title: item.label ?? '', detail: item.detail, at: item.at }),
    open: ROUTES.REPORT.TEMPLATE_MANAGEMENT, empty: 'No template is waiting for approval.',
  },
  // ---- Audit Trail
  {
    key: 'audit-by-module', title: 'Audit events by module', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('events in 30 days') }),
    buckets: 'dynamic', open: ROUTES.AUDIT_TRAIL,
  },
  {
    key: 'audit-reviews-open', title: 'Open audit trail reviews', width: 'half',
    headline: (d) => ({ value: d.value, caption: hasBucket(d, 'NEVER_COMPLETED') ? tr('no review has been completed yet') : trFormat('{days} since the end of the last reviewed period', { days: days(bucketCount(d, 'DAYS_SINCE_LAST_REVIEWED_PERIOD')) }), tone: (d.value ?? 0) > 0 ? 'warn' : undefined }),
    row: (item) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, badge: countBadge(item.count, '{count} days') }),
    open: ROUTES.AUDIT_TRAIL_REVIEW, empty: 'No review is in progress.',
  },
  {
    key: 'audit-configuration-changes', title: 'Configuration and access changes', width: 'full',
    headline: (d) => ({ value: d.value, caption: tr('changes in 30 days') }),
    row: (item) => ({ id: item.id ?? '', title: item.label ?? '', detail: [item.code ? tr(item.code) : null, translateVerb(item.detail)].filter(Boolean).join(' · '), at: item.at }),
    open: ROUTES.AUDIT_TRAIL, empty: 'No change in the last 30 days.',
  },
  // ---- Security & Authorization
  {
    key: 'security-mfa-not-enabled', title: 'Accounts without 2FA', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('of {total} active accounts · {percent}% use 2FA', { total: num(d.total), percent: d.percent ?? dash }), tone: (d.value ?? 0) > 0 && hasBucket(d, 'POLICY_REQUIRED') ? 'bad' : (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    // The list of Active accounts without the authenticator app: the same test as the count (the filters ride in the router's state, not the address).
    open: `${ROUTES.SECURITY.USERS}?status=Active&mfa=noapp`,
  },
  {
    key: 'security-temporary-access-expiring', title: 'Time-limited access ending', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('of {total} active grants', { total: num(d.total) }) }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, onOpen: item.id ? () => go(ROUTES.SECURITY.TIME_LIMITED_USERS_DETAIL(item.id!)) : undefined }),
    open: ROUTES.SECURITY.TIME_LIMITED_USERS, empty: 'No time-limited access ends within 7 days.',
  },
  {
    key: 'security-sod-violations', title: 'Segregation of duties violations', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('found at the scan of {when}', { when: whenText(d.items.find((i) => i.code === 'LAST_SCAN')?.at) ?? dash }), tone: (d.value ?? 0) > 0 ? 'bad' : 'good' }),
    notice: (d) => (hasBucket(d, 'NEVER_SCANNED') ? tr('No SoD scan has been run yet.') : null),
    open: ROUTES.SECURITY.SOD_VIOLATION_REVIEW,
  },
  {
    key: 'security-inactive-accounts', title: 'Accounts not used for 90 days', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('accounts to check'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: [{ code: 'LAST_SIGN_IN', label: 'Signed in more than 90 days ago', tone: 'warn' }, { code: 'NEVER_SIGNED_IN', label: 'Never signed in', tone: 'muted' }],
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, badge: item.code === 'NEVER_SIGNED_IN' ? <Badge color="slate" size="sm">{tr('Never signed in')}</Badge> : null, onOpen: item.id ? () => go(ROUTES.SETTINGS.USERS_PROFILE(item.id!)) : undefined }),
    empty: 'Every active account was used in the last 90 days.',
  },
  {
    key: 'security-no-access-profile', title: 'Accounts without an Access Profile', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('accounts to assign'), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    row: (item, go) => ({ id: item.id ?? '', title: item.label ?? '', detail: item.detail, at: item.at, onOpen: item.id ? () => go(ROUTES.SETTINGS.USERS_PROFILE(item.id!)) : undefined }),
    empty: 'Every active account has an Access Profile.',
  },
  {
    key: 'security-failed-logins-daily', title: 'Failed sign-ins per day', width: 'full',
    headline: (d) => ({ value: d.value, caption: trFormat('in 30 days · {today} today', { today: num(d.total) }) }),
    series: { valueLabel: 'Failed sign-ins' },
  },
  // ---- System Administration / Application Settings
  {
    key: 'system-storage-usage', title: 'File storage used', width: 'half',
    headline: (d) => ({ value: d.value == null ? null : formatFileSize(d.value), caption: trFormat('measured {when}', { when: whenText(d.items.find((i) => i.code === 'MEASURED_AT')?.at) ?? dash }) }),
    buckets: 'dynamic', bucketValue: (count) => formatFileSize(count),
    bucketLabels: {
      documents: 'Documents', 'controlled-copies': 'Controlled Copies', 'uncontrolled-copies': 'Uncontrolled Copies', forms: 'Forms',
      reports: 'Reports', templates: 'Templates', training: 'Training', other: 'Other',
    },
    notice: (d) => (hasBucket(d, 'NOT_MEASURED') ? tr('The file store has not been measured yet.') : null),
    open: ROUTES.SETTINGS.CONFIGURATION_INTEGRATIONS,
  },
  {
    key: 'system-integrations', title: 'Connected services', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('down, of {total} services', { total: num(d.total) }), tone: (d.value ?? 0) > 0 ? 'bad' : 'good' }),
    // the names and effects of the services are fixed words of the server
    row: (item) => ({ id: item.id ?? item.label ?? '', title: tr(item.label ?? ''), detail: item.detail ? tr(item.detail) : null, badge: <Badge color={item.code === 'UP' ? 'emerald' : 'red'} size="sm">{tr(item.code === 'UP' ? 'Running' : 'Not answering')}</Badge> }),
    open: ROUTES.SETTINGS.SYSTEM_INFO,
  },
  {
    key: 'system-notification-queue', title: 'Notification sending', width: 'half',
    headline: (d) => ({ value: d.value, caption: trFormat('{count} still in the queue', { count: num(d.total) }), tone: (d.value ?? 0) > 0 ? 'warn' : 'good' }),
    buckets: 'dynamic',
    bucketLabels: {
      QUEUE_PENDING: 'Waiting to be sent', QUEUE_FAILED: 'Could not be sent', QUEUE_CANCELLED: 'Cancelled',
      EMAIL_PENDING: 'E-mails waiting', EMAIL_SENDING: 'E-mails being sent', EMAIL_FAILED: 'E-mails failed', EMAIL_UNKNOWN: 'E-mails with unknown outcome',
    },
  },
  // ---- Self-Service
  {
    key: 'knowledge-share-links', title: 'Knowledge share links', width: 'half',
    headline: (d) => ({ value: d.value, caption: tr('links that work now') }),
    buckets: [{ code: 'ACTIVE', label: 'Working', tone: 'good' }, { code: 'ENDING', label: 'Ending within 7 days', tone: 'warn' }, { code: 'OPENED_30_DAYS', label: 'People who opened one, 30 days', tone: 'info' }],
    row: (item) => ({ id: item.id ?? '', title: item.label ?? tr('Untitled link'), detail: item.code ? tr(SCOPE_LABEL[item.code] ?? item.code) : null, at: item.at }),
    empty: 'No link stops within 7 days.',
  },
];

/** What a knowledge-share link opens (knowledge_share_links.scope_kind). */
const SCOPE_LABEL: Record<string, string> = { DOCUMENT: 'Document', DEPARTMENT: 'Whole Department', DOCUMENT_TYPE: 'Document Type', BUSINESS_UNIT: 'Business Unit' };

/** The English title of a card and the screen it opens, for the "Needs attention" lines that point at the same screen as the card. */
export const insightCardInfo = (key: string): { title: string; open?: string } | undefined => {
  const spec = SPECS.find((item) => item.key === key);
  return spec ? { title: spec.title, open: spec.open } : undefined;
};

/** Exported for the tests: the keys this file knows how to draw. */
export const INSIGHT_CARD_KEYS = SPECS.map((spec) => spec.key);

/**
 * The module cards the person may add: the server lists them (from the permissions of each card's screen); all of them stay in the widget
 * library until they are added.
 */
export function useInsightDashboardWidgets(): DashboardWidget[] {
  const keys = useDashboardResource(() => dashboardApi.getInsightKeys(), []);
  return useMemo<DashboardWidget[]>(() => {
    const allowed = new Set(keys.data ?? []);
    return SPECS.filter((spec) => allowed.has(spec.key)).map((spec) => ({
      id: spec.key, label: tr(spec.title), width: spec.width, defaultVisible: false, content: <InsightCard spec={spec} />,
    }));
  }, [keys.data, getCatalogLanguage()]);
}
