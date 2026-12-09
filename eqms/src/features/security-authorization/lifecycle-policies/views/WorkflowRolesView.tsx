import { useUrlStateSync } from "@/hooks/useUrlStateSync";
import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronDown, ChevronUp, LockKeyhole, MoreVertical, Plus, Search, Shield, X } from "lucide-react";
import { IconFilter2, IconPencilMinus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormModal } from "@/components/ui/modal/FormModal";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import {
  FilterAccordionItem,
  FilterDrawer,
} from "@/components/ui/filter/FilterDrawer";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { cn } from "@/components/ui/utils";
import { useToast } from "@/components/ui/toast/Toast";
import { api } from "@/lib/api-client";
import { usePermissions } from "@/hooks/usePermissions";
import { useDebounce } from "@/hooks/useDebounce";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { formatDateTime } from "@/utils/format";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { moduleDisplayName } from "@/utils/moduleDisplay";
import { tr } from "@/i18n";

interface WorkflowRoleCatalogEntry {
  id: string;
  code: string;
  label: string;
  moduleKey: string;
  description: string | null;
  displayOrder: number;
  active: boolean;
  system: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface WorkflowRoleCatalogPage {
  data: WorkflowRoleCatalogEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface WorkflowRoleFormState {
  id: string | null;
  code: string;
  label: string;
  moduleKey: string;
  description: string;
  active: boolean;
  isSystem: boolean;
}

type SortField =
  "displayOrder" | "code" | "label" | "moduleKey" | "createdAt" | "updatedAt";

const emptyForm: WorkflowRoleFormState = {
  id: null,
  code: "",
  label: "",
  moduleKey: "",
  description: "",
  active: true,
  isSystem: false,
};

/** The one vocabulary of modules (the server refuses any other): what a free text used to allow had three spellings of Document Control. */
const WORKFLOW_ROLE_MODULES: SelectOption[] = [
  { label: moduleDisplayName("documents"), value: "documents" },
  { label: moduleDisplayName("training"), value: "training" },
  { label: moduleDisplayName("reports"), value: "reports" },
  { label: moduleDisplayName("backup"), value: "backup" },
  { label: moduleDisplayName("security"), value: "security" },
  { label: moduleDisplayName("audit-trail"), value: "audit-trail" },
];

const typeOptions: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "System", value: "SYSTEM" },
  { label: "Custom", value: "CUSTOM" },
];
const statusOptions: SelectOption[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
];

/** Advanced, database-backed catalog of workflow participant types. */
export interface WorkflowRolesViewHandle {
  /** Opens the form of a new custom role (the button lives in the page header of Workflow Authorization, where this view is the Workflow Roles tab). */
  openNew: () => void;
}

