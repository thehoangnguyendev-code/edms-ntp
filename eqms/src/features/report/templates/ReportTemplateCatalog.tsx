import { tr, trFormat } from "@/i18n";
import { useEffect, useMemo, useState } from "react";
import { useViewState } from "@/hooks/useViewState";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ROUTES } from "@/config/routes";
import {
  Eye,
  Pencil,
  Trash2,
  Plus,
  Settings2,
  FilePlus2,
  MoreVertical,
} from "lucide-react";
import { IconChecks, IconFilter2, IconInfoCircle, IconPencilMinus } from "@tabler/icons-react";
import { comingFrom } from "@/features/report/shared/reportRevisionParent";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { type SelectOption } from "@/components/ui/select/Select";
import { ReportListToolbar, pickerDateToIso } from "@/components/table/ReportListToolbar";
import { humanize, reportRevisionLabel } from "@/utils/labels/reportLabels";
import { Textarea } from "@/components/ui/form/responsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { usePermissions } from "@/hooks/usePermissions";
import {
  reportTemplatesApi,
  reportError,
  type ReportTemplate,
  type ReportTemplateCapabilities,
  type TemplatePage,
} from "@/api/reportTemplates";
import { reportBreadcrumbs } from "@/features/report/shared/reportBreadcrumbs";
import { displayDateTime } from "@/utils/format";
import { reportsApi } from "@/api/reports";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { readableCode } from "@/utils/machineText";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const LIFECYCLE_TEXT: Record<string, string> = { ACTIVE: "Effective", INACTIVE: "Disabled", DRAFT: "Draft", PENDING_APPROVAL: "Pending Approval", CANCELLED: "Closed - Cancelled", OBSOLETE: "Obsoleted" };
const defaults = { status: "", sourceCode: "", format: "", orientation: "", gmp: "" };
type Filters = typeof defaults;
const date = (value?: string) =>
  value ? displayDateTime(value) : "—";

