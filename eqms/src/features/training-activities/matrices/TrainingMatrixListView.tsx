import { useCallback, useEffect, useMemo, useState } from "react";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { IconArrowUpCircle, IconChecklist, IconInfoCircle, IconPencilMinus, IconPlus } from "@tabler/icons-react";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useAuth } from "@/contexts/AuthContext";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { FormModal } from "@/components/ui/modal/FormModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { Input } from "@/components/training/trainingFields";
import { Select } from "@/components/ui/select/Select";
import {
  DataTable,
  useCustomColumnLayout,
  type DataTableColumn,
} from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { useToast } from "@/components/ui/toast/Toast";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { usePermissions } from "@/hooks/usePermissions";
import { useTableRequest } from "@/hooks/useTableRequest";
import { useServerTable } from "@/hooks/useServerTable";
import {
  ReportListToolbar,
  type ReportSelectFilter,
} from "@/components/table/ReportListToolbar";
import { dictionaryApi } from "@/api/dictionary";
import {
  trainingError,
  trainingMatrixApi,
  type TrainingMatrixSummary,
  type TrainingSeniorCandidate,
} from "@/api/trainingActivities";
import {
  day,
  trainingBreadcrumbs,
  TRAINING_PAGES,
} from "@/utils/labels/trainingLabels";
import { useTrainingRowMenu } from "@/components/training/useTrainingRowMenu";
import { tr, trFormat } from "@/i18n";
import { WaitingTabsFrame } from "@/components/ui/tabs/WaitingTabsFrame";
import { statusColor } from "@/components/ui/badge/statusColors";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";

const OPEN_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending Review",
};
const SCOPE_OPTIONS = [
  { label: "All", value: "" },
  { get label() { return tr("Department"); }, value: "DEPARTMENT" },
  { get label() { return tr("Whole factory"); }, value: "FACTORY" },
  { get label() { return tr("Senior management"); }, value: "POSITION" },
];

const STATE_OPTIONS = [
  { label: "All", value: "" },
  { get label() { return tr("Has an effective version"); }, value: "EFFECTIVE" },
  { get label() { return tr("No effective version"); }, value: "NO_EFFECTIVE" },
  { get label() { return tr("A version is being prepared"); }, value: "IN_PREPARATION" },
];

