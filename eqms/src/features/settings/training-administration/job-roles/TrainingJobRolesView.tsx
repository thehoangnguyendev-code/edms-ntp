import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconEye, IconInfoCircle, IconPencilMinus, IconPlus, IconToggleLeft, IconToggleRight } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { trainingAdministrationBase } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { Button } from "@/components/ui/button/Button";
import { FormModal } from "@/components/ui/modal/FormModal";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { useToast } from "@/components/ui/toast/Toast";
import { useServerTable } from "@/hooks/useServerTable";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { usePermissions } from "@/hooks/usePermissions";
import { dictionaryApi } from "@/api/dictionary";
import { trainingError, trainingJobRoleApi, type TrainingJobRole } from "@/api/trainingActivities";
import { useTrainingRowMenu } from "@/components/training/useTrainingRowMenu";
import { useDepartmentOptions } from "@/hooks/listFilters";
import { ROUTES } from "@/config/routes";

import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { tr, trFormat } from "@/i18n";
const STATUS_OPTIONS = [{ label: "All", value: "" }, { label: "Active", value: "Active" }, { label: "Inactive", value: "Inactive" }];

/**
 * The Work Positions of Training (SOP.0003 5.2 and 5.3.8): the duties under a department ("QC - Microbiology"), each under the title (Position of the Dictionaries) that the people have.
 * The training matrix has one column for each Work Position, and a job assignment (APD.0024) gives a Work Position to a person after the training the matrix requires for it. The list is searched,
 * filtered, sorted and paged by the server.
 */
