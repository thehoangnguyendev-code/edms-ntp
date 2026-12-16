import { useEffect, useMemo, useState } from "react";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useNavigate } from "react-router-dom";
import { MoreVertical } from "lucide-react";
import { IconChalkboardTeacher, IconClipboardCheck, IconChecks, IconInfoCircle, IconPencilMinus, IconPlus, IconUsersPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { DataTable, useCustomColumnLayout, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { usePermissions } from "@/hooks/usePermissions";
import { useTableRequest } from "@/hooks/useTableRequest";
import { useServerTable } from "@/hooks/useServerTable";
import { ReportListToolbar, pickerDateToIso, type ReportDateFilter, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { trainingActivitiesApi, trainingError, type TrainingActivitySummary } from "@/api/trainingActivities";
import { dictionaryApi } from "@/api/dictionary";
import { APPROVED_READY_LABEL, KIND_LABEL, KIND_REASON_LABEL, METHOD_LABEL, STATUS_COLOR, STATUS_LABEL, day, when, trainingBreadcrumbs, TRAINING_PAGES } from "@/utils/labels/trainingLabels";
import { tr } from "@/i18n";
import { WaitingTabsFrame } from "@/components/ui/tabs/WaitingTabsFrame";
import { TRAINING_UNITS, TRAINING_UNIT_LABEL } from "@/features/training-activities/shared/trainingUnits";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { TableExportButton } from "@/components/ui/table/TableExportButton";

const STATUSES = ["PLANNED", "PENDING_APPROVAL", "NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION", "COMPLETED", "CANCELLED", "RESERVED"];

/** The training activities the person may see. Search, filters, sort and paging are applied by the server. */

export function TrainingActivityListView() {
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const canOrganize = hasPermission("training.activity.organize");
  const menu = usePortalDropdown();
  const drag = useTableDragScroll();
  const [status, setStatus] = usePersistedState("training.activities.status", "");
  const [kind, setKind] = usePersistedState("training.activities.kind", "");
  const [overdue, setOverdue] = usePersistedState("training.activities.overdue", "");
  const [departmentId, setDepartmentId] = usePersistedState("training.activities.departmentId", "");
  const [method, setMethod] = usePersistedState("training.activities.method", "");
  const [unit, setUnit] = usePersistedState("training.activities.unit", "");
  const [reason, setReason] = usePersistedState("training.activities.reason", "");
  const [paper, setPaper] = usePersistedState("training.activities.paper", "");
  const [scheduledFrom, setScheduledFrom] = usePersistedState("training.activities.scheduledFrom", "");
  const [scheduledTo, setScheduledTo] = usePersistedState("training.activities.scheduledTo", "");
  const [dueFrom, setDueFrom] = usePersistedState("training.activities.dueFrom", "");
  const [dueTo, setDueTo] = usePersistedState("training.activities.dueTo", "");
  const [createdFrom, setCreatedFrom] = usePersistedState("training.activities.createdFrom", "");
  const [createdTo, setCreatedTo] = usePersistedState("training.activities.createdTo", "");
  const [departments, setDepartments] = useState<{ label: string; value: string }[]>([]);
  useEffect(() => { dictionaryApi.getDepartments().then((list) => setDepartments(list.map((d) => ({ raw: true, label: d.name, value: d.id })))).catch(() => setDepartments([])); }, []);

  const { fetcher, error } = useTableRequest(trainingActivitiesApi.list, trainingError);
  const waiting = useWaitingForMe("training-activities", () => table.setCurrentPage(1));
  const extraParams = useMemo(() => ({
    status, kind, overdue: overdue === "yes" ? true : undefined, departmentId: departmentId || undefined,
    method: method || undefined, unit: unit || undefined, kindReason: reason || undefined, onPaper: paper === "yes" ? true : paper === "no" ? false : undefined,
    scheduledFrom: pickerDateToIso(scheduledFrom) || undefined, scheduledTo: pickerDateToIso(scheduledTo) || undefined, dueFrom: pickerDateToIso(dueFrom) || undefined, dueTo: pickerDateToIso(dueTo) || undefined,
    createdFrom: pickerDateToIso(createdFrom) || undefined, createdTo: pickerDateToIso(createdTo) || undefined,
  }), [status, kind, overdue, departmentId, method, unit, reason, paper, scheduledFrom, scheduledTo, dueFrom, dueTo, createdFrom, createdTo]);
  const table = useServerTable<TrainingActivitySummary>({ persistKey: "training.activities", liveTypes: ["TRAINING"], fetcher, defaultSortBy: "createdAt", defaultSortDirection: "desc", extraParams: { ...extraParams, ...waiting.params }, initialItemsPerPage: 10 });

  const reset = (apply: () => void) => {
    apply();
    table.setCurrentPage(1);
  };
  const filters: ReportSelectFilter[] = [
    waiting.assignedFilter,
    { id: "status", label: "Status", value: status, options: [{ label: "All", value: "" }, ...STATUSES.map((s) => ({ label: STATUS_LABEL[s], value: s }))], onChange: (v) => reset(() => setStatus(v)) },
    { id: "kind", label: "Type", value: kind, options: [{ label: "All", value: "" }, ...Object.entries(KIND_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => reset(() => setKind(v)) },
    { id: "department", label: "Department", value: departmentId, options: [{ label: "All", value: "" }, ...departments], onChange: (v) => reset(() => setDepartmentId(v)) },
    { id: "reason", label: "Reason", value: reason, options: [{ label: "All", value: "" }, ...Object.entries(KIND_REASON_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => reset(() => setReason(v)) },
    { id: "method", label: "Mode", value: method, options: [{ label: "All", value: "" }, ...Object.entries(METHOD_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => reset(() => setMethod(v)) },
    { id: "unit", label: "Training Unit", value: unit, options: [{ label: "All", value: "" }, ...TRAINING_UNITS.map((u) => ({ label: TRAINING_UNIT_LABEL[u], value: u })), { label: "No training unit", value: "NONE" }], onChange: (v) => reset(() => setUnit(v)) },
    { id: "paper", label: tr("Paper training"), value: paper, options: [{ label: "All", value: "" }, { label: "On paper", value: "yes" }, { label: tr("Electronic only"), value: "no" }], onChange: (v) => reset(() => setPaper(v)) },
    { id: "overdue", label: "Overdue", value: overdue, options: [{ label: "All", value: "" }, { label: tr("Overdue only"), value: "yes" }], onChange: (v) => reset(() => setOverdue(v)) },
  ];
  const dates: ReportDateFilter[] = [
    { id: "scheduled", label: tr("Scheduled Date Range"), from: scheduledFrom, to: scheduledTo, onChange: (from, to) => reset(() => { setScheduledFrom(from); setScheduledTo(to); }) },
    { id: "due", label: tr("Due Date Range"), from: dueFrom, to: dueTo, onChange: (from, to) => reset(() => { setDueFrom(from); setDueTo(to); }) },
    { id: "created", label: tr("Created Date Range"), from: createdFrom, to: createdTo, onChange: (from, to) => reset(() => { setCreatedFrom(from); setCreatedTo(to); }) },
  ];
  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const columns: DataTableColumn<TrainingActivitySummary>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1 },
    {
      id: "number",
      header: tr("Training Number"),
      sort: sorted("trainingNumber"),
      cell: (r) => (
        <button type="button" className="text-left font-medium text-emerald-600 hover:underline" onClick={() => navigate(`/training-management/activities/${r.id}`)}>
          {r.trainingNumber}
        </button>
      ),
    },
    { id: "topics", header: tr("Training Topic"), sort: sorted("topics"), cell: (r) => <div className="max-w-80 whitespace-normal">{r.topics ?? "—"}</div> },
    { id: "trainer", header: "Trainer", sort: sorted("trainers"), cell: (r) => <div className="max-w-60 whitespace-normal">{r.trainers ?? r.trainingUnitName ?? "—"}</div> },
    { id: "method", header: "Mode", sort: sorted("methods"), cell: (r) => (r.methods ? r.methods.split(",").map((m) => METHOD_LABEL[m] ?? m).join(", ") + (r.onPaper ? " (paper)" : "") : "—") },
    { id: "scheduled", header: "Scheduled", sort: sorted("scheduledOn"), cell: (r) => (r.scheduledFrom ? (r.scheduledTo && r.scheduledTo !== r.scheduledFrom ? `${day(r.scheduledFrom)} – ${day(r.scheduledTo)}` : day(r.scheduledFrom)) : "—") },
    { id: "kind", header: "Type", sort: sorted("kind"), cell: (r) => KIND_LABEL[r.kind] ?? r.kind },
    { id: "reason", header: "Reason", sort: sorted("kindReason"), cell: (r) => (r.kindReason ? KIND_REASON_LABEL[r.kindReason] ?? r.kindReason : "—") },
    { id: "status", header: "Status", sort: sorted("status"), cell: (r) => <Badge color={STATUS_COLOR[r.status] ?? "slate"}>{r.status === "PENDING_APPROVAL" && r.contentApproved ? tr(APPROVED_READY_LABEL) : STATUS_LABEL[r.status] ?? r.status}</Badge> },
    { id: "document", header: "Document", sort: sorted("documentNumber"), cell: (r) => (r.documentLabel ?? "—") },
    { id: "department", header: "Department", sort: sorted("departmentName"), cell: (r) => r.departmentName },
    { id: "sessions", header: tr("Sessions"), sort: sorted("sessionCount"), cell: (r) => r.sessionCount ?? 0 },
    { id: "people", header: "People", sort: sorted("participantCount"), cell: (r) => r.participantCount },
    { id: "attended", header: "Attended", sort: sorted("attendedCount"), cell: (r) => (r.participantCount ? `${r.attendedCount ?? 0} / ${r.participantCount}` : "—") },
    { id: "passed", header: "Qualified", sort: sorted("passedCount"), cell: (r) => (r.participantCount ? `${r.passedCount ?? 0} / ${r.participantCount}` : "—") },
    { id: "due", header: "Due", sort: sorted("dueDate"), cell: (r) => day(r.dueDate) },
    { id: "createdBy", header: "Opened By", sort: sorted("createdByName"), cell: (r) => r.createdByName ?? "—" },
    { id: "createdAt", header: "Created", sort: sorted("createdAt"), cell: (r) => when(r.createdAt) },
  ];
  const action = {
    cell: (r: TrainingActivitySummary) => (
      <button
        type="button"
        ref={menu.getRef(r.id)}
        aria-label={tr("More actions")}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 md:h-8 md:w-8"
        onClick={(event) => menu.toggle(r.id, event)}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
    ),
  };
  const { layout, control } = useCustomColumnLayout("training.activities.list", columns, action);
  const actionRow = table.items.find((row) => row.id === menu.openId);

  return (
    <div className="flex h-full w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
      <PageHeader
        title={TRAINING_PAGES.activities.title}
        breadcrumbItems={trainingBreadcrumbs(navigate, "activities")}
        actions={<><TableExportButton dataset="training-activities" title={TRAINING_PAGES.activities.title} totalRecords={table.totalItems} params={table.listParams} />{canOrganize ? (
            <Button size="sm" variant="default" onClick={() => navigate("/training-management/activities/new")}>
              <IconPlus className="mr-2 h-4 w-4" />
              {tr("New Training Activity")}
            </Button>
          ) : undefined}</>}
      />
      {error && table.items.length > 0 && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <WaitingTabsFrame waiting={waiting} allLabel={tr("All Training Activities")} ariaLabel={tr("Training Activities")} idPrefix="activities">
      <ReportListToolbar
        framed={false}
        searchPlaceholder={tr("Search number, Training Topic, trainer, document, creator…")}
        search={table.searchQuery}
        onSearch={(value) => {
          table.setSearchQuery(value);
          table.setCurrentPage(1);
        }}
        filters={filters}
        dates={dates}
        hasActiveFilters={Boolean(status || kind || overdue || departmentId || method || unit || reason || paper || scheduledFrom || scheduledTo || dueFrom || dueTo || createdFrom || createdTo || table.searchQuery)}
        onClear={() => {
          setStatus("");
          setKind("");
          setOverdue("");
          setDepartmentId("");
          setMethod("");
          setUnit("");
          setReason("");
          setPaper("");
          setScheduledFrom("");
          setScheduledTo("");
          setDueFrom("");
          setDueTo("");
          setCreatedFrom("");
          setCreatedTo("");
          table.setCurrentPage(1);
        }}
        customControl={control}
      >
        <DataTable
          rows={table.items}
          getRowKey={(r) => r.id}
          isLoading={table.isLoading}

          emptyState={
            error ? (
              <TableEmptyState
                role="alert"
                title={tr("Unable to load training activities")}
                description={error}
                action={<Button size="sm" variant="outline" onClick={table.reload}>{tr("Retry")}</Button>}
              />
            ) : (
              <TableEmptyState title={tr("No Training Activities Found")} description={tr("Training activities will appear here. Try changing your search or filters.")} />
            )
          }
          scrollerRef={drag.scrollerRef}
          scrollProps={drag.dragEvents}
          isDragging={drag.isDragging}
          columns={columns}
          columnLayout={layout}
          action={action}
          pagination={
            table.totalItems > 0 ? (
              <TablePagination
                currentPage={table.currentPage}
                totalPages={table.totalPages}
                totalItems={table.totalItems}
                itemsPerPage={table.itemsPerPage}
                onPageChange={table.setCurrentPage}
                onItemsPerPageChange={table.setItemsPerPage}
              />
            ) : undefined
          }
        />
      </ReportListToolbar>
      </WaitingTabsFrame>
      <PortalDropdownMenu isOpen={!!actionRow} onClose={menu.close} position={menu.position} minWidth={240}>
        {actionRow && (
          <div className="py-1">
            {[
              { show: true, icon: <IconInfoCircle className="h-4 w-4" />, label: tr("View Details"), to: `/training-management/activities/${actionRow.id}` },
              { show: actionRow.actions?.edit, icon: <IconPencilMinus className="h-4 w-4" />, label: tr("Edit Training Activity"), to: `/training-management/activities/${actionRow.id}/edit` },
              { show: actionRow.actions?.prepare, icon: <IconClipboardCheck className="h-4 w-4" />, label: tr("Prepare Training"), to: `/training-management/activities/${actionRow.id}/prepare` },
              { show: actionRow.actions?.conduct, icon: <IconChalkboardTeacher className="h-4 w-4" />, label: tr("Conduct Training"), to: `/training-management/activities/${actionRow.id}/conduct` },
              { show: actionRow.actions?.approve, icon: <IconChecks className="h-4 w-4" />, label: tr("Approve Training Content"), to: `/training-management/activities/${actionRow.id}/approve` },
              { show: actionRow.actions?.confirm, icon: <IconChecks className="h-4 w-4" />, label: tr("Confirm Training Completion"), to: `/training-management/activities/${actionRow.id}/confirm` },
              { show: actionRow.actions?.supplementary, icon: <IconUsersPlus className="h-4 w-4" />, label: tr("Supplementary Training"), to: `/training-management/activities/${actionRow.id}`, state: { openSupplementary: true } },
            ].filter((item) => item.show).map((item) => (
              <DropdownMenuItem key={item.label} icon={item.icon} onClick={() => { navigate(item.to, item.state ? { state: item.state } : undefined); menu.close(); }}>
                {item.label}
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </PortalDropdownMenu>

    </div>
  );
}