export const WorkflowRolesView = React.forwardRef<WorkflowRolesViewHandle>((_props, ref) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canView = hasPermissionAlias("security.workflow_authorization.view");
  const canManage = hasPermissionAlias(
    "security.workflow_authorization.manage",
  );
  const { requestSignature, signatureModal } = useSecurityESign();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();

  const [roles, setRoles] = useState<WorkflowRoleCatalogEntry[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<WorkflowRoleFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useViewState("WorkflowRolesView.search", "");
  const [moduleFilter, setModuleFilter] = useViewState("WorkflowRolesView.moduleFilter", "ALL");
  const [typeFilter, setTypeFilter] = useViewState("WorkflowRolesView.typeFilter", "ALL");
  const [statusFilter, setStatusFilter] = useViewState("WorkflowRolesView.statusFilter", "ALL");
  const [createdFrom, setCreatedFrom] = useViewState("WorkflowRolesView.createdFrom", "");
  const [createdTo, setCreatedTo] = useViewState("WorkflowRolesView.createdTo", "");
  const [updatedFrom, setUpdatedFrom] = useViewState("WorkflowRolesView.updatedFrom", "");
  const [updatedTo, setUpdatedTo] = useViewState("WorkflowRolesView.updatedTo", "");
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["module", "type", "status"]),
  );
  const [pagination, setPagination] = useViewState("WorkflowRolesView.pagination", {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [sort, setSort] = useViewState<{
    field: SortField;
    direction: "asc" | "desc";
  }>("WorkflowRolesView.sort", { field: "displayOrder", direction: "asc" });
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);


  useUrlStateSync({ searchParams, setSearchParams, read: (searchParams) => {
    const sortBy = searchParams.get("sortBy");
    const allowedSortFields: SortField[] = ["displayOrder", "code", "label", "moduleKey", "createdAt", "updatedAt"];
    setSearch(searchParams.get("search") ?? "");
    setModuleFilter(searchParams.get("module") ?? "ALL");
    setTypeFilter(searchParams.get("type") ?? "ALL");
    setStatusFilter(searchParams.get("status") ?? "ALL");
    setCreatedFrom(searchParams.get("createdFrom") ?? "");
    setCreatedTo(searchParams.get("createdTo") ?? "");
    setUpdatedFrom(searchParams.get("updatedFrom") ?? "");
    setUpdatedTo(searchParams.get("updatedTo") ?? "");
    setSort({ field: allowedSortFields.includes(sortBy as SortField) ? sortBy as SortField : "displayOrder", direction: searchParams.get("sortDir") === "desc" ? "desc" : "asc" });
    setPagination((current) => ({ ...current, page: Math.max(1, Number(searchParams.get("page")) || 1), limit: Math.max(1, Number(searchParams.get("limit")) || 10) }));
  }, write: () => {
    if (search !== debouncedSearch) return null;
    const params = new URLSearchParams();
    // this list is a tab of Workflow Authorization: the tab named in the address must survive the list's own parameters
    const tab = searchParams.get("tab");
    if (tab) params.set("tab", tab);
    if (search) params.set("search", search);
    if (moduleFilter !== "ALL") params.set("module", moduleFilter);
    if (typeFilter !== "ALL") params.set("type", typeFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (createdFrom) params.set("createdFrom", createdFrom);
    if (createdTo) params.set("createdTo", createdTo);
    if (updatedFrom) params.set("updatedFrom", updatedFrom);
    if (updatedTo) params.set("updatedTo", updatedTo);
    if (sort.field !== "displayOrder") params.set("sortBy", sort.field);
    if (sort.direction !== "asc") params.set("sortDir", sort.direction);
    if (pagination.page > 1) params.set("page", String(pagination.page));
    if (pagination.limit !== 10) params.set("limit", String(pagination.limit));
    return params;
  } });

  const moduleOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...modules.map((module) => ({ label: moduleDisplayName(module), value: module })),
  ];
  const selectedRole = openId
    ? (roles.find((role) => role.id === openId) ?? null)
    : null;

  const loadRoles = useCallback(
    async (page: number) => {
      setLoading(true);
      try {
        const response = await api.get<WorkflowRoleCatalogPage>(
          "/security/workflow-roles/catalog",
          {
            params: {
              page,
              limit: pagination.limit,
              search: search.trim() || undefined,
              module: moduleFilter === "ALL" ? undefined : moduleFilter,
              type: typeFilter === "ALL" ? undefined : typeFilter,
              status: statusFilter === "ALL" ? undefined : statusFilter,
              createdFrom: createdFrom || undefined,
              createdTo: createdTo || undefined,
              updatedFrom: updatedFrom || undefined,
              updatedTo: updatedTo || undefined,
              sortBy: sort.field,
              sortDir: sort.direction,
            },
          },
        );
        setRoles(response.data.data);
        setPagination(response.data.pagination);
      } catch {
        showToast({
          type: "error",
          message: tr("Failed to load workflow role catalog"),
        });
      } finally {
        setLoading(false);
      }
    },
    [
      moduleFilter,
      pagination.limit,
      search,
      showToast,
      sort.direction,
      sort.field,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      typeFilter,
    ],
  );

  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    api
      .get<string[]>("/security/workflow-roles/catalog/options")
      .then((response) => setModules(response.data))
      .catch(() =>
        showToast({
          type: "error",
          message: tr("Failed to load workflow role filter options"),
        }),
      );
  }, [canView, showToast]);

  useEffect(() => {
    if (!canView) return;
    const timer = window.setTimeout(() => loadRoles(1), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    canView,
    search,
    moduleFilter,
    typeFilter,
    statusFilter,
    sort,
    pagination.limit,
    loadRoles,
  ]);

  const resetPage = () => setPagination((current) => ({ ...current, page: 1 }));
  const setFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    resetPage();
  };
  const clearFilters = () => {
    setSearch("");
    setModuleFilter("ALL");
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    resetPage();
  };
  const toggleSection = (id: string) =>
    setExpandedSections((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const getOptionClassName = (active: boolean) =>
    cn(
      "flex items-center justify-between rounded-lg border px-4 py-2.5 transition-all",
      active
        ? "border-emerald-500 bg-white font-semibold text-emerald-700 shadow-sm shadow-emerald-100/50"
        : "border-slate-200 bg-white font-medium text-slate-500",
    );

  const openEdit = (entry: WorkflowRoleCatalogEntry) =>
    setForm({
      id: entry.id,
      code: entry.code,
      label: entry.label,
      moduleKey: entry.moduleKey,
      description: entry.description ?? "",
      active: entry.active,
      isSystem: entry.system,
    });
  const toggleSort = (field: SortField) =>
    setSort((current) => ({
      field,
      direction:
        current.field === field && current.direction === "asc" ? "desc" : "asc",
    }));

  const handleSave = async () => {
    if (!form) return;
    if (
      !form.label.trim() ||
      !form.moduleKey.trim() ||
      (!form.id && !form.code.trim())
    ) {
      showToast({
        type: "error",
        message: tr("Code, Label and Module are required"),
      });
      return;
    }
    const signature = await requestSignature(
      form.id
        ? `Update Workflow Role "${form.label}"`
        : `Create Workflow Role "${form.label}"`,
      "Workflow Authorization Change",
    );
    if (!signature) return;
    setSaving(true);
    try {
      const payload = {
        code: form.code,
        label: form.label,
        moduleKey: form.moduleKey,
        description: form.description || null,
        active: form.active,
        signatureToken: signature.signatureToken,
        reason: signature.reason,
      };
      if (form.id) {
        await api.put(`/security/workflow-roles/catalog/${form.id}`, payload);
        showToast({ type: "success", message: "Workflow role updated" });
      } else {
        await api.post("/security/workflow-roles/catalog", payload);
        showToast({ type: "success", message: "Workflow role created" });
      }
      setForm(null);
      await loadRoles(1);
      const response = await api.get<string[]>(
        "/security/workflow-roles/catalog/options",
      );
      setModules(response.data);
    } catch (error: any) {
      showToast({
        type: "error",
        message:
          error?.response?.data?.message || "Failed to save workflow role",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!canView)
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-500">
        <Shield className="h-12 w-12 text-slate-300" />
        <p className="text-lg font-semibold">{tr("Access Denied")}</p>
        <p className="text-sm">
          {tr("You do not have permission to view Workflow Authorization.")}
        </p>
      </div>
    );

  const tdClass =
    "border-b border-slate-200 px-4 py-3 text-xs text-slate-700 md:text-sm whitespace-nowrap";

  type RoleRow = (typeof roles)[number];
  const roleColumns: DataTableColumn<RoleRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: "w-16", cell: (_role, index) => (pagination.page - 1) * pagination.limit + index + 1 },
    { id: "code", header: "Role Code", label: "Role Code", sort: { direction: sort.field === "code" ? sort.direction : undefined, onSort: () => toggleSort("code") }, cellClassName: "font-medium", cell: (role) => role.code },
    { id: "label", header: tr("Workflow Role"), label: tr("Workflow Role"), sort: { direction: sort.field === "label" ? sort.direction : undefined, onSort: () => toggleSort("label") }, cellClassName: "font-medium text-slate-900", cell: (role) => (role.system ? tr(role.label) : role.label) },
    { id: "moduleKey", header: "Module", label: "Module", sort: { direction: sort.field === "moduleKey" ? sort.direction : undefined, onSort: () => toggleSort("moduleKey") }, cell: (role) => tr(moduleDisplayName(role.moduleKey)) },
    {
      id: "description",
      header: "Description",
      label: "Description",
      headerClassName: "w-[28rem] min-w-[18rem]",
      cellClassName: "w-[28rem] min-w-[18rem] whitespace-normal break-words align-top leading-5",
      // the texts of the system roles are the system's own; what a person wrote for a custom role is shown as stored
      cell: (role) => (role.description ? (role.system ? tr(role.description) : role.description) : "-"),
    },
    {
      id: "type",
      header: "Type",
      label: "Type",
      cell: (role) => <Badge color={role.system ? "blue" : "slate"} size="sm">{tr(role.system ? "System" : "Custom")}</Badge>,
    },
    {
      id: "status",
      header: "Status",
      label: "Status",
      cell: (role) => <Badge color={flagColor(role.active)} size="sm">{tr(role.active ? "Active" : "Inactive")}</Badge>,
    },
    { id: "createdAt", header: tr("Created Date"), label: tr("Created Date"), sort: { direction: sort.field === "createdAt" ? sort.direction : undefined, onSort: () => toggleSort("createdAt") }, cell: (role) => (role.createdAt ? formatDateTime(role.createdAt) : "-") },
    { id: "updatedAt", header: tr("Last Updated"), label: tr("Last Updated"), sort: { direction: sort.field === "updatedAt" ? sort.direction : undefined, onSort: () => toggleSort("updatedAt") }, cell: (role) => (role.updatedAt ? formatDateTime(role.updatedAt) : "-") },
  ];
  const roleAction: DataTableAction<RoleRow> = {
    header: "Action",
    cell: (role) => (
      <button
        ref={getRef(role.id)}
        onClick={(event) => toggle(role.id, event)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 md:h-8 md:w-8"
        aria-label={tr("More actions")}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
    ),
  };
  const { layout: roleLayout, control: roleControl } = useCustomColumnLayout("workflow-authorization.workflow-roles", roleColumns, roleAction);

  React.useImperativeHandle(ref, () => ({ openNew: () => setForm({ ...emptyForm }) }), []);

  return (
    <div className="flex w-full flex-1 flex-col">
      <div className="flex w-full flex-col">
        <div className="flex flex-1 flex-col">
          <div className="flex w-full flex-col">
            <div className="mb-4 flex w-full flex-col gap-1.5 md:hidden">
              <label className="block text-xs font-medium text-slate-700 sm:text-sm capitalize">
                {tr("Search")}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute inset-y-0 left-3.5 my-auto h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      resetPage();
                    }}
                    placeholder={tr("Role code, label, module...")}
                    className="block h-10 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-9 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  {search && (
                    <button
                      onClick={() => {
                        setSearch("");
                        resetPage();
                      }}
                      className="absolute inset-y-0 right-0 pr-3 text-slate-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <Button
                  variant="outline"
                  onClick={() => setIsFilterDrawerOpen(true)}
                  className="h-10 whitespace-nowrap gap-2"
                >
                  <IconFilter2 className="h-4 w-4" />
                  {tr("Filters")}
                </Button>
              </div>
            </div>

<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{roleControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={search}
      onChange={(event) => {
        setSearch(event.target.value);
        resetPage();
      }}
      placeholder={tr("Role code, label, module...")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "moduleFilter",
      label: "Module",
      value: String(moduleFilter),
      options: moduleOptions,
      onChange: (value) => setFilter(setModuleFilter, String(value)),
    },
    {
      id: "typeFilter",
      label: "Type",
      value: String(typeFilter),
      options: typeOptions,
      onChange: (value) => setFilter(setTypeFilter, String(value)),
    },
    {
      id: "statusFilter",
      label: "Status",
      value: String(statusFilter),
      options: statusOptions,
      onChange: (value) => setFilter(setStatusFilter, String(value)),
    },
  ]}
  dates={[
    {
      id: "createdFrom",
      label: tr("Created Date Range"),
      from: createdFrom,
      to: createdTo,
      onFromChange: (value) => {
        setCreatedFrom(value);
        resetPage();
      },
      onToChange: (value) => {
        setCreatedTo(value);
        resetPage();
      },
    },
    {
      id: "updatedFrom",
      label: tr("Last Updated Range"),
      from: updatedFrom,
      to: updatedTo,
      onFromChange: (value) => {
        setUpdatedFrom(value);
        resetPage();
      },
      onToChange: (value) => {
        setUpdatedTo(value);
        resetPage();
      },
    },
  ]}
>
<div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm capitalize">
                  {tr("Search")}
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      resetPage();
                    }}
                    placeholder={tr("Role code, label, module...")}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
              <Select
                label={tr("Module")}
                value={moduleFilter}
                onChange={(value) => setFilter(setModuleFilter, String(value))}
                options={moduleOptions}
              />
              <Select
                label={tr("Type")}
                value={typeFilter}
                onChange={(value) => setFilter(setTypeFilter, String(value))}
                options={typeOptions}
              />
              <Select
                label={tr("Status")}
                value={statusFilter}
                onChange={(value) => setFilter(setStatusFilter, String(value))}
                options={statusOptions}
              />
              <DateRangePicker
                label={tr("Created Date Range")}
                startDate={createdFrom}
                endDate={createdTo}
                onStartDateChange={(value) => {
                  setCreatedFrom(value);
                  resetPage();
                }}
                onEndDateChange={(value) => {
                  setCreatedTo(value);
                  resetPage();
                }}
                placeholder={tr("Select created date range")}
                autoApply
              />
              <DateRangePicker
                label={tr("Last Updated Range")}
                startDate={updatedFrom}
                endDate={updatedTo}
                onStartDateChange={(value) => {
                  setUpdatedFrom(value);
                  resetPage();
                }}
                onEndDateChange={(value) => {
                  setUpdatedTo(value);
                  resetPage();
                }}
                placeholder={tr("Select last updated range")}
                autoApply
              />
              <div className="filter-actions flex items-end gap-2">
                <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters}  disabled={!hasFilterValue(search, moduleFilter, typeFilter, statusFilter, createdFrom, createdTo, updatedFrom, updatedTo)} />
                {roleControl}
              </div>
            </div>
