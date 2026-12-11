import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { IconRefresh } from '@tabler/icons-react';
import type { ChartConfiguration } from 'chart.js';
import { aiProvidersApi, type AiAccount, type AiBalance, type AiBalanceWindow, type AiDay, type AiUsage } from '@/api/aiProviders';
import { WarningBanner } from '@/components/ui/banner/WarningBanner';
import { Button } from '@/components/ui/button/Button';
import { ChartCanvas } from '@/components/ui/chart';
import { Loading } from '@/components/ui/loading/Loading';
import { tr, trFormat } from '@/i18n';
import { USAGE_CHART_HEX } from '@/styles/tokens';
import { displayDateTime } from '@/utils/format';
import { IntegrationSectionCard } from './IntegrationSectionCard';

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const amount = (value: number) => NUMBER.format(value);
/** yyyy-MM-dd as the screens write it. */
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

const Figure: React.FC<{ label: string; value: string; detail?: string }> = ({ label, value, detail }) => (
  <div className="rounded-lg border border-slate-200 p-3">
    <p className="text-xs text-slate-500">{label}</p>
    <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
    {detail && <p className="text-xs text-slate-500">{detail}</p>}
  </div>
);

/** One column per day. */
const DayChart: React.FC<{ days: AiDay[]; pick: 'tokens' | 'runs'; label: string }> = ({ days, pick, label }) => {
  const config = useMemo<ChartConfiguration<'bar'>>(() => ({
    type: 'bar',
    data: { labels: days.map((day) => dayMonth(day.date)), datasets: [{ label, data: days.map((day) => day[pick]), backgroundColor: USAGE_CHART_HEX, borderRadius: 2, maxBarThickness: 18 }] },
    options: {
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 10 }, maxRotation: 0, autoSkipPadding: 12 } },
        y: { beginAtZero: true, border: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 4, callback: (value) => COMPACT.format(Number(value)) } },
      },
    },
  }), [days, pick, label]);
  return <ChartCanvas config={config} ariaLabel={trFormat('{name}, day by day', { name: label })} className="relative h-40 w-full" />;
};

const Total: React.FC<{ label: string; value: number; detail?: string; days: AiDay[]; pick: 'tokens' | 'runs' }> = ({ label, value, detail, days, pick }) => (
  <div className="space-y-2 rounded-xl border border-slate-200 p-4">
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-2xl font-bold tracking-tight text-slate-900" title={amount(value)}>{value >= 1_000_000 ? COMPACT.format(value) : amount(value)}</p>
      {detail && <p className="text-xs text-slate-500">{detail}</p>}
    </div>
    {days.length > 0 && <DayChart days={days} pick={pick} label={label} />}
  </div>
);

/** "52m", "3h 5m", "3d 18h". */
const until = (time: string) => {
  const minutes = Math.max(Math.floor((new Date(time).getTime() - Date.now()) / 60_000), 0);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};

const SEGMENTS = 40;

/** A limit of the plan: how much of it is used, and when it starts again. */
const Limit: React.FC<{ label: string; limit: AiBalanceWindow; renews?: boolean }> = ({ label, limit, renews }) => {
  const percent = Math.min(Math.max((limit.used / limit.cap) * 100, 0), 100);
  const filled = percent > 0 ? Math.max(Math.round((percent / 100) * SEGMENTS), 1) : 0;
  const colour = percent >= 90 ? 'bg-red-500' : percent >= 70 ? 'bg-amber-500' : 'bg-emerald-600';
  const when = !limit.resetAt ? null : renews
    ? trFormat('renews {time} · in {left}', { time: displayDateTime(limit.resetAt), left: until(limit.resetAt) })
    : trFormat('resets in {time}', { time: until(limit.resetAt) });
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-medium text-slate-800">{label} <span className="ml-1 font-bold text-slate-900">{Math.round(percent)}%</span></p>
        <p className="text-xs text-slate-500">{[trFormat('{used} of {cap} used', { used: amount(limit.used), cap: amount(limit.cap) }), when].filter(Boolean).join(' · ')}</p>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} className="flex gap-0.5">
        {Array.from({ length: SEGMENTS }, (_, index) => <span key={index} className={`h-3 flex-1 rounded-sm transition-colors duration-500 ${index < filled ? colour : 'bg-slate-200'}`} />)}
      </div>
    </div>
  );
};

const Account: React.FC<{ account: AiAccount }> = ({ account }) => (
  <>
    {account.periodStart && account.periodEnd && (
      <p className="text-xs text-slate-500">{trFormat('Billing period {from} to {to}, every program that uses the account', { from: displayDateTime(account.periodStart), to: displayDateTime(account.periodEnd) })}</p>
    )}
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Total label={tr('Total tokens')} value={account.totalTokens} days={account.daily} pick="tokens"
        detail={trFormat('{input} in · {output} out', { input: amount(account.inputTokens), output: amount(account.outputTokens) })} />
      <Total label={tr('Total runs')} value={account.runs} days={account.daily} pick="runs" />
    </div>
  </>
);

