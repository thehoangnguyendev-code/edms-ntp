import React, { useEffect, useState } from 'react';
import { aiProvidersApi, type AiRatedAnswer } from '@/api/aiProviders';
import { Badge } from '@/components/ui/badge/Badge';
import { WarningBanner } from '@/components/ui/banner/WarningBanner';
import { Select } from '@/components/ui/select/Select';
import { TablePagination } from '@/components/ui/table/TablePagination';
import { tr } from '@/i18n';
import { RATING_REASONS } from '@/features/assistant/AssistantRating';
import { formatDateTime } from '@/utils/format';
import { IntegrationSectionCard } from './IntegrationSectionCard';

const REASON = Object.fromEntries(RATING_REASONS) as Record<string, string>;

/** The answers people rated: what to correct in the guide of the assistant, and the questions to test it with. */
export const AiRatingsCard: React.FC = () => {
  const [rating, setRating] = useState<'' | 'UP' | 'DOWN'>('DOWN');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [rows, setRows] = useState<AiRatedAnswer[] | 'failed' | null>(null);
  const [total, setTotal] = useState({ total: 0, totalPages: 0 });

  useEffect(() => {
    let gone = false;
    setRows(null);
    aiProvidersApi.ratings({ ...(rating ? { rating } : {}), page, limit }).then(
      (found) => { if (!gone) { setRows(found.data ?? []); setTotal(found.pagination ?? { total: 0, totalPages: 0 }); } },
      () => { if (!gone) setRows('failed'); },
    );
    return () => { gone = true; };
  }, [rating, page, limit]);

  return (
    <IntegrationSectionCard title={tr('Rated answers')} description={tr('Answers people marked as helpful or not, with their question.')}>
      <div className="w-full sm:w-56">
        <Select label={tr('Rating')} value={rating} onChange={(value) => { setPage(1); setRating(value as '' | 'UP' | 'DOWN'); }}
          options={[{ label: tr('Not helpful'), value: 'DOWN' }, { label: tr('Helpful'), value: 'UP' }, { label: tr('All'), value: '' }]} />
      </div>
      {rows === 'failed' && <WarningBanner variant="warning">{tr('The rated answers could not be loaded.')}</WarningBanner>}
      {rows === null && <p className="text-xs text-slate-500">{tr('Loading...')}</p>}
      {Array.isArray(rows) && rows.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">{tr('No rated answer yet.')}</p>}
      {Array.isArray(rows) && rows.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {rows.map((row) => (
            <li key={row.id} className="space-y-1 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge color={row.rating === 'UP' ? 'emerald' : 'amber'} size="xs">{row.rating === 'UP' ? tr('Helpful') : tr('Not helpful')}</Badge>
                {row.reason && <Badge color="slate" size="xs">{tr(REASON[row.reason] ?? row.reason)}</Badge>}
                <span>{row.person}</span>
                <span>{formatDateTime(row.ratedAt)}</span>
              </div>
              <p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{row.question || tr('Attachment question')}</p>
              {row.comment && <p className="text-xs text-slate-700 [overflow-wrap:anywhere]">{row.comment}</p>}
              {row.answer && (
                <details className="text-xs text-slate-500">
                  <summary className="cursor-pointer">{tr('The answer given')}</summary>
                  <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{row.answer}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {total.total > 0 && (
        <TablePagination currentPage={page} totalPages={total.totalPages} totalItems={total.total} itemsPerPage={limit} onPageChange={setPage}
          onItemsPerPageChange={(next) => { setPage(1); setLimit(next); }} />
      )}
    </IntegrationSectionCard>
  );
};