</ConfiguredDesktopFilters>

            <FilterDrawer
              isOpen={isFilterDrawerOpen}
              onClose={() => setIsFilterDrawerOpen(false)}
              onClear={clearFilters}
              onApply={() => setIsFilterDrawerOpen(false)}
            >
              <MobileFilter
                label={tr("Module")}
                id="module"
                value={moduleFilter}
                options={moduleOptions}
                isExpanded={expandedSections.has("module")}
                onToggle={toggleSection}
                onChange={(value) => setFilter(setModuleFilter, value)}
                getClassName={getOptionClassName}
              />
              <MobileFilter
                label={tr("Type")}
                id="type"
                value={typeFilter}
                options={typeOptions}
                isExpanded={expandedSections.has("type")}
                onToggle={toggleSection}
                onChange={(value) => setFilter(setTypeFilter, value)}
                getClassName={getOptionClassName}
              />
              <MobileFilter
                label={tr("Status")}
                id="status"
                value={statusFilter}
                options={statusOptions}
                isExpanded={expandedSections.has("status")}
                onToggle={toggleSection}
                onChange={(value) => setFilter(setStatusFilter, value)}
                getClassName={getOptionClassName}
              />
              <DateRangeFilter
                label={tr("Created Date Range")}
                id="created-date"
                startDate={createdFrom}
                endDate={createdTo}
                isExpanded={expandedSections.has("created-date")}
                onToggle={toggleSection}
                onStartDateChange={(value) => {
                  setCreatedFrom(value);
                  resetPage();
                }}
                onEndDateChange={(value) => {
                  setCreatedTo(value);
                  resetPage();
                }}
              />
              <DateRangeFilter
                label={tr("Last Updated Range")}
                id="updated-date"
                startDate={updatedFrom}
                endDate={updatedTo}
                isExpanded={expandedSections.has("updated-date")}
                onToggle={toggleSection}
                onStartDateChange={(value) => {
                  setUpdatedFrom(value);
                  resetPage();
                }}
                onEndDateChange={(value) => {
                  setUpdatedTo(value);
                  resetPage();
                }}
              />
            </FilterDrawer>
          </div>

          <div className="relative flex flex-1 flex-col">
            <div className="relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-300">
              {loading ? (
                <SectionLoading />
              ) : (
                <DataTable
                  rows={roles}
                  getRowKey={(role) => role.id}
                  columns={roleLayout.columns}
                  columnLayout={roleLayout}
                  action={roleAction}
                  scrollerRef={scrollerRef}
                  scrollProps={dragEvents}
                  isDragging={isDragging}
                  emptyState={
                    <TableEmptyState
                      title={tr("No Workflow Roles Found")}
                      description={tr("We couldn't find workflow roles matching your filters. Try adjusting your search criteria.")}
                    />
                  }
                  pagination={
                    roles.length > 0 ? (
                      <TablePagination
                        currentPage={pagination.page}
                        totalPages={pagination.totalPages}
                        totalItems={pagination.total}
                        itemsPerPage={pagination.limit}
                        isLoading={loading}
                        onPageChange={loadRoles}
                        onItemsPerPageChange={(limit) =>
                          setPagination((current) => ({
                            ...current,
                            page: 1,
                            limit,
                          }))
                        }
                      />
                    ) : undefined
                  }
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <PortalDropdownMenu
        isOpen={Boolean(selectedRole)}
        onClose={close}
        position={position}
        minWidth={180}
      >
        <div className="py-1">
          {canManage && selectedRole && (
            <DropdownMenuItem
              icon={<IconPencilMinus className="h-4 w-4" />}
              onClick={() => {
                openEdit(selectedRole);
                close();
              }}
            >
              {tr("Edit Workflow Role")}
            </DropdownMenuItem>
          )}
        </div>
      </PortalDropdownMenu>
      <FormModal
        isOpen={!!form}
        onClose={() => setForm(null)}
        onConfirm={handleSave}
        title={form?.id ? tr("Edit Workflow Role") : tr("New Custom Workflow Role")}
        confirmText={form?.id ? "Save" : "Create"}
        isLoading={saving}
        size="md"
      >
        {form && <WorkflowRoleForm form={form} setForm={setForm} />}
      </FormModal>
      {signatureModal}
    </div>
  );
});
WorkflowRolesView.displayName = "WorkflowRolesView";