const Balance: React.FC<{ balance: AiBalance }> = ({ balance }) => {
  if (balance.status === 'NO_PROVIDER') return <p className="text-sm text-slate-500">{tr('No provider is chosen for the assistant.')}</p>;
  if (balance.status === 'NOT_OFFERED') return <p className="text-sm text-slate-500">{tr('This provider does not give its balance. Look it up on the provider’s own page.')}</p>;
  if (balance.status === 'FAILED') return <WarningBanner variant="warning" description={`${tr('The balance could not be read.')} ${tr(balance.message ?? '')}`} />;
  return (
    <>
      {balance.account && <Account account={balance.account} />}
      {(balance.fiveHour || balance.weekly || balance.monthly) && (
        <div className="space-y-4 rounded-xl border border-slate-200 p-4">
          <p className="text-sm font-semibold text-slate-900">{tr('Usage limits')}</p>
          {balance.fiveHour && <Limit label={tr('5-hour limit')} limit={balance.fiveHour} />}
          {balance.weekly && <Limit label={tr('Weekly limit')} limit={balance.weekly} />}
          {balance.monthly && <Limit label={tr('Monthly limit')} limit={balance.monthly} renews />}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Figure label={tr('Monthly credits left')} value={amount(balance.monthlyCredits ?? 0)} />
        {balance.purchasedCredits != null && <Figure label={tr('Purchased credits left')} value={amount(balance.purchasedCredits)} />}
        {balance.freeCredits != null && <Figure label={tr('Free credits left')} value={amount(balance.freeCredits)} />}
      </div>
      <p className="text-xs text-slate-500">{tr('Read from an interface Command Code does not document, so it may stop working. The provider’s own page is the reference.')}</p>
    </>
  );
};

/** The last 30 days with the days without a question as zero. */
const lastDays = (days: AiDay[]) => {
  const known = new Map(days.map((day) => [day.date, day]));
  return Array.from({ length: 30 }, (_, index) => {
    const date = new Date(Date.now() - (29 - index) * 86_400_000).toISOString().slice(0, 10);
    return known.get(date) ?? { date, tokens: 0, runs: 0 };
  });
};

/** What the assistant has used, and what is left on the account of the AI service. Asking for the balance calls the service, so it needs Manage. */
export const AiUsageCard: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [balance, setBalance] = useState<AiBalance | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const days = useMemo(() => (usage?.daily?.length ? lastDays(usage.daily) : []), [usage]);

  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    setFailed(false);
    const [used, left] = await Promise.allSettled([aiProvidersApi.usage(), canManage ? aiProvidersApi.balance(fresh) : Promise.resolve(null)]);
    if (used.status === 'fulfilled') setUsage(used.value);
    setBalance(left.status === 'fulfilled' ? left.value : { status: 'FAILED', message: null });
    setFailed(used.status === 'rejected');
    setLoading(false);
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  const period = (label: string, totals: AiUsage['today']) => (
    <Figure label={label} value={trFormat('{count} tokens', { count: amount(totals.inputTokens + totals.outputTokens) })}
      detail={trFormat('{input} in · {output} out · {questions} questions', { input: amount(totals.inputTokens), output: amount(totals.outputTokens), questions: amount(totals.questions) })} />
  );

  return (
    <IntegrationSectionCard
      title={tr('AI usage')}
      description={tr('Tokens the assistant has used, and what is left on the account of the AI service.')}
      action={(
        <Button type="button" variant="outline-emerald" size="sm" className="gap-1.5" disabled={loading} onClick={() => void load(true)}>
          <IconRefresh className="h-4 w-4" />{tr('Refresh')}
        </Button>
      )}
    >
      {failed && <WarningBanner variant="warning" description={tr('The usage could not be loaded.')} />}
      {!usage && !failed && <Loading />}
      {usage && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {period(tr('Today'), usage.today)}
          {period(tr('Last 30 days'), usage.last30Days)}
          {period(tr('All time'), usage.allTime)}
        </div>
      )}
      {days.length > 0 && <DayChart days={days} pick="tokens" label={tr('Tokens of the assistant')} />}
      {usage && <p className="text-xs text-slate-500">{tr('Counted by this system from what the service reports for each question, since this was added. Connection tests are not counted.')}</p>}
      {canManage && balance && (
        <div className="space-y-3 border-t border-slate-200 pt-3">
          <p className="text-sm font-semibold text-slate-900">{tr('Account of the AI service')}</p>
          <Balance balance={balance} />
        </div>
      )}
    </IntegrationSectionCard>
  );
};
