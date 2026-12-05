import { useCallback, useMemo, useState } from "react";
import { usePersistedState } from "@/hooks/usePersistedState";
import { Badge } from "@/components/ui/badge/Badge";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { useServerTable } from "@/hooks/useServerTable";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { trainingRecordDeliveriesApi, trainingError, type TrainingRecordDelivery } from "@/api/trainingActivities";
import { statusColor } from "@/components/ui/badge/statusColors";
import { localized } from "@/utils/labels/trainingLabels";
import { tr } from "@/i18n";

const KIND_LABEL: Record<string, string> = localized({ PRINTED: "Printed", EMAILED: "E-mailed" });

/**
 * What was printed or e-mailed of the personal training records (SOP.0003 5.3.10): the yearly print QA keeps, and each changed record sent to the head of the unit.
 * Read-only; only the people of the departments the user may see. Search, filters, sorting and pages are done by the server.
 */
export function ExportsDeliveriesTab() {
  const [kind, setKind] = usePersistedState("training.exports.deliveries.kind", "");
  const [year, setYear] = usePersistedState("training.exports.deliveries.year", "");
  const [error, setError] = useState("");
  const fetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingRecordDeliveriesApi.list(params).catch((e) => { setError(trainingError(e)); throw e; }), []);
  const extra = useMemo(() => ({ kind: kind || undefined, year: year || undefined }), [kind, year]);
  const table = useServerTable<TrainingRecordDelivery>({ persistKey: "training.exports.deliveries", liveTypes: ["TRAINING"], fetcher, defaultSortBy: "doneAt", defaultSortDirection: "desc", extraParams: extra, initialItemsPerPage: 10, syncToUrl: false });
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const columns: DataTableColumn<TrainingRecordDelivery>[] = [
    { id: "rowNo", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    { id: "person", header: tr("Person"), sort: sorted("person"), cell: (r) => r.personName },
    { id: "employeeCode", header: tr("Employee Code"), cell: (r) => r.employeeCode || "—" },
    { id: "department", header: "Department", sort: sorted("department"), cell: (r) => r.department || "—" },
    { id: "kind", header: tr("Kind"), sort: sorted("kind"), cell: (r) => <Badge color={statusColor(r.kind)}>{KIND_LABEL[r.kind]}</Badge> },
    { id: "year", header: tr("Year"), sort: sorted("year"), cell: (r) => r.recordYear ?? "—" },
    { id: "recordsThrough", header: tr("Records Through"), sort: sorted("recordsThrough"), cell: (r) => r.recordsThrough || "—" },
    { id: "sentTo", header: tr("Sent To"), sort: sorted("sentTo"), cell: (r) => r.sentToName || "—" },
    { id: "doneBy", header: tr("Done By"), cell: (r) => r.doneByName || "—" },
    { id: "doneAt", header: tr("Done On"), sort: sorted("doneAt"), cell: (r) => r.doneAt },
    { id: "note", header: tr("Note"), cell: (r) => <div className="max-w-60 whitespace-normal">{r.note || "—"}</div> },
  ];
  const { layout, control } = useCustomColumnLayout("training.record.export.deliveries", columns);
  const years = Array.from({ length: 8 }, (_x, i) => String(new Date().getFullYear() - i));
  const filters: ReportSelectFilter[] = [
    { id: "kind", label: tr("Kind"), value: kind, options: [{ label: "All", value: "" }, ...Object.entries(KIND_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => { setKind(v); table.setCurrentPage(1); } },
    { id: "year", label: tr("Year"), value: year, options: [{ label: "All", value: "" }, ...years.map((y) => ({ label: y, value: y }))], onChange: (v) => { setYear(v); table.setCurrentPage(1); } },
  ];

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <ReportListToolbar searchPlaceholder={tr("Search person, employee code, department or recipient…")} search={table.searchQuery} onSearch={(v) => { table.setSearchQuery(v); table.setCurrentPage(1); }}
        filters={filters} hasActiveFilters={Boolean(kind || year || table.searchQuery)}
        onClear={() => { setKind(""); setYear(""); table.setCurrentPage(1); }} customControl={control} framed={false} flush>
        <DataTable rows={table.items} getRowKey={(r) => r.id} isLoading={table.isLoading} columns={columns} columnLayout={layout}
          emptyState={<TableEmptyState title={tr("No Deliveries")} description={tr("Prints of the personal training records and the records e-mailed to the heads of the units are listed here.")} />}
          pagination={table.totalItems > 0 ? <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} /> : undefined} />
      </ReportListToolbar>
    </div>
  );
}
