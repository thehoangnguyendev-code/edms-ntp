import { useViewState } from "@/hooks/useViewState";
import { tr } from "@/i18n";
import { useEffect, useState } from "react";
import { MoreVertical } from "lucide-react";
import { IconInfoCircle } from "@tabler/icons-react";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/config/routes";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import {
  DataTable,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/ui/table/DataTable";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import {
  reportTemplatesApi,
  reportError,
  type ReportRevisionPage,
  type ReportRevisionRow,
  type ReportRevisionStatus,
} from "@/api/reportTemplates";
import { displayDateTime } from "@/utils/format";
import { reportRevisionLabel } from "@/utils/labels/reportLabels";
import { comingFrom } from "@/features/report/shared/reportRevisionParent";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

/** The words of a revision status; its colour comes from the shared table (statusColor, by the machine value). */
export const REVISION_STATUS: Record<ReportRevisionStatus, { label: string }> = {
  EFFECTIVE: { label: "Effective" },
  PENDING_APPROVAL: { get label() { return tr("Pending Approval"); } },
  DRAFT: { label: "Draft" },
  OBSOLETE: { label: "Obsoleted" },
  DISCARDED: { label: "Closed - Cancelled" },
};
/** A discarded revision is shown as Closed - Cancelled, in the colour of that status. */
export const revisionColorCode = (status: ReportRevisionStatus) => (status === "DISCARDED" ? "CLOSED_CANCELLED" : status);
export const whenText = (value?: string | null) =>
  value ? displayDateTime(value) : "—";

/** The revisions of one report template: the effective one that runs, the one being written, and the obsoleted ones. Sorted, filtered and paged on the server. */
export function ReportTemplateRevisions({
  code,
  inAdministration,
}: {
  code: string;
  inAdministration: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useViewState("ReportTemplateRevisions.search", "");
  const [page, setPage] = useViewState("ReportTemplateRevisions.page", 1);
  const [pageSize, setPageSize] = useViewState("ReportTemplateRevisions.pageSize", 10);
  const [sort, setSort] = useState<{
    field: string;
    direction: "asc" | "desc";
  }>({ field: "revision", direction: "desc" });
  const [result, setResult] = useState<ReportRevisionPage>();
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setError("");
    reportTemplatesApi
      .revisions(code, {
        search: search.trim() || undefined,
        sortBy: sort.field,
        sortDirection: sort.direction,
        page,
        limit: pageSize,
      })
      .then((value) => alive && setResult(value))
      .catch((e) => alive && setError(reportError(e)));
    return () => {
      alive = false;
    };
  }, [code, search, sort, page, pageSize]);

  const open = (row: ReportRevisionRow) =>
    navigate(
      `${inAdministration ? ROUTES.REPORT.TEMPLATE_MANAGEMENT : "/report/templates"}/${encodeURIComponent(code)}/revisions/${row.revision}`,
      comingFrom(location.pathname),
    );
  const sortOf = (field: string) => ({
    direction: sort.field === field ? sort.direction : undefined,
    onSort: () => {
      setPage(1);
      setSort({
        field,
        direction:
          sort.field === field && sort.direction === "asc" ? "desc" : "asc",
      });
    },
  });
  const columns: DataTableColumn<ReportRevisionRow>[] = [
    {
      id: "revision",
      header: "Revision",
      sort: sortOf("revision"),
      cell: (row) => (
        <button
          type="button"
          className="font-medium text-emerald-600 hover:underline"
          onClick={() => open(row)}
        >
          {reportRevisionLabel(row.revision, row.status)}
        </button>
      ),
    },
    {
      id: "status",
      header: "Status",
      sort: sortOf("status"),
      cell: (row) => (
        <Badge color={statusColor(revisionColorCode(row.status))} size="sm">
          {REVISION_STATUS[row.status]?.label ?? row.status}
        </Badge>
      ),
    },
    {
      id: "reason",
      header: tr("Reason for the change"),
      cell: (row) => (
        <div className="max-w-80 whitespace-normal">
          {row.changeReason ?? "—"}
        </div>
      ),
    },
    {
      id: "author",
      header: tr("Created by"),
      cell: (row) => row.createdByName ?? "—",
    },
    {
      id: "approver",
      header: tr("Approved by"),
      cell: (row) => row.approvedByName ?? "—",
    },
    {
      id: "approved",
      header: tr("Approved on"),
      sort: sortOf("approvedAt"),
      cell: (row) => whenText(row.approvedAt),
    },
    {
      id: "effective",
      header: tr("Effective from"),
      sort: sortOf("effectiveAt"),
      cell: (row) => whenText(row.effectiveAt),
    },
    {
      id: "obsoleted",
      header: "Obsoleted",
      cell: (row) =>
        row.obsoletedAt
          ? `${whenText(row.obsoletedAt)} by ${reportRevisionLabel(row.obsoletedByRevision)}`
          : "—",
    },
  ];
  const menu = usePortalDropdown();
  const menuRow = (result?.data ?? []).find((row) => String(row.revision) === menu.openId);
  const action: DataTableAction<ReportRevisionRow> = {
    cell: (row) => (
      <button
        type="button"
        ref={menu.getRef(String(row.revision))}
        aria-label={tr("More actions")}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 md:h-8 md:w-8"
        onClick={(event) => { ; menu.toggle(String(row.revision), event); }}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
    ),
  };
  return (
    <div>
      <div className="mb-3">
        <FilterSearchInput
          aria-label={tr("Search revisions")}
          placeholder={tr("Search by revision, reason or person…")}
          value={search}
          onChange={(value) => {
            setPage(1);
            setSearch(value);
          }}
        />
      </div>
      {error && (
        <WarningBanner variant="error"
          role="alert"
          className="mb-3"
        >
          {error}
        </WarningBanner>
      )}
      <PortalDropdownMenu isOpen={!!menuRow} onClose={menu.close} position={menu.position} minWidth={200}>
        {menuRow && (
          <div className="py-1">
            <DropdownMenuItem icon={<IconInfoCircle className="h-4 w-4" />} onClick={() => { open(menuRow); menu.close(); }}>
              {tr("View Details")}</DropdownMenuItem>
          </div>
        )}
      </PortalDropdownMenu>
      <DataTable
        rows={result?.data ?? []}
        getRowKey={(row) => String(row.revision)}
        columns={columns}
        action={action}
        emptyState={
          <TableEmptyState
            title={tr("No revisions")}
            description={tr("No revision matches your search.")}
          />
        }
        pagination={
          result && (
            <TablePagination
              currentPage={page}
              totalPages={result.pagination.totalPages}
              totalItems={result.pagination.total}
              itemsPerPage={pageSize}
              onPageChange={setPage}
              onItemsPerPageChange={(size) => {
                setPage(1);
                setPageSize(size);
              }}
            />
          )
        }
      />
    </div>
  );
}