const MobileFilter: React.FC<{
  label: string;
  id: string;
  value: string;
  options: SelectOption[];
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onChange: (value: string) => void;
  getClassName: (active: boolean) => string;
}> = ({
  label,
  id,
  value,
  options,
  isExpanded,
  onToggle,
  onChange,
  getClassName,
}) => (
  <FilterAccordionItem
    label={label}
    isExpanded={isExpanded}
    onToggle={() => onToggle(id)}
  >
    <div className="grid grid-cols-1 gap-2 pb-4 pt-1">
      {options.map((option) => (
        <button
          key={String(option.value)}
          onClick={() => onChange(String(option.value))}
          className={getClassName(value === option.value)}
        >
          <span className="text-xs">{optionText(option)}</span>
          {value === option.value && (
            <Check className="h-4 w-4 text-emerald-500" />
          )}
        </button>
      ))}
    </div>
  </FilterAccordionItem>
);

const DateRangeFilter: React.FC<{
  label: string;
  id: string;
  startDate: string;
  endDate: string;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
}> = ({
  label,
  id,
  startDate,
  endDate,
  isExpanded,
  onToggle,
  onStartDateChange,
  onEndDateChange,
}) => (
  <FilterAccordionItem
    label={label}
    isExpanded={isExpanded}
    onToggle={() => onToggle(id)}
  >
    <div className="pb-4 pt-2">
      <DateRangePicker
        label={label}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={onStartDateChange}
        onEndDateChange={onEndDateChange}
        placeholder={`Select ${label.toLowerCase()}`}
        autoApply
      />
    </div>
  </FilterAccordionItem>
);

