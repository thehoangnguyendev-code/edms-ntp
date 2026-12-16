import { useEffect, useMemo, useState } from "react";
import { useViewState } from "@/hooks/useViewState";
import { useAuth } from "@/contexts/AuthContext";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { usePersistedState } from "@/hooks/usePersistedState";
import { resettingDates, useDateRange, useDepartmentOptions } from "@/hooks/listFilters";
import { useNavigate } from "react-router-dom";
import { MoreVertical } from "lucide-react";
import {
  IconCheck,
  IconChecks,
  IconFileTypeDocx,
  IconFileTypePdf,
  IconFlagSpark,
  IconInfoCircle,
  IconPencilMinus,
  IconPlus,
  IconPrinter,
  IconStar,
  IconTag,
} from "@tabler/icons-react";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { FormModal } from "@/components/ui/modal/FormModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { Input } from "@/components/training/trainingFields";
import { Select } from "@/components/ui/select/Select";
import { MandatoryTopicsDialog } from "./MandatoryTopicsDialog";
import {
  DataTable,
  useCustomColumnLayout,
  type DataTableColumn,
} from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { useTableRequest } from "@/hooks/useTableRequest";
import { useServerTable } from "@/hooks/useServerTable";
import {
  ReportListToolbar,
  type ReportSelectFilter,
} from "@/components/table/ReportListToolbar";
import {
  trainingError,
  trainingFormsApi,
  trainingRequirementsApi, type TrainingReviewMonth,
  type TrainingFormFormat,
  type TrainingRequirementSummary,
} from "@/api/trainingActivities";
import {
  day,
  localized,
  saveBlob,
  trainingBreadcrumbs,
  TRAINING_PAGES,
  when,
} from "@/utils/labels/trainingLabels";
import { tr, trFormat } from "@/i18n";
import { statusColors } from "@/components/ui/badge/statusColors";
import type { BadgeColor } from "@/components/ui/badge/Badge";

export const REQUIREMENT_STATUS_LABEL: Record<string, string> = localized({
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending Review",
  PENDING_APPROVAL: "Pending Approval",
  EFFECTIVE: "Effective",
});
export const REQUIREMENT_STATUS_COLOR = statusColors("DRAFT", "PENDING_REVIEW", "PENDING_APPROVAL", "EFFECTIVE") as Record<string, BadgeColor>;
const KIND_LABEL: Record<string, string> = {
  ANNUAL: "Annual training",
  SOP_PERIODIC: "Periodic SOP training",
};