/** One matrix for each department and one for each senior management position: which version is effective and whether another one is being prepared. Search, filter and paging are done by the server. */
export function TrainingMatrixListView() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("training.matrix.manage");
  const { user } = useAuth();
  const newMenu = usePortalDropdown();
  const drag = useTableDragScroll();
  const [state, setState] = usePersistedState("training.matrices.state", "");
  const [peopleError, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [departments, setDepartments] = useState<
    { label: string; value: string }[]
  >([]);
  const [departmentId, setDepartmentId] = useState("");
  const [scope, setScope] = useState("");
  const [positionId, setPositionId] = useState("");
  const [seniorPositions, setSeniorPositions] = useState<{ raw: boolean; label: string; value: string }[]>([]);
  const [kind, setKind] = useState<"department" | "factory" | "senior">("department");
  const [personId, setPersonId] = useState("");
  const [people, setPeople] = useState<TrainingSeniorCandidate[]>([]);
  const [chosen, setChosen] = useState<TrainingSeniorCandidate>();
  // the server matches the department of the account with the dictionary by name; a department that is not there cannot hold a matrix
  const ownDepartment = departments.find((d) => d.label.trim().toLowerCase() === user?.department?.trim().toLowerCase())?.label;
  const preparesSenior = canManage && hasPermission("training.matrix.manage_senior");
  const [busy, setBusy] = useState(false);

  const { fetcher, error: listError } = useTableRequest(trainingMatrixApi.list, trainingError);
  const error = listError || peopleError;
  const waiting = useWaitingForMe("training-matrices", () => table.setCurrentPage(1));
  const extraParams = useMemo(() => ({ state: state || undefined, scope: scope || undefined, positionId: positionId || undefined }), [state, scope, positionId]);
  const table = useServerTable<TrainingMatrixSummary>({ persistKey: "training.matrices", liveTypes: ["TRAINING"],
    fetcher,
    defaultSortBy: "department",
    defaultSortDirection: "asc",
    extraParams: { ...extraParams, ...waiting.params },
    initialItemsPerPage: 10,
  });
  useEffect(() => {
    dictionaryApi
      .getDepartments()
      .then((list) =>
        setDepartments(list.map((d) => ({ raw: true, label: d.name, value: d.id }))),
      )
      .catch(() => setDepartments([]));
    dictionaryApi
      .getPositions()
      .then((list) => setSeniorPositions(list.filter((p) => p.seniorManagement && p.isActive !== false).map((p) => ({ raw: true, label: p.name, value: p.id }))))
      .catch(() => setSeniorPositions([]));
  }, []);

  // the people who hold a senior management job title now, searched by the server
  const optionOf = (p: TrainingSeniorCandidate) => ({ raw: true, label: p.employeeCode ? `${p.fullName} (${p.employeeCode})` : p.fullName, value: p.id });
  const searchPeople = useCallback(async (search: string) => {
    const result = await trainingMatrixApi.seniorCandidates({ search: search.trim() || undefined, page: 1, limit: 20 });
    setError("");
    setPeople(result.data);
    return result.data.map(optionOf);
  }, []);
  const choosePerson = (id: string) => {
    setPersonId(id);
    setChosen(people.find((p) => p.id === id));
  };
  useEffect(() => {
    if (creating && kind === "senior") void searchPeople("").catch((e) => setError(trainingError(e)));
  }, [creating, kind, searchPeople]);
  const open = (next: typeof kind) => {
    setKind(next);
    setPersonId("");
    setChosen(undefined);
    setCreating(true);
  };

  const create = async () => {
    setBusy(true);
    try {
      // the matrix of a department is made by that department: the server takes the department of the person
      const v = kind === "senior" ? await trainingMatrixApi.createSenior(personId) : await trainingMatrixApi.create(kind === "factory" ? departmentId : undefined, kind === "factory");
      showToast({
        type: "success",
        title: tr("Matrix created"),
        message: trFormat("Training matrix {code} is a draft. Add its rows, then send it for review.", { code: v.matrixCode }),
      });
      navigate(`/training-management/matrix/${v.id}/new`);
    } catch (e) {
      showToast({
        type: "error",
        title: tr("Matrix not created"),
        message: trainingError(e),
      });
    } finally {
      setBusy(false);
    }
  };

  const sorted = (key: string) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });

  const versionOf = (m: TrainingMatrixSummary) => m.effectiveVersionId ?? m.openVersionId ?? m.lastVersionId;
  const upgrade = async (m: TrainingMatrixSummary) => {
    try {
      const v = await trainingMatrixApi.upgrade(m.id);
      showToast({ type: "success", title: tr("Matrix upgraded"), message: trFormat("A new draft version of matrix {code} is ready to edit.", { code: v.matrixCode }) });
      navigate(`/training-management/matrix/${v.id}/upgrade`);
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
    }
  };
  const rowMenu = useTrainingRowMenu(table.items, (m) => [
    ...(versionOf(m) ? [{ label: tr("View Details"), icon: <IconInfoCircle className="h-4 w-4" />, onClick: () => navigate(`/training-management/matrix/${versionOf(m)}`) }] : []),
    ...(m.actions?.edit ? [{ label: tr("Edit Matrix"), icon: <IconPencilMinus className="h-4 w-4" />, onClick: () => navigate(`/training-management/matrix/${m.openVersionId}/edit`) }] : []),
    ...(m.actions?.upgrade ? [{ label: tr("Upgrade Matrix"), icon: <IconArrowUpCircle className="h-4 w-4" />, onClick: () => void upgrade(m) }] : []),
    ...(m.actions?.review ? [{ label: tr("Review Matrix"), icon: <IconChecklist className="h-4 w-4" />, onClick: () => navigate(`/training-management/matrix/${m.openVersionId}/review`) }] : []),
  ]);

  const columns: DataTableColumn<TrainingMatrixSummary>[] = [
    {
      id: "rowNo",
      header: "No.",
      locked: true,
      cell: (_r, i) => (table.currentPage - 1) * table.itemsPerPage + i + 1,
    },
    {
      id: "code",
      header: "Matrix", sort: sorted("code"),
      cell: (m) => {
        const target = versionOf(m);
        return target ? (
          <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(`/training-management/matrix/${target}`)}>
            {m.code}
          </button>
        ) : (
          <span className="font-medium text-slate-900">{m.code}</span>
        );
      },
    },
    { id: "department", header: "Department / Position", sort: sorted("department"), cell: (m) => (m.scope === "FACTORY" ? <Badge color="blue">{trFormat("Whole factory (held by {department})", { department: m.departmentName })}</Badge> : m.scope === "POSITION" ? <Badge color="purple">{trFormat("{position} · {person}", { position: m.positionName ?? "", person: m.holderName ?? "" })}</Badge> : m.departmentName) },
    {
      id: "effective",
      header: tr("Effective version"), sort: sorted("effective"),
      cell: (m) => (m.effectiveVersionId ? trFormat("Version {number} ({date})", { number: m.effectiveVersionNo ?? "", date: day(m.effectiveAt) }) : !m.openVersionId && m.lastVersionId ? <Badge color={statusColor("OBSOLETED")}>{tr("Obsoleted")}</Badge> : "—"),
    },
    {
      id: "open",
      header: tr("Draft in progress"), sort: sorted("prepared"),
      cell: (m) => (m.openVersionId ? <Badge color="amber">{trFormat("Version {number}: {status}", { number: m.openVersionNo ?? "", status: tr(OPEN_LABEL[m.openStatus ?? ""] ?? m.openStatus ?? "") })}</Badge> : "—"),
    },
  ];
  const { layout, control } = useCustomColumnLayout(
    "training.matrices.list",
    columns,
    rowMenu.action,
  );
  const filters: ReportSelectFilter[] = [
    waiting.assignedFilter,
    {
      id: "scope",
      label: tr("Matrix type"),
      value: scope,
      options: SCOPE_OPTIONS,
      onChange: (v) => {
        setScope(v);
        if (v && v !== "POSITION") setPositionId("");
        table.setCurrentPage(1);
      },
    },
    ...(seniorPositions.length > 0 && (!scope || scope === "POSITION")
      ? [
          {
            id: "position",
            label: tr("Position"),
            value: positionId,
            options: [{ label: "All", value: "" }, ...seniorPositions],
            onChange: (v: string) => {
              setPositionId(v);
              if (v) setScope("POSITION");
              table.setCurrentPage(1);
            },
          } satisfies ReportSelectFilter,
        ]
      : []),
    {
      id: "state",
      label: tr("Version"),
      value: state,
      options: STATE_OPTIONS,
      onChange: (v) => {
        setState(v);
        table.setCurrentPage(1);
      },
    },
  ];

  return (
    <div className="flex h-full w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
      <PageHeader
        title={TRAINING_PAGES.matrices.title}
        breadcrumbItems={trainingBreadcrumbs(navigate, "matrices")}
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              {hasPermission("training.admin.manage") && (
                <Button size="sm" variant="outline-emerald" onClick={() => open("factory")}>
                  {tr("New Factory-wide List")}
                </Button>
              )}
              <Button
                ref={newMenu.getRef("new")}
                size="sm"
                className="gap-1.5 whitespace-nowrap pr-2.5 md:pr-2.5"
                aria-haspopup="menu"
                aria-expanded={newMenu.openId === "new"}
                onClick={(event) => newMenu.toggle("new", event, { menuHeight: 96, menuWidth: 260 })}
              >
                <IconPlus className="h-4 w-4" />
                {tr("New Training Matrix")}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${newMenu.openId === "new" ? "rotate-180" : ""}`} />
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
      <PortalDropdownMenu isOpen={newMenu.openId === "new"} onClose={newMenu.close} position={newMenu.position} minWidth={260}>
        <div className="py-1">
          <DropdownMenuItem onClick={() => { newMenu.close(); open("department"); }}>{tr("For Department")}</DropdownMenuItem>
          {preparesSenior && <DropdownMenuItem onClick={() => { newMenu.close(); open("senior"); }}>{tr("For Senior Management Positions")}</DropdownMenuItem>}
        </div>
      </PortalDropdownMenu>
      <WaitingTabsFrame waiting={waiting} allLabel={tr("All Training Matrices")} ariaLabel={tr("Training Matrices")} idPrefix="matrices">
      <ReportListToolbar framed={false}
        searchPlaceholder={tr("Matrix, department, position…")}
        search={table.searchQuery}
        onSearch={(value) => {
          table.setSearchQuery(value);
          table.setCurrentPage(1);
        }}
        filters={filters}
        dates={[]}
        hasActiveFilters={Boolean(state || scope || positionId || table.searchQuery)}
        onClear={() => {
          setState("");
          setScope("");
          setPositionId("");
          table.setSearchQuery("");
          table.setCurrentPage(1);
        }}
        customControl={control}
      >
        <DataTable
          rows={table.items}
          getRowKey={(m) => m.id}
          isLoading={table.isLoading}

          emptyState={
            <TableEmptyState
              title={tr("No Training Matrix")}
              description={tr("Create the matrix of a department to define who must be trained on what.")}
            />
          }
          scrollerRef={drag.scrollerRef}
          scrollProps={drag.dragEvents}
          isDragging={drag.isDragging}
          columns={columns}
          columnLayout={layout}
          action={rowMenu.action}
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
      {rowMenu.node}
      <FormModal
        isOpen={creating}
        onClose={() => setCreating(false)}
        onConfirm={() => void create()}
        title={tr("New Training Matrix")}
        description={tr(kind === "senior" ? "The matrix is for one person who holds a senior management job title. A new holder gets a new matrix, started with the content of the one before." : kind === "factory" ? "There is one factory-wide list. The first version is a draft that is edited, then sent for review." : "Each department has one matrix. The first version is a draft that is edited, then sent for review.")}
        confirmText="Create"
        isLoading={busy}
        confirmDisabled={kind === "senior" ? !personId : kind === "factory" ? !departmentId : !ownDepartment}
        size="md"
      >
        <div className="grid gap-4">
          {kind === "senior" ? (
            <>
              <FormField label={tr("User")} required hint={tr("Only users ticked as senior management on their account are listed.")}>
                <Select
                  value={personId}
                  onChange={choosePerson}
                  options={(chosen && !people.some((p) => p.id === chosen.id) ? [chosen, ...people] : people).map(optionOf)}
                  onSearch={searchPeople}
                  enableSearch
                  placeholder={tr("Choose a user")}
                />
              </FormField>
              <FormField label={tr("Position")}>
                <Input value={chosen?.positionName ?? ""} readOnly disabled placeholder={tr("Filled in from the user")} />
              </FormField>
            </>
          ) : kind === "department" ? (
            <>
              <FormField label={tr("Department")} hint={tr("A matrix is made for your own department.")}>
                <Input value={ownDepartment ?? ""} readOnly disabled />
              </FormField>
              {departments.length > 0 && !ownDepartment && <WarningBanner variant="warning">{tr("Your account has no department. A System Administrator adds it on your user record.")}</WarningBanner>}
            </>
          ) : (
            <FormField label={tr("Department")} required>
              <Select
                value={departmentId}
                onChange={setDepartmentId}
                options={departments}
                placeholder={tr("Choose a department")}
              />
            </FormField>
          )}
        </div>
      </FormModal>
    </div>
  );
}