const SortHeader: React.FC<{
  label: string;
  field: SortField;
  sort: { field: SortField; direction: "asc" | "desc" };
  onSort: (field: SortField) => void;
}> = ({ label, field, sort, onSort }) => {
  const active = sort.field === field;
  return (
    <TableMarkup.HeaderCell
      onClick={() => onSort(field)}
      className="sticky top-0 z-20 cursor-pointer whitespace-nowrap border-b-2 border-slate-200 bg-slate-50 px-4 py-3 text-2xs font-bold uppercase tracking-wider text-slate-500 transition-colors hover:bg-slate-100 md:text-xs"
    >
      <div className="group flex w-full items-center justify-between gap-2">
        <span>{label}</span>
        <div className="flex shrink-0 flex-col">
          <ChevronUp
            className={cn(
              "-mb-1 h-3 w-3",
              active && sort.direction === "asc"
                ? "text-emerald-600"
                : "text-slate-400",
            )}
          />
          <ChevronDown
            className={cn(
              "h-3 w-3",
              active && sort.direction === "desc"
                ? "text-emerald-600"
                : "text-slate-400",
            )}
          />
        </div>
      </div>
    </TableMarkup.HeaderCell>
  );
};

const WorkflowRoleForm: React.FC<{
  form: WorkflowRoleFormState;
  setForm: React.Dispatch<React.SetStateAction<WorkflowRoleFormState | null>>;
}> = ({ form, setForm }) => (
  <div className="space-y-4">
    {!form.id && (
      <WarningBanner variant="info">{tr("This creates a catalog entry only. It does not grant permissions or change a workflow policy.")}</WarningBanner>
    )}
    <FormField label={tr("Code")} required>
      <input
        type="text"
        value={form.code}
        disabled={!!form.id}
        onChange={(event) => setForm({ ...form, code: event.target.value })}
        placeholder="CUSTOM_WORKFLOW_ROLE"
        className={inputClass}
      />
      {form.id && (
        <p className="mt-1.5 text-xs text-slate-500">
          {tr("Code is immutable once created. Rename the role through Label.")}
        </p>
      )}
    </FormField>
    <FormField label={tr("Label")} required>
      <input
        type="text"
        value={form.label}
        onChange={(event) => setForm({ ...form, label: event.target.value })}
        placeholder={tr("Custom Workflow Role")}
        className={inputClass}
      />
    </FormField>
    <FormField label={tr("Module")} required>
      <Select
        value={form.moduleKey}
        disabled={form.isSystem}
        onChange={(value) => setForm({ ...form, moduleKey: String(value) })}
        options={WORKFLOW_ROLE_MODULES}
        enableSearch={false}
        placeholder={tr("Select module...")}
      />
    </FormField>
    <FormField label={tr("Description")}>
      <textarea
        value={form.description}
        onChange={(event) =>
          setForm({ ...form, description: event.target.value })
        }
        rows={2}
        className={`${inputClass} h-auto resize-none py-2`}
        placeholder={tr("Enter description (optional)")}
      />
    </FormField>
    <div className="flex items-center gap-3">
      <Checkbox
        id="workflow-role-active"
        checked={form.active}
        disabled={form.isSystem}
        onChange={(checked) => setForm({ ...form, active: checked })}
        label={tr("Active")}
      />
      {form.isSystem && (
        <span className="text-2xs text-slate-400">
          <LockKeyhole className="mr-1 inline h-3 w-3" />
          {tr("System role cannot be deactivated")}
        </span>
      )}
    </div>
  </div>
);

const FormField: React.FC<{
  label: string;
  required?: boolean;
  children: React.ReactNode;
}> = ({ label, required, children }) => (
  <div>
    <label className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm capitalize">
      {label}
      {required && <span className="ml-1 text-red-500">*</span>}
    </label>
    {children}
  </div>
);
const inputClass =
  "h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400";