/** Training requirements (APD.0118): the plan of the trainings of a year, submitted and approved with signatures. */
export function TrainingRequirementListView() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermission } = usePermissions();
  const canPrepare = hasPermission("training.requirement.prepare");
  const [status, setStatus] = usePersistedState("training.requirements.status", "");
  const [kindFilter, setKindFilter] = usePersistedState("training.requirements.kind", "");
  const [departmentId, setDepartmentId] = usePersistedState("training.requirements.departmentId", "");
  const [yearFilter, setYearFilter] = usePersistedState("training.requirements.year", "");
  const departments = useDepartmentOptions();
  const dueRange = useDateRange("training.requirements.due", "Due Date Range");
  const createdRange = useDateRange("training.requirements.created", "Created Date Range");
  const [monthsError, setError] = useState("");
  const [creating, setCreating] = useState(false);
  // the annual requirement is prepared in one year for the next
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [kind, setKind] = useState("ANNUAL");
  const [mandatory, setMandatory] = useState(false);
  const [reviewDone, setReviewDone] = useState("");
  // the months that have reviewed SOPs waiting; the value of an option is the day of the last review of the month
  const [reviewMonths, setReviewMonths] = useState<TrainingReviewMonth[]>([]);
  useEffect(() => {
    if (!creating || kind !== "SOP_PERIODIC") return;
    setReviewDone("");
    let active = true;
    trainingRequirementsApi.reviewMonths().then((months) => {
      if (!active) return;
      setReviewMonths(months);
      setError("");
    }).catch((e) => { if (active) setError(trainingError(e)); });
    return () => { active = false; };
  }, [creating, kind]);
  const [busy, setBusy] = useState(false);
  const menu = usePortalDropdown();

  const { fetcher, error: listError } = useTableRequest(trainingRequirementsApi.list, trainingError);
  const error = listError || monthsError;
  const { user } = useAuth() as { user?: { id?: string; fullName?: string } };
  const me = user?.id ?? "";
  const [tab, setTab] = useViewState<"all" | "mine" | "review" | "approve">("TrainingRequirementListView.tab", "all");
  // what waits for the person: a step to sign, or a requirement of theirs that was rejected; the number is the one of the menu
  const { count: waitingCount } = useWaitingForMe("training-requirements", () => undefined);
  // On a Pending tab the filter of that step starts with the signed-in person; choosing another person, or All, replaces it until the tab changes.
  const [pickedReviewer, setPickedReviewer] = useState<string>();
  const [pickedApprover, setPickedApprover] = useState<string>();
  const reviewerId = pickedReviewer ?? (tab === "review" ? me : "");
  const approverId = pickedApprover ?? (tab === "approve" ? me : "");
  const tabStatus = tab === "review" ? "PENDING_REVIEW" : tab === "approve" ? "PENDING_APPROVAL" : "";
  const [people, setPeople] = useState<Awaited<ReturnType<typeof trainingRequirementsApi.listPeople>>>();
  const extra = useMemo(() => ({
    waitingForMe: tab === "mine" || undefined, status: (tabStatus || status) || undefined, reviewerId: reviewerId || undefined, approverId: approverId || undefined, kind: kindFilter || undefined, departmentId: departmentId || undefined, year: yearFilter || undefined,
    ...dueRange.params("dueFrom", "dueTo"), ...createdRange.params("createdFrom", "createdTo"),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tab, tabStatus, status, reviewerId, approverId, kindFilter, departmentId, yearFilter, dueRange.from, dueRange.to, createdRange.from, createdRange.to]);
  const table = useServerTable<TrainingRequirementSummary>({ persistKey: "training.requirements", liveTypes: ["TRAINING"],
    fetcher,
    defaultSortBy: "year",
    defaultSortDirection: "desc",
    extraParams: extra,
    initialItemsPerPage: 10,
  });

  useEffect(() => {
    trainingRequirementsApi.listPeople().then(setPeople).catch(() => setPeople(undefined));
  }, [table.items]);
  const changeTab = (next: string) => {
    setTab(next as "all" | "mine" | "review" | "approve");
    setPickedReviewer(undefined);
    setPickedApprover(undefined);
    table.setCurrentPage(1);
  };
  const personOptions = (list: { id: string; name: string }[] | undefined) => {
    const options = (list ?? []).map((p) => ({ label: p.name, value: p.id }));
    // the signed-in person is offered even before anything names them, so the filter shows a name and never an id
    if (me && !options.some((o) => o.value === me)) options.push({ label: user?.fullName ?? "", value: me });
    return [{ label: "All", value: "" }, ...options];
  };

  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const columns: DataTableColumn<TrainingRequirementSummary>[] = [
    {
      id: "rowNo",
      header: "No.",
      locked: true,
      cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1,
    },
    {
      id: "requestNo",
      header: tr("Request number"), sort: sorted("requestNo"),
      cell: (r) => (
        <button
          type="button"
          className="font-medium text-emerald-600 hover:underline"
          onClick={() => navigate(`/training-management/requirements/${r.id}`)}
        >
          {r.requestNo}
        </button>
      ),
    },
    { id: "year", header: "Year", sort: sorted("year"), cell: (r) => r.year },
    { id: "kind", header: "Type", sort: sorted("kind"), cell: (r) => (KIND_LABEL[r.kind] ? tr(KIND_LABEL[r.kind]) : r.kind) },
    { id: "department", header: "Department", sort: sorted("department"), cell: (r) => (r.plantWide ? tr("Whole plant") : r.departmentName) },
    { id: "lines", header: "Lines", sort: sorted("lines"), cell: (r) => r.lineCount },
    { id: "due", header: "Due Date", sort: sorted("dueBy"), cell: (r) => day(r.dueBy) },
    { id: "createdBy", header: "Opened By", sort: sorted("createdByName"), cell: (r) => r.createdByName ?? "—" },
    { id: "createdAt", header: "Created", sort: sorted("createdAt"), cell: (r) => when(r.createdAt) },
    {
      id: "status",
      header: "Status", sort: sorted("status"),
      cell: (r) => (
        <Badge color={REQUIREMENT_STATUS_COLOR[r.status]}>
          {tr(REQUIREMENT_STATUS_LABEL[r.status])}
        </Badge>
      ),
    },
  ];
  const action = {
    cell: (r: TrainingRequirementSummary) => (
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
  const { layout, control } = useCustomColumnLayout(
    "training.requirements",
    columns,
    action,
  );
  const actionRow = table.items.find((row) => row.id === menu.openId);
  const download = (r: TrainingRequirementSummary, format: TrainingFormFormat) =>
    trainingFormsApi
      .requirement(r.id, format)
      .then((file) => saveBlob(file, file.name))
      .catch((e) =>
        showToast({
          type: "error",
          title: tr("Export failed"),
          message: trainingError(e),
        }),
      );
  const filters: ReportSelectFilter[] = [
    {
      id: "status",
      disabled: Boolean(tabStatus),
      label: "Status",
      value: tabStatus || status,
      options: [
        { label: "All", value: "" },
        ...Object.entries(REQUIREMENT_STATUS_LABEL).map(([value, label]) => ({
          label,
          value,
        })),
      ],
      onChange: (v) => {
        setStatus(v);
        table.setCurrentPage(1);
      },
    },
    { id: "reviewer", label: "Reviewer", value: reviewerId, options: personOptions(people?.reviewers), onChange: (v) => { setPickedReviewer(v); table.setCurrentPage(1); } },
    { id: "approver", label: "Approver", value: approverId, options: personOptions(people?.approvers), onChange: (v) => { setPickedApprover(v); table.setCurrentPage(1); } },
    { id: "kind", label: "Type", value: kindFilter, options: [{ label: "All", value: "" }, ...Object.entries(KIND_LABEL).map(([value, label]) => ({ label, value }))], onChange: (v) => { setKindFilter(v); table.setCurrentPage(1); } },
    { id: "department", label: "Department", value: departmentId, options: [{ label: "All", value: "" }, ...departments], onChange: (v) => { setDepartmentId(v); table.setCurrentPage(1); } },
    { id: "year", label: "Year", value: yearFilter, options: [{ label: "All", value: "" }, ...Array.from({ length: 6 }, (_x, i) => String(new Date().getFullYear() + 1 - i)).map((y) => ({ label: y, value: y }))], onChange: (v) => { setYearFilter(v); table.setCurrentPage(1); } },
  ];

  const create = async () => {
    setBusy(true);
    try {
      const created = await trainingRequirementsApi.create({
        year: kind === "ANNUAL" ? Number(year) : undefined,
        kind,
        reviewCompletedOn: kind === "SOP_PERIODIC" ? reviewDone || undefined : undefined,
      });
      showToast({
        type: "success",
        title: tr("Requirement created"),
        message: trFormat("Requirement {number} is a draft. Add its lines, then send it for review.", { number: created.requestNo }),
      });
      setCreating(false);
      navigate(`/training-management/requirements/${created.id}/new`);
    } catch (e) {
      showToast({
        type: "error",
        title: tr("Requirement not created"),
        message: trainingError(e),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader
        title={TRAINING_PAGES.requirements.title}
        breadcrumbItems={trainingBreadcrumbs(navigate, "requirements")}
        actions={
          canPrepare ? (
            <div className="flex flex-wrap gap-2">
              {hasPermission("training.admin.manage") && (
                <Button size="sm" variant="outline-emerald" onClick={() => setMandatory(true)}>{tr("Required Contents")}</Button>
              )}
              <Button size="sm" onClick={() => setCreating(true)}>
                <IconPlus className="mr-2 h-4 w-4" />
                {tr("New Requirement")}
              </Button>
            </div>
          ) : undefined
        }
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {mandatory && <MandatoryTopicsDialog onClose={() => setMandatory(false)} />}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <TabNav
          tabs={[{ id: "all", label: tr("All Requirements") }, { id: "mine", label: tr("Waiting for me"), count: waitingCount }, { id: "review", label: tr("Pending Review"), count: people?.pendingReview }, { id: "approve", label: tr("Pending Approval"), count: people?.pendingApproval }]}
          activeTab={tab}
          onChange={changeTab}
          variant="underline"
          ariaLabel={tr("Training Requirements")}
          tabIdPrefix="requirements-tab"
          panelIdPrefix="requirements-panel"
        />
        <div id={`requirements-panel-${tab}`} role="tabpanel" aria-labelledby={`requirements-tab-${tab}`} className="min-w-0">
      <ReportListToolbar
        framed={false}
        searchPlaceholder={tr("Search request number…")}
        search={table.searchQuery}
        onSearch={(v) => {
          table.setSearchQuery(v);
          table.setCurrentPage(1);
        }}
        filters={filters}
        dates={resettingDates([dueRange.filter, createdRange.filter], () => table.setCurrentPage(1))}
        hasActiveFilters={Boolean(status || pickedReviewer !== undefined || pickedApprover !== undefined || kindFilter || departmentId || yearFilter || dueRange.isSet || createdRange.isSet || table.searchQuery)}
        onClear={() => {
          setStatus("");
          setPickedReviewer(undefined);
          setPickedApprover(undefined);
          setKindFilter("");
          setDepartmentId("");
          setYearFilter("");
          dueRange.clear();
          createdRange.clear();
          table.setCurrentPage(1);
        }}
        customControl={control}
      >
        <DataTable
          rows={table.items}
          getRowKey={(r) => r.id}
          isLoading={table.isLoading}

          columns={columns}
          columnLayout={layout}
          action={action}
          emptyState={
            <TableEmptyState
              title={tr("No Training Requirements")}
              description={tr("The plan of the trainings of a year appears here.")}
            />
          }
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
        </div>
      </div>
      <PortalDropdownMenu
        isOpen={!!actionRow}
        onClose={menu.close}
        position={menu.position}
        minWidth={240}
      >
        {actionRow && (
          <div className="py-1">
            {[
              {
                show: true,
                icon: <IconInfoCircle className="h-4 w-4" />,
                label: tr("View Details"),
                run: () =>
                  navigate(`/training-management/requirements/${actionRow.id}`),
              },
              {
                show: actionRow.actions?.edit,
                icon: <IconPencilMinus className="h-4 w-4" />,
                label: tr("Edit Training Requirement"),
                run: () =>
                  navigate(
                    `/training-management/requirements/${actionRow.id}/edit`,
                  ),
              },
              {
                show: actionRow.actions?.review,
                icon: <IconCheck className="h-4 w-4" />,
                label: tr("Review Requirement"),
                run: () =>
                  navigate(
                    `/training-management/requirements/${actionRow.id}/review`,
                  ),
              },
              {
                show: actionRow.actions?.approve,
                icon: <IconChecks className="h-4 w-4" />,
                label: tr("Approve Requirement"),
                run: () =>
                  navigate(
                    `/training-management/requirements/${actionRow.id}/approve`,
                  ),
              },
              {
                show: actionRow.actions?.track,
                icon: <IconTag className="h-4 w-4" />,
                label: tr("Follow Training Requirement"),
                run: () =>
                  navigate(
                    `/training-management/requirements/${actionRow.id}/track`,
                  ),
              },
              {
                show: actionRow.actions?.print,
                icon: <IconFileTypeDocx className="h-4 w-4" />,
                label: tr("Download Word"),
                run: () => void download(actionRow, "docx"),
              },
              {
                show: actionRow.actions?.print,
                icon: <IconFileTypePdf className="h-4 w-4" />,
                label: tr("Download PDF"),
                run: () => void download(actionRow, "pdf"),
              },
            ]
              .filter((item) => item.show)
              .map((item) => (
                <DropdownMenuItem
                  key={item.label}
                  icon={item.icon}
                  onClick={() => {
                    item.run();
                    menu.close();
                  }}
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
          </div>
        )}
      </PortalDropdownMenu>
      <FormModal
        isOpen={creating}
        onClose={() => setCreating(false)}
        onConfirm={() => void create()}
        title={tr("New Training Requirement")}
        description={tr("Quality Assurance prepares it for the whole plant. The request number is issued by the system.")}
        confirmText={tr("Create draft")}
        isLoading={busy}
        confirmDisabled={kind === "SOP_PERIODIC" ? !reviewDone : !year}
        size="md"
      >
        <div className="grid gap-4">
          <FormField label={tr("Type")} required>
            <Select
              value={kind}
              enableSearch={false}
              onChange={setKind}
              options={Object.entries(KIND_LABEL).map(([value, label]) => ({
                label,
                value,
              }))}
            />
          </FormField>
          {kind === "ANNUAL" && (
            <FormField label={tr("Year")} required hint={tr("It is approved by the due date set in Training Properties (31 December by default) of the year before.")}>
              <Input
                type="number"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </FormField>
          )}
          {kind === "SOP_PERIODIC" && (
            <FormField label={tr("Month the review of the SOPs was completed")} required hint={reviewMonths.length === 0
              ? tr("No reviewed SOP is waiting for a periodic requirement. Record the periodic review of a SOP first.")
              : tr("The requirement is prepared and approved at the latest on the last day of that month. The due date is set from it.")}>
              <Select
                value={reviewDone}
                enableSearch={false}
                onChange={(value) => setReviewDone(String(value))}
                placeholder={tr("Choose")}
                options={reviewMonths.map((m) => ({ value: m.lastReviewedOn, label: trFormat("{month}: {count} reviewed SOP(s)", { month: `${m.month.slice(5, 7)}/${m.month.slice(0, 4)}`, count: m.count }) }))}
              />
            </FormField>
          )}
        </div>
      </FormModal>
    </div>
  );
}
