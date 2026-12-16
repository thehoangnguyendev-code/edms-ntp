import React, { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { StatGroup, type StatItem } from "@/components/ui/stat-card/StatCard";
import { ReportListToolbar } from "@/components/table/ReportListToolbar";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useServerTable, type ServerQuery } from "@/hooks/useServerTable";
import { resettingDates, useDateRange } from "@/hooks/listFilters";
import { auditTrailApi, type IntegritySealOverview, type IntegritySealProblem, type IntegritySealRow } from "@/api/auditTrail";
import { auditTrailIntegrity as auditTrailIntegrityBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { displayDate, displayDateTime, displayTime } from "@/utils/format";
import { tr } from "@/i18n";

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

/** The first seal starts at the epoch (the beginning of the audit trail), which is not a date anyone should read. */
const periodStart = (iso: string) => (new Date(iso).getTime() < 86_400_000 ? tr("From the beginning") : displayDateTime(iso));
/** A hash is long; the first 16 hex characters identify it on screen and the whole value is in the tooltip. */
const short = (hex: string) => (hex.length > 16 ? `${hex.slice(0, 16)}…` : hex);

const hash = (value: string, title: string) => <span className="font-mono text-xs text-slate-600" title={title}>{short(value)}</span>;

function figures(overview: IntegritySealOverview | null): StatItem[] {
  const check = overview?.lastCheck;
  const lastCheck: StatItem = !overview
    ? { label: tr("Last check"), value: "" }
    : !check
      ? { label: tr("Last check"), value: tr("Not Run Yet"), hint: tr("Next check at 01:30") }
      : {
          label: tr("Last check"),
          value: check.problems.length === 0 ? tr("Passed") : tr("Failed"),
          tone: check.problems.length === 0 ? "success" : "danger",
          hint: displayDateTime(check.checkedAt),
        };
  return [
    { label: tr("Seals"), value: overview ? overview.totalSeals : "" },
    { label: tr("Audit records sealed"), value: overview ? overview.totalRowsSealed : "" },
    lastCheck,
    {
      label: tr("Newest seal"),
      value: overview ? (overview.newestSealAt ? displayDate(overview.newestSealAt) : "—") : "",
      hint: overview?.newestSealAt ? displayTime(overview.newestSealAt) : undefined,
    },
    { label: tr("Signature"), value: overview ? overview.algorithm : "" },
  ];
}

export const AuditTrailIntegrityView: React.FC = () => {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<IntegritySealOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const created = useDateRange("auditTrail.integritySeals.created", "Created Date Range");

  const fetcher = useCallback(async (params: ServerQuery, signal?: AbortSignal) => {
    try {
      const result = await auditTrailApi.getIntegritySeals(params);
      const answer = { data: result.overview.seals, pagination: result.pagination };
      if (!signal?.aborted) {
        setOverview(result.overview);
        setFailed(false);
      }
      return answer;
    } catch (error) {
      if (!signal?.aborted) setFailed(true);
      throw error;
    }
  }, []);
  const table = useServerTable<IntegritySealRow>({
    persistKey: "auditTrail.integritySeals",
    fetcher,
    defaultSortBy: "seq",
    defaultSortDirection: "desc",
    extraParams: created.params("dateFrom", "dateTo"),
  });

  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });
  const columns: DataTableColumn<IntegritySealRow>[] = [
    { id: "no", header: "No.", locked: true, cell: (_seal, index) => (table.currentPage - 1) * table.itemsPerPage + index + 1 },
    { id: "seal", header: "Seal", sort: sorted("seq"), cellClassName: "font-medium", cell: (seal) => seal.seq },
    { id: "period", header: "Period", cell: (seal) => `${periodStart(seal.periodStart)} → ${displayDateTime(seal.periodEnd)}` },
    { id: "records", header: "Audit records", sort: sorted("rows"), cell: (seal) => seal.rowCount },
    { id: "fingerprint", header: "Fingerprint", cell: (seal) => hash(seal.merkleRoot, seal.merkleRoot) },
    { id: "signingKey", header: "Signing key", cell: (seal) => hash(seal.keyId, `${seal.algorithm} ${seal.keyId}`) },
    { id: "created", header: "Created", sort: sorted("created"), cell: (seal) => displayDateTime(seal.createdAt) },
  ];
  const { layout, control } = useCustomColumnLayout("audittrail.integrityseals.list", columns);

  const problems = overview?.lastCheck?.problems ?? [];
  const filtered = Boolean(table.searchQuery || created.isSet);

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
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

      <p className="text-sm text-slate-600">
        {tr("Every day the new audit records are summed into one fingerprint, linked to the previous seal and signed with a post-quantum signature. A changed, removed or inserted record no longer matches its seal.")}
      </p>

      {/* wider than the shared minimum: a date is longer than the counts the cards are usually given */}
      <StatGroup label={tr("Integrity Seals")} loading={!overview && !failed} items={figures(overview)} className="sm:[&>li]:basis-44" />

      <ReportListToolbar
        searchPlaceholder={tr("Search seal, fingerprint or key…")}
        search={table.searchQuery}
        onSearch={(value) => { table.setSearchQuery(value); table.setCurrentPage(1); }}
        dates={resettingDates([created.filter], () => table.setCurrentPage(1))}
        hasActiveFilters={filtered}
        onClear={() => { created.clear(); table.setSearchQuery(""); table.setCurrentPage(1); }}
        customControl={control}
      >
        <DataTable
          rows={table.items}
          getRowKey={(seal) => seal.seq}
          isLoading={table.isLoading}
          columns={columns}
          columnLayout={layout}
          emptyState={filtered
            ? <TableEmptyState title={tr("No matching seals")} description={tr("Try another search or date range.")} />
            : <TableEmptyState title={tr("No seal yet")} description={tr("The first seal is written by the next daily run.")} />}
          pagination={table.totalItems > 0 ? (
            <TablePagination
              currentPage={table.currentPage}
              totalPages={table.totalPages}
              onPageChange={table.setCurrentPage}
              totalItems={table.totalItems}
              itemsPerPage={table.itemsPerPage}
              onItemsPerPageChange={table.setItemsPerPage}
              showItemCount
            />
          ) : undefined}
        />
      </ReportListToolbar>
    </div>
  );
};
