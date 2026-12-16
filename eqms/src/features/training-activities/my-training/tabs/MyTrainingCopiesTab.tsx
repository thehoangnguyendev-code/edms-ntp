import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { resettingDates, useDateRange, useDepartmentNameOptions } from "@/hooks/listFilters";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useServerTable } from "@/hooks/useServerTable";
import { withPageRecovery } from "@/hooks/useTableRequest";
import { useToast } from "@/components/ui/toast/Toast";
import { trainingCopyApi, trainingError, type TrainingMyCopy } from "@/api/trainingActivities";
import { formatDateTime } from "@/utils/format";
import { tr } from "@/i18n";

const TYPE_LABEL = { TRAINING_REQUIREMENT: "Training Requirement", TRAINING_JOB_ASSIGNMENT: "Job Assignment" } as const;

/** The copies sent to the department of the person. The person confirms each one when it arrives. Search, filters, sort and paging are done by the server. */
export function MyTrainingCopiesTab() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [objectType, setObjectType] = usePersistedState("training.my.copies.type", "");
  const [state, setState] = usePersistedState("training.my.copies.state", "");
  const [fromDepartment, setFromDepartment] = usePersistedState("training.my.copies.fromDepartment", "");
  const departments = useDepartmentNameOptions();
  const sentRange = useDateRange("training.my.copies.sentRange", "Sent Date Range");
  const receivedRange = useDateRange("training.my.copies.receivedRange", "Received Date Range");
  const fetchCopies = useMemo(() => withPageRecovery(trainingCopyApi.mine), []);
  const extraParams = useMemo(() => ({
    objectType: objectType || undefined, state: state || undefined, fromDepartment: fromDepartment || undefined,
    ...sentRange.params("sentFrom", "sentTo"), ...receivedRange.params("receivedFrom", "receivedTo"),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [objectType, state, fromDepartment, sentRange.from, sentRange.to, receivedRange.from, receivedRange.to]);
  // Sorted, paged, filtered and limited to the kinds of copy the person may read by the server.
  const table = useServerTable<TrainingMyCopy>({ persistKey: "training.my.copies", liveTypes: ["TRAINING"], fetcher: fetchCopies, defaultSortBy: "sent", defaultSortDirection: "desc", extraParams, initialItemsPerPage: 10, syncToUrl: false });
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const receive = async (row: TrainingMyCopy) => {
    setBusy(true);
    try {
      await trainingCopyApi.receive(row.id);
      table.reload();
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
    } finally {
      setBusy(false);
    }
  };
  const columns: DataTableColumn<TrainingMyCopy>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "type", header: "Type", sort: sorted("type"), cell: (r) => tr(TYPE_LABEL[r.objectType]) },
    {
      id: "name",
      header: "Reference",
      sort: sorted("reference"),
      cell: (r) => <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(r.objectType === "TRAINING_REQUIREMENT" ? `/training-management/requirements/${r.objectId}` : `/training-management/job-assignments/${r.objectId}`)}>{r.objectName}</button>,
    },
    { id: "from", header: tr("From department"), sort: sorted("fromDepartment"), cell: (r) => r.fromDepartment ?? "—" },
    { id: "sentBy", header: tr("Sent By"), sort: sorted("sentBy"), cell: (r) => r.sentByName },
    { id: "sent", header: tr("Sent On"), sort: sorted("sent"), cell: (r) => formatDateTime(r.sentAt) },
    { id: "note", header: "Note", sort: sorted("note"), cell: (r) => <div className="max-w-64 whitespace-normal text-xs text-slate-600">{r.note ?? "—"}</div> },
    {
      id: "state",
      header: "Status",
      sort: sorted("state"),
      cell: (r) => (r.receivedAt
        ? <Badge color="emerald">{tr("Received")}</Badge>
        : <Badge color="amber">{tr("Not received")}</Badge>),
    },
    { id: "receivedBy", header: tr("Received By"), sort: sorted("receivedBy"), cell: (r) => r.receivedByName ?? "—" },
    { id: "received", header: tr("Received On"), sort: sorted("received"), cell: (r) => (r.receivedAt ? formatDateTime(r.receivedAt) : "—") },
  ];
  const action: DataTableAction<TrainingMyCopy> = {
    header: "Action",
    cell: (r) => r.receivedAt ? null : (
      <Button size="sm" variant="outline-emerald" disabled={busy} onClick={() => void receive(r)}>{tr("Confirm received")}</Button>
    ),
  };
  const { layout, control } = useCustomColumnLayout("training.my.copies", columns, action);
  const select = (set: (value: string) => void) => (value: string) => { set(value); table.setCurrentPage(1); };
  const filters: ReportSelectFilter[] = [
    { id: "type", label: tr("Type"), value: objectType, options: [{ label: tr("All"), value: "" }, ...Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label: tr(label) }))], onChange: select(setObjectType) },
    { id: "state", label: tr("Status"), value: state, options: [{ label: tr("All"), value: "" }, { label: tr("Not received"), value: "PENDING" }, { label: tr("Received"), value: "RECEIVED" }], onChange: select(setState) },
    { id: "fromDepartment", label: tr("From department"), value: fromDepartment, options: [{ label: tr("All"), value: "" }, ...departments], onChange: select(setFromDepartment) },
  ];

  return (
    <ReportListToolbar
      searchPlaceholder={tr("Search reference, department, person or note…")}
      search={table.searchQuery}
      onSearch={(value) => { table.setSearchQuery(value); table.setCurrentPage(1); }}
      filters={filters}
      dates={resettingDates([sentRange.filter, receivedRange.filter], () => table.setCurrentPage(1))}
      hasActiveFilters={Boolean(objectType || state || fromDepartment || sentRange.isSet || receivedRange.isSet || table.searchQuery)}
      onClear={() => { setObjectType(""); setState(""); setFromDepartment(""); sentRange.clear(); receivedRange.clear(); table.setSearchQuery(""); table.setCurrentPage(1); }}
      customControl={control}
      framed={false}
      flush
    >
      <DataTable rows={table.items} getRowKey={(r) => r.id} columns={columns} columnLayout={layout} action={action} isLoading={table.isLoading} pagination={<TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} />} emptyState={<TableEmptyState title={tr("No copy")} description={tr("Copies of requirements and job assignments sent to your department appear here.")} />} />
    </ReportListToolbar>
  );
}