export function ReportTemplateCatalog({ inAdministration = false }: { inAdministration?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { hasAnyPermission } = usePermissions();
  // Authoring a new template is a permission of the person; what may be done to a given template comes from the server (see the row menu).
  const canManage = hasAnyPermission([
    "reports.definition.manage",
  ]);
  const [search, setSearch] = useViewState("ReportTemplateCatalog.search", "");
  const [page, setPage] = useViewState("ReportTemplateCatalog.page", 1);
  const [pageSize, setPageSize] = useViewState("ReportTemplateCatalog.pageSize", 10);
  // The menu item "Templates Pending Approval" opens this list already filtered (?status=PENDING_APPROVAL).
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useViewState<Filters>("ReportTemplateCatalog.filters", () => ({ ...defaults, status: inAdministration ? (searchParams.get("status") ?? "") : "" }));
  const requestedStatus = searchParams.get("status");
  useEffect(() => {
    if (inAdministration && requestedStatus !== null && filters.status !== requestedStatus) {
      setFilters((previous) => ({ ...previous, status: requestedStatus }));
      setPage(1);
    }
    // Explicit menu links can select a status without clearing other remembered filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inAdministration, requestedStatus]);
  const [updated, setUpdated] = useViewState("ReportTemplateCatalog.updated", { from: "", to: "" });
  const [mobileDraft, setMobileDraft] = useState<Filters>(defaults);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sort, setSort] = useViewState("ReportTemplateCatalog.sort", {
    field: "displayName",
    direction: "asc" as "asc" | "desc",
  });
  const [result, setResult] = useState<TemplatePage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [deleting, setDeleting] = useState<ReportTemplate>();
  const [reason, setReason] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [saving, setSaving] = useState(false);
  const drag = useTableDragScroll();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const openTemplate = useMemo(
    () =>
      openId ? result?.data?.find((item) => item.code === openId) : undefined,
    [openId, result?.data],
  );
  // The actions of the row menu come from the server's decision, sent with the list: the menu opens complete, with no request after the click.
  const rowCaps: ReportTemplateCapabilities | undefined = openTemplate?.capabilities;
  const rowCan = (action: string) => rowCaps?.actions?.[action]?.allowed === true;
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    () => new Set(["status", "sourceCode", "format", "orientation"]),
  );
  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(() => {
      reportTemplatesApi
        .list(
          {
            search,
            page,
            limit: pageSize,
            sortBy: sort.field,
            direction: sort.direction,
            status: filters.status || undefined,
            sourceCode: filters.sourceCode || undefined,
            format: filters.format || undefined,
            orientation: filters.orientation || undefined,
            gmp: filters.gmp || undefined,
            updatedFrom: pickerDateToIso(updated.from) || undefined,
            updatedTo: pickerDateToIso(updated.to) || undefined,
          },
          inAdministration,
        )
        .then((data) => {
          if (alive) setResult(data);
        })
        .catch((error) => {
          if (alive) {
            setResult(undefined);
            setError(reportError(error));
          }
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [search, page, pageSize, sort.field, sort.direction, filters, updated, inAdministration, refresh]);
  const apply = (next: Filters) => {
    setPage(1);
    setFilters(next);
    if (inAdministration) {
      const params = new URLSearchParams(searchParams);
      if (next.status) params.set("status", next.status); else params.delete("status");
      setSearchParams(params, { replace: true });
    }
  };
  const sortable = (field: string) => ({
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
  const groups: Array<{
    id: keyof Filters;
    label: string;
    options: SelectOption[];
  }> = [
    {
      id: "status",
      label: "Status",
      options: [
        { value: "", label: "All" },
        { value: "ACTIVE", label: "Effective" },
        ...(inAdministration
          ? [
              { value: "DISABLED", label: "Disabled" },
              { value: "DRAFT", label: "Draft" },
              { value: "PENDING_APPROVAL", label: tr("Pending Approval") },
              { value: "CANCELLED", label: tr("Closed - Cancelled") },
              { value: "OBSOLETE", label: tr("Obsoleted") },
            ]
          : []),
      ],
    },
    {
      id: "sourceCode",
      label: tr("Report Type"),
      options: [{ value: "", label: "All" }, ...(result?.sources ?? [])],
    },
    {
      id: "format",
      label: tr("Output Format"),
      options: [
        { value: "", label: "All" },
        ...["PDF", "XLSX", "CSV"].map((value) => ({ value, label: value })),
      ],
    },
    {
      id: "gmp",
      label: tr("Used for GMP Decisions"),
      options: [
        { value: "", label: "All" },
        { value: "YES", label: "Yes" },
        { value: "NO", label: "No" },
      ],
    },
    {
      id: "orientation",
      label: tr("Page Orientation"),
      options: [
        { value: "", label: "All" },
        { value: "PORTRAIT", label: "Portrait" },
        { value: "LANDSCAPE", label: "Landscape" },
      ],
    },
  ];
  /** A template opens on a page of its own: the library page, or the details page of Report Templates. */
  const detailPath = (row: ReportTemplate) =>
    inAdministration ? `${ROUTES.REPORT.TEMPLATE_MANAGEMENT}/${encodeURIComponent(row.code)}/details` : `/report/templates/${encodeURIComponent(row.code)}`;
  const edit = (row: ReportTemplate) =>
    navigate(`${ROUTES.REPORT.TEMPLATE_MANAGEMENT}/${encodeURIComponent(row.code)}`);
  const columns: DataTableColumn<ReportTemplate>[] = [
    {
      id: "no",
      header: "No.",
      cell: (_row, index) => (page - 1) * pageSize + index + 1,
    },
    {
      id: "code",
      header: tr("Report Template Number"),
      sort: sortable("code"),
      cell: (row) => (
        <button
          type="button"
          className="font-medium text-emerald-600 hover:text-emerald-700 hover:underline text-left whitespace-nowrap"
          onClick={() => navigate(detailPath(row))}
        >
          {row.code}
        </button>
      ),
    },
    {
      id: "name",
      header: tr("Report Template Name"),
      sort: sortable("displayName"),
      cell: (row) => <div className="min-w-48 whitespace-normal">{row.displayName}</div>,
    },
    {
      id: "gmp",
      header: tr("Used for GMP Decisions"),
      sort: sortable("gmpUse"),
      cell: (row) => (
        <Badge semantic={row.gmpUse ? "success" : "neutral"}>{row.gmpUse ? "GMP" : "Not GMP"}</Badge>
      ),
    },
    {
      id: "source",
      header: tr("Report Type"),
      sort: sortable("sourceCode"),
      cell: (row) =>
        tr(result?.sources?.find((source) => source.value === row.sourceCode)
          ?.label ?? readableCode(row.sourceCode)),
    },
    {
      id: "category",
      header: tr("Template Category"),
      sort: sortable("category"),
      cell: (row) => humanize(row.category),
    },
    {
      id: "revision",
      header: inAdministration ? tr("Effective Revision") : tr("Report Template Revision"),
      sort: sortable("revision"),
      cell: (row) => (row.effectiveRevision != null ? reportRevisionLabel(row.effectiveRevision) : "—"),
    },
    // The revision being written is for people who maintain templates; someone who only runs reports sees the effective revision.
    ...(inAdministration
      ? [
        {
          id: "inProgress",
          header: tr("Revision In Progress"),
          cell: (row: ReportTemplate) =>
            row.openRevision != null ? (
              <span className="whitespace-nowrap">
                {reportRevisionLabel(row.openRevision, row.openRevisionStatus ?? "DRAFT")} · {row.openRevisionStatus === "PENDING_APPROVAL" ? tr("Pending Approval") : tr("Draft")}
              </span>
            ) : (
              "—"
            ),
        },
      ]
      : []),
    {
      id: "formats",
      header: tr("Output Formats"),
      cell: (row) => row.allowedFormats.join(" · "),
    },
    {
      id: "orientation",
      header: tr("Page Orientation"),
      cell: (row) =>
        tr(row.layout?.orientation === "PORTRAIT" ? "Portrait" : "Landscape"),
    },
    {
      id: "status",
      header: "Status",
      sort: sortable("active"),
      cell: (row) => (
        <Badge semantic={row.lifecycleStatus === "ACTIVE" ? "success" : row.lifecycleStatus === "PENDING_APPROVAL" ? "warning" : "neutral"}>
          {LIFECYCLE_TEXT[row.lifecycleStatus ?? (row.active ? "ACTIVE" : "INACTIVE")]}
        </Badge>
      ),
    },
    {
      id: "updated",
      header: tr("Last Updated"),
      sort: sortable("updatedAt"),
      cell: (row) => (
        <span className="whitespace-nowrap">{date(row.updatedAt)}</span>
      ),
    },
  ];
  const remove = async () => {
    if (!deleting || saving || !reason.trim()) return;
    setSaving(true);
    setDeleteError("");
    try {
      await reportTemplatesApi.delete(
        deleting.code,
        deleting.definitionVersion,
        reason.trim(),
      );
      setDeleting(undefined);
      setPage(1);
      setRefresh((value) => value + 1);
    } catch (error) {
      setDeleteError(reportError(error));
    } finally {
      setSaving(false);
    }
  };
  const rowAction: DataTableAction<ReportTemplate> = {
                cell: (row) => (
                  <button
                    ref={getRef(row.code)}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(row.code, e);
                    }}
                    className="inline-flex items-center justify-center h-7 w-7 md:h-8 md:w-8 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
                    aria-label={tr("More actions")}
                  >
                    <MoreVertical className="h-3.5 w-3.5 md:h-4 md:w-4" />
                  </button>
                ),
  };
  const { layout, control } = useCustomColumnLayout("reportDefinitions", columns, rowAction);
  const title = inAdministration ? tr("Report Templates") : tr("Report Library");
  return (
    <div className="flex min-w-0 flex-col h-full gap-4 md:gap-6 w-full flex-1">
      <PageHeader
        title={title}
        breadcrumbItems={reportBreadcrumbs(navigate, title)}
        actions={
          inAdministration && canManage ? (
            <Button
              size="sm"
              onClick={() => navigate(`${ROUTES.REPORT.TEMPLATE_MANAGEMENT}/new`)}
            >
              <Plus className="mr-2 h-4 w-4" />
              {tr("New Report Template")}
            </Button>
          ) : undefined
        }
      />
      {error && (
        <WarningBanner variant="error"
          role="alert"
         
        >
          {error}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRefresh((value) => value + 1)}
          >
            {tr("Retry")}</Button>
        </WarningBanner>
      )}
      <ReportListToolbar
            searchPlaceholder="Search report templates..."
            search={search}
            onSearch={(value) => {
              setSearch(value);
              setPage(1);
            }}
            filters={groups.map((group) => ({
              id: group.id,
              label: group.label,
              value: filters[group.id],
              options: group.options.map((option) => ({ label: option.label, value: String(option.value) })),
              onChange: (value) => apply({ ...filters, [group.id]: value }),
            }))}
            dates={[
              {
                id: "updated",
                label: tr("Last Updated Range"),
                from: updated.from,
                to: updated.to,
                onChange: (from, to) => {
                  setPage(1);
                  setUpdated({ from, to });
                },
              },
            ]}
            hasActiveFilters={Boolean(search || updated.from || updated.to || Object.values(filters).some(Boolean))}
            onClear={() => {
              setSearch("");
              setUpdated({ from: "", to: "" });
              apply(defaults);
            }}
            customControl={control}
          >
          <div className="flex-1 flex flex-col relative">
            <DataTable
              rows={result?.data ?? []}
              columns={columns}
              getRowKey={(row) => row.code}
              isLoading={loading}
              loadingContent={
                <SectionLoading text="Loading report templates..." />
              }
              emptyState={
                <TableEmptyState
                  title={
                    error
                      ? tr("Unable to load report templates")
                      : tr("No Report Templates Found")
                  }
                  description={
                    error ||
                    (inAdministration
                      ? tr("No templates match these filters.")
                      : tr("No templates are available for your active roles and filters."))
                  }
                />
              }
              scrollerRef={drag.scrollerRef}
              scrollProps={drag.dragEvents}
              isDragging={drag.isDragging}
              columnLayout={layout}
              action={rowAction}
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
      </ReportListToolbar>
      {openTemplate && (
        <PortalDropdownMenu
          isOpen={openId !== null}
          onClose={close}
          position={position}
          minWidth={200}
        >
          <div className="py-1">
            <DropdownMenuItem
              icon={<IconInfoCircle className="h-4 w-4" />}
              onClick={() => {
                navigate(detailPath(openTemplate));
                close();
              }}
            >
              {tr("View Details")}</DropdownMenuItem>
            {!inAdministration && rowCan("createReport") && (
              <DropdownMenuItem
                icon={<FilePlus2 className="h-4 w-4" />}
                onClick={() => {
                  navigate(`/report/templates/${encodeURIComponent(openTemplate.code)}/run`);
                  close();
                }}
              >
                {tr("Create Report")}</DropdownMenuItem>
            )}
            {inAdministration && rowCan("approve") && (
              <DropdownMenuItem
                icon={<IconChecks className="h-4 w-4" />}
                onClick={() => {
                  navigate(`${ROUTES.REPORT.TEMPLATE_MANAGEMENT}/${encodeURIComponent(openTemplate.code)}/approve`, comingFrom(location.pathname));
                  close();
                }}
              >
                {tr("Approve Report Template")}</DropdownMenuItem>
            )}
            {/* Changing a template belongs to Report Templates; an effective revision is changed by Upgrade, on its details page. */}
            {inAdministration && (rowCan("edit") || rowCan("delete")) && (
              <>
                {rowCan("edit") && (
                  <DropdownMenuItem
                    icon={<IconPencilMinus className="h-4 w-4" />}
                    onClick={() => {
                      edit(openTemplate);
                      close();
                    }}
                  >
                    {tr("Edit Report Template")}
                  </DropdownMenuItem>
                )}
                {/* A GMP template is disabled, never deleted (REPORT-GMP-USE-APPROVAL-2026-10-14). */}
                {rowCan("delete") && (
                  <>
                    <div className="my-1 border-t border-slate-100" />
                    <DropdownMenuItem
                      icon={<Trash2 className="h-4 w-4" />}
                      variant="danger"
                      onClick={() => {
                        setDeleting(openTemplate);
                        setReason("");
                        setDeleteError("");
                        close();
                      }}
                    >
                      {tr("Delete Report Template")}</DropdownMenuItem>
                  </>
                )}
              </>
            )}
          </div>
        </PortalDropdownMenu>
      )}
      <FormModal
        isOpen={!!deleting}
        title={tr("Delete Report Template")}
        description={trFormat("Remove {name} from future use? Existing reports, files, versions and audit history will be preserved.", { name: deleting?.displayName ?? tr("this template") })}
        onClose={() => {
          if (!saving) setDeleting(undefined);
        }}
        onConfirm={() => void remove()}
        confirmText={tr("Delete Template")}
        confirmVariant="destructive"
        isLoading={saving}
        confirmDisabled={!reason.trim()}
        size="md"
      >
        <label className="block space-y-2 text-sm font-medium text-slate-700 capitalize">
          <span>{tr("Reason for deletion")}</span>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            required
          />
        </label>
        {deleteError && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {deleteError}
          </p>
        )}
      </FormModal>
    </div>
  );
}