export function TrainingJobRolesView() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("training.admin.manage");
  const departments = useDepartmentOptions();
  const [titles, setTitles] = useState<{ label: string; value: string }[]>([]);
  const [status, setStatus] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [titlePositionId, setTitlePositionId] = useState("");
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState<TrainingJobRole>();
  const [needs, setNeeds] = useState<Awaited<ReturnType<typeof trainingJobRoleApi.requirements>>>();
  useEffect(() => {
    setNeeds(undefined);
    if (viewing) trainingJobRoleApi.requirements(viewing.id).then(setNeeds).catch(() => setNeeds({ items: [] }));
  }, [viewing]);
  useEffect(() => { dictionaryApi.getPositions().then((list) => setTitles(list.map((p) => ({ raw: true, label: p.name, value: p.id })))).catch(() => setTitles([])); }, []);

  const fetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingJobRoleApi.list(params).catch((e) => { setError(trainingError(e)); throw e; }), []);
  const extra = useMemo(() => ({ status: status || undefined, departmentId: departmentId || undefined, titlePositionId: titlePositionId || undefined }), [status, departmentId, titlePositionId]);
  const table = useServerTable<TrainingJobRole>({ persistKey: "training.job.roles", fetcher, defaultSortBy: "name", extraParams: extra, initialItemsPerPage: 10, syncToUrl: false });
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });
  const reset = () => table.setCurrentPage(1);

  const edit = (r: TrainingJobRole) => navigate(ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLE_EDIT(r.id));
  const rowMenu = useTrainingRowMenu(table.items, (r) => [
    { label: tr("View Details"), icon: <IconInfoCircle className="h-4 w-4" />, onClick: () => setViewing(r) },
    ...(canManage ? [{ label: tr("Edit Work Position"), icon: <IconPencilMinus className="h-4 w-4" />, onClick: () => edit(r) }] : []),
    ...(canManage && r.active ? [{ label: tr("Deactivate Work Position"), icon: <IconToggleLeft className="h-4 w-4" />, onClick: () => void toggle(r, false) }] : []),
    ...(canManage && !r.active ? [{ label: tr("Activate Work Position"), icon: <IconToggleRight className="h-4 w-4" />, onClick: () => void toggle(r, true) }] : []),
  ]);
  const toggle = async (r: TrainingJobRole, active: boolean) => {
    try {
      await trainingJobRoleApi.save(r.id, { name: r.name, titlePositionId: r.titlePositionId ?? null, description: r.description ?? undefined, jurisdiction: r.jurisdiction ?? undefined, active, version: r.version });
      showToast({ type: "success", title: active ? tr("Work Position activated") : tr("Work Position deactivated"), message: active ? trFormat("Work Position \"{name}\" can now be assigned.", { name: r.name }) : trFormat("Work Position \"{name}\" can no longer be assigned.", { name: r.name }) });
      table.reload();
    } catch (e) {
      showToast({ type: "error", title: tr("Position not changed"), message: trainingError(e) });
    }
  };
  const columns: DataTableColumn<TrainingJobRole>[] = [
    { id: "rowNo", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "code", header: tr("Work Position Code"), sort: sorted("code"), cell: (r) => r.code },
    { id: "name", header: tr("Work Position"), sort: sorted("name"), cell: (r) => <div className="max-w-80 whitespace-normal font-medium text-slate-900">{r.name}</div> },
    { id: "department", header: "Department", sort: sorted("department"), cell: (r) => r.departmentName },
    { id: "title", header: "Job Title", sort: sorted("title"), cell: (r) => r.titlePositionName ?? "—" },
    { id: "holders", header: tr("People Holding It"), cell: (r) => r.holders },
    { id: "topics", header: tr("Training Topics in the Effective Matrix"), cell: (r) => r.effectiveTopics },
    { id: "status", header: "Status", sort: sorted("active"), cell: (r) => <Badge color={flagColor(r.active)}>{r.active ? "Active" : "Inactive"}</Badge> },
  ];
  const { layout, control } = useCustomColumnLayout("training.job.roles", columns, rowMenu.action);
  const filters: ReportSelectFilter[] = [
    { id: "status", label: "Status", value: status, options: STATUS_OPTIONS, onChange: (v) => { setStatus(v); reset(); } },
    { id: "department", label: "Department", value: departmentId, options: [{ label: "All", value: "" }, ...departments], onChange: (v) => { setDepartmentId(v); reset(); } },
    { id: "title", label: "Job Title", value: titlePositionId, options: [{ label: "All", value: "" }, ...titles], onChange: (v) => { setTitlePositionId(v); reset(); } },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader title={tr("Work Positions")} breadcrumbItems={[...trainingAdministrationBase(navigate), { label: tr("Work Positions"), isActive: true }]}
        actions={canManage ? <Button size="sm" onClick={() => navigate(ROUTES.SETTINGS.TRAINING_ADMINISTRATION.JOB_ROLE_NEW)}><IconPlus className="mr-2 h-4 w-4" />{tr("New Work Position")}</Button> : undefined} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <ReportListToolbar searchPlaceholder={tr("Search code, name, department or job title…")} search={table.searchQuery} onSearch={(v) => { table.setSearchQuery(v); reset(); }}
        filters={filters} dates={[]} hasActiveFilters={Boolean(status || departmentId || titlePositionId || table.searchQuery)}
        onClear={() => { setStatus(""); setDepartmentId(""); setTitlePositionId(""); table.setSearchQuery(""); reset(); }} customControl={control}>
        <DataTable rows={table.items} getRowKey={(r) => r.id} isLoading={table.isLoading} columns={columns} columnLayout={layout} action={rowMenu.action}
          emptyState={<TableEmptyState title={tr("No Work Positions")} description={tr("Try changing your search or filter.")} />}
          pagination={table.totalItems > 0 ? <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} /> : undefined} />
      </ReportListToolbar>
      {rowMenu.node}

      <FormModal isOpen={!!viewing} onClose={() => setViewing(undefined)} onConfirm={() => setViewing(undefined)} title={tr("Work Position Details")} confirmText="Close" size="xl">
        {viewing && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{viewing.code}</p>
                <h3 className="text-lg font-semibold text-slate-900">{viewing.name}</h3>
              </div>
              <Badge color={flagColor(viewing.active)}>{tr(viewing.active ? "Active" : "Inactive")}</Badge>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-4">
              {[["Department", viewing.departmentName], ["Job Title", viewing.titlePositionName ?? "—"], ["People Holding It", String(viewing.holders)], ["Training Topics in the Effective Matrix", String(viewing.effectiveTopics)]].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-slate-500">{tr(label)}</dt>
                  <dd className="mt-0.5 wrap-break-words text-sm font-medium text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-xl border border-slate-200 p-4">
                <h4 className="text-sm font-semibold text-slate-900">{tr("Description of the Work Position")}</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{viewing.description || "—"}</p>
              </section>
              <section className="rounded-xl border border-slate-200 p-4">
                <h4 className="text-sm font-semibold text-slate-900">{tr("Jurisdiction")}</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{viewing.jurisdiction || "—"}</p>
              </section>
            </div>

            <section className="rounded-xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{tr("Training required before the Work Position is given")}</h4>
                  <p className="text-xs text-slate-500">{needs?.matrixCode ? `From the effective training matrix ${needs.matrixCode}, version ${needs.versionNo}.` : "From the effective training matrix of the department."}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {needs?.effectiveVersionId && <Button size="sm" variant="outline-emerald" onClick={() => navigate(`/training-management/matrix/${needs.effectiveVersionId}`)}>{tr("Open the Effective Matrix")}</Button>}
                  {needs?.draftVersionId && <Button size="sm" variant="outline-emerald" onClick={() => navigate(`/training-management/matrix/${needs.draftVersionId}`)}>{tr("Open the Version in Preparation")}</Button>}
                </div>
              </div>
              {!needs ? (
                <p className="px-4 py-6 text-sm text-slate-500">{tr("Loading…")}</p>
              ) : !needs.effectiveVersionId ? (
                <p className="px-4 py-6 text-sm text-amber-700">{tr("The department has no effective matrix.")}</p>
              ) : needs.items.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">{tr("The matrix requires no training for this Work Position yet.")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <TableMarkup.Root className="w-full border-collapse text-sm">
                    <TableMarkup.Head>
                      <TableMarkup.Row className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                        <TableMarkup.HeaderCell className="px-4 py-2 font-medium">{tr("No.")}</TableMarkup.HeaderCell>
                        <TableMarkup.HeaderCell className="px-4 py-2 font-medium">{tr("Code")}</TableMarkup.HeaderCell>
                        <TableMarkup.HeaderCell className="px-4 py-2 font-medium">{tr("Training")}</TableMarkup.HeaderCell>
                        <TableMarkup.HeaderCell className="px-4 py-2 font-medium">{tr("Group")}</TableMarkup.HeaderCell>
                        <TableMarkup.HeaderCell className="px-4 py-2 font-medium">{tr("Every Year")}</TableMarkup.HeaderCell>
                      </TableMarkup.Row>
                    </TableMarkup.Head>
                    <TableMarkup.Body className="divide-y divide-slate-100">
                      {needs.items.map((i, k) => (
                        <TableMarkup.Row key={i.rowNo} className="align-top">
                          <TableMarkup.Cell className="px-4 py-2 text-slate-500">{k + 1}</TableMarkup.Cell>
                          <TableMarkup.Cell className="whitespace-nowrap px-4 py-2 text-slate-700">{i.code ?? "—"}</TableMarkup.Cell>
                          <TableMarkup.Cell className="px-4 py-2 font-medium text-slate-900">{i.title}</TableMarkup.Cell>
                          <TableMarkup.Cell className="px-4 py-2"><Badge color={i.rowGroup === "FACTORY_GENERAL" ? "blue" : i.rowGroup === "DEPARTMENT_GENERAL" ? "amber" : "emerald"}>{i.rowGroup === "FACTORY_GENERAL" ? "Factory" : i.rowGroup === "DEPARTMENT_GENERAL" ? "Department" : "SOP"}</Badge></TableMarkup.Cell>
                          <TableMarkup.Cell className="px-4 py-2">{i.annualRequired ? "Yes" : "No"}</TableMarkup.Cell>
                        </TableMarkup.Row>
                      ))}
                    </TableMarkup.Body>
                  </TableMarkup.Root>
                </div>
              )}
              <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{tr("This list is written in the training matrix of the department (each column is a Work Position) and changes with a new, approved version of it.")}</p>
            </section>
          </div>
        )}
      </FormModal>
    </div>
  );
}
