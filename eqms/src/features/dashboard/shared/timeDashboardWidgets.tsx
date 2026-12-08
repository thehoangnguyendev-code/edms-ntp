import { useEffect, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { Card } from '@/components/dashboard/dashboardUi';
import { CardTop } from '@/components/dashboard/dashboardCards';
import { cn } from '@/components/ui/utils';
import { getCatalogLanguage, tr, trFormat } from '@/i18n';
import { displayDateTime, todayInSiteZone, weekdayShortName } from '@/utils/format';
import type { DashboardWidget } from '@/types/dashboard.types';

/*
 * The current time and the current month. Neither reads any record, so everyone who may open the dashboard may have them.
 * Both follow the clock of the person's device, written in the zone of the site (UTC+7); they are not a signature or audit time.
 */

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}

function CurrentTimeCard() {
  const now = useNow(1000);
  const [date, time] = displayDateTime(now).split(' ');
  return (
    <Card aria-label="Current time">
      <CardTop icon={Clock} title="Current time" sub="UTC+7" hint={tr("The clock of this device, in the time zone of the site.")} />
      <time dateTime={now.toISOString()} className="flex flex-wrap items-baseline gap-x-3 px-4 pb-4 text-[30px] font-semibold leading-9 tracking-[-.03em] tabular-nums text-slate-900">
        <span>{date}</span>{' '}<span>{time}</span>
      </time>
    </Card>
  );
}

function MonthCalendarCard() {
  // once a minute is enough to move to the next day soon after midnight
  const today = todayInSiteZone(useNow(60_000));
  const [year, month, day] = today.split('-').map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
  const monday = Date.UTC(2024, 0, 1);
  return (
    <Card aria-label="Calendar">
      <CardTop icon={CalendarDays} title="Calendar" sub={trFormat('Month {month}/{year}', { month: String(month).padStart(2, '0'), year })} />
      <div className="grid grid-cols-7 gap-y-1 border-t border-slate-100 px-3 py-3 text-center text-sm tabular-nums">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={`weekday-${i}`} className="pb-1 text-xs font-medium text-slate-400">{weekdayShortName(new Date(monday + i * 86_400_000), getCatalogLanguage())}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} aria-hidden />)}
        {Array.from({ length: days }, (_, i) => i + 1).map((n) => (
          <span key={n} aria-current={n === day ? 'date' : undefined}
            className={cn('mx-auto grid h-8 w-8 place-items-center rounded-full',
              n === day ? 'bg-emerald-600 font-semibold text-white' : (lead + n - 1) % 7 > 4 ? 'text-slate-400' : 'text-slate-700')}>
            {n}
          </span>
        ))}
      </div>
    </Card>
  );
}

export function timeDashboardWidgets(): DashboardWidget[] {
  return [
    { id: 'current-time', label: tr('Current time'), width: 'half', content: <CurrentTimeCard /> },
    { id: 'month-calendar', label: tr('Calendar'), width: 'half', content: <MonthCalendarCard /> },
  ];
}
