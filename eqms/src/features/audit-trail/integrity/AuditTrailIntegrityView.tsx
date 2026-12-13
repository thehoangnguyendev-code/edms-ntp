import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { StatGroup } from "@/components/ui/stat-card/StatCard";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { useViewState } from "@/hooks/useViewState";
import { auditTrailApi, type IntegritySealOverview, type IntegritySealProblem } from "@/api/auditTrail";
import { auditTrailIntegrity as auditTrailIntegrityBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { displayDateTime } from "@/utils/format";
import { tr } from "@/i18n";

const hashClass = "whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600";
const cellClass = "whitespace-nowrap px-4 py-3 text-xs text-slate-600 sm:text-sm";
/** The first seal starts at the epoch (the beginning of the audit trail), which is not a date anyone should read. */
/** The words for a coded problem, in the language of the screen; the server only sends the code and the numbers. */
const problemText = (p: IntegritySealProblem): string => {
  const what = (() => {
    switch (p.code) {
      case "SEQUENCE_GAP": return tr("A seal is missing: the numbering is not continuous.");
      case "CHAIN_BROKEN": return tr("It does not continue the previous seal (the chain is broken).");
      case "PERIOD_GAP": return tr("Its period does not start where the previous one ended.");
      case "HASH_MISMATCH": return tr("The stored hash does not match the contents of the seal.");
      case "KEY_UNKNOWN": return `${tr("The signing key is unknown.")} ${p.keyId ?? ""}`.trim();
      case "SIGNATURE_INVALID": return tr("The signature is not valid.");
      case "ROWS_COUNT_CHANGED":
        return tr("{sealed} audit records were sealed, now {found}. Records were added or removed; a removal can be an authorised permanent document deletion.")
          .replace("{sealed}", String(p.sealedRows ?? 0)).replace("{found}", String(p.foundRows ?? 0));
      case "ROWS_CHANGED": return tr("The audit records no longer match the sealed fingerprint (a record was changed).");
      default: return p.code;
    }
  })();
  return `${tr("Seal")} ${p.seq}: ${what}`;
};

const periodStart = (iso: string) => (new Date(iso).getTime() < 86_400_000 ? tr("From the beginning") : displayDateTime(iso));
/** A hash is long; the first 16 hex characters identify it on screen and the whole value is in the tooltip. */
const short = (hex: string) => (hex.length > 16 ? `${hex.slice(0, 16)}…` : hex);

export const AuditTrailIntegrityView: React.FC = () => {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<IntegritySealOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [currentPage, setCurrentPage] = useViewState("AuditTrailIntegrityView.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("AuditTrailIntegrityView.itemsPerPage", 10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const result = await auditTrailApi.getIntegritySeals({ page: currentPage, limit: itemsPerPage });
      setOverview(result.overview);
      setTotalItems(result.pagination.total);
      setTotalPages(result.pagination.totalPages);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [currentPage, itemsPerPage]);

  useEffect(() => { void load(); }, [load]);

  const problems = overview?.lastCheck?.problems ?? [];

  return (
    <div className="flex w-full flex-1 flex-col space-y-6">
      <PageHeader title={tr("Integrity Seals")} breadcrumbItems={auditTrailIntegrityBreadcrumb(navigate)} />

      {failed && <WarningBanner variant="error" description={tr("The integrity seals could not be read.")} />}
      {overview && !overview.enabled && (
        <WarningBanner variant="warning" description={tr("Sealing is switched off on this server. New audit records are not being sealed.")} />
      )}
      {overview && overview.enabled && problems.length > 0 && (
        <WarningBanner variant="error" title={tr("The last check found problems")}>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {problems.map((problem) => <li key={`${problem.seq}-${problem.code}`}>{problemText(problem)}</li>)}
          </ul>
        </WarningBanner>
      )}
      {overview && overview.enabled && problems.length === 0 && (
        <WarningBanner
          variant={overview.lastCheck ? "success" : "info"}
          description={overview.lastCheck
            ? `${tr("The last check found no problem.")} ${displayDateTime(overview.lastCheck.checkedAt)}`
            : tr("No check has run since the server started. The next one runs at 01:30.")}
        />
      )}

      <section className="flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 px-4 pt-4 md:p-5">
          <p className="text-sm text-slate-600">
            {tr("Every day the new audit records are summed into one fingerprint, linked to the previous seal and signed with a post-quantum signature. A changed, removed or inserted record no longer matches its seal.")}
          </p>
          <StatGroup
            label={tr("Integrity Seals")}
            loading={loading && !overview}
            items={[
              { label: tr("Seals"), value: overview ? overview.totalSeals : "" },
              { label: tr("Audit records sealed"), value: overview ? overview.totalRowsSealed : "" },
              { label: tr("Signature"), value: overview ? overview.algorithm : "" },
              { label: tr("Newest seal"), value: overview ? (overview.newestSealAt ? displayDateTime(overview.newestSealAt) : "—") : "" },
            ]}
          />
        </div>

        <div className="mt-4 overflow-x-auto">
          {loading && !overview ? (
            <SectionLoading />
          ) : (
            <TableMarkup.Root className="w-full min-w-[56rem] border-spacing-0 text-left">
              <TableMarkup.Head>
                <TableMarkup.Row>
                  {[tr("Seal"), tr("Period"), tr("Audit records"), tr("Fingerprint"), tr("Signing key"), tr("Created")].map((heading) => (
                    <TableMarkup.HeaderCell key={heading} className={TABLE_STYLES.headerCell42}>{heading}</TableMarkup.HeaderCell>
                  ))}
                </TableMarkup.Row>
              </TableMarkup.Head>
              <TableMarkup.Body className="divide-y divide-slate-200 bg-white">
                {overview && overview.seals.length === 0 ? (
                  <TableMarkup.Row>
                    <TableMarkup.Cell colSpan={6} className="p-0">
                      <TableEmptyState title={tr("No seal yet")} description={tr("The first seal is written by the next daily run.")} />
                    </TableMarkup.Cell>
                  </TableMarkup.Row>
                ) : (
                  overview?.seals.map((seal) => (
                    <TableMarkup.Row key={seal.seq}>
                      <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-xs font-medium text-emerald-600 sm:text-sm">{seal.seq}</TableMarkup.Cell>
                      <TableMarkup.Cell className={cellClass}>{periodStart(seal.periodStart)} → {displayDateTime(seal.periodEnd)}</TableMarkup.Cell>
                      <TableMarkup.Cell className={cellClass}>{seal.rowCount}</TableMarkup.Cell>
                      <TableMarkup.Cell className={hashClass} title={seal.merkleRoot}>{short(seal.merkleRoot)}</TableMarkup.Cell>
                      <TableMarkup.Cell className={hashClass} title={`${seal.algorithm} ${seal.keyId}`}>{short(seal.keyId)}</TableMarkup.Cell>
                      <TableMarkup.Cell className={cellClass}>{displayDateTime(seal.createdAt)}</TableMarkup.Cell>
                    </TableMarkup.Row>
                  ))
                )}
              </TableMarkup.Body>
            </TableMarkup.Root>
          )}
        </div>
        {overview && overview.seals.length > 0 && (
          <div className="border-t border-slate-200">
            <TablePagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={totalItems}
              itemsPerPage={itemsPerPage}
              onItemsPerPageChange={setItemsPerPage}
              showItemCount
            />
          </div>
        )}
      </section>
    </div>
  );
};
