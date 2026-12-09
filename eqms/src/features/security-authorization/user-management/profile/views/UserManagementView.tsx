import { optionText } from "@/components/ui/select/Select";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import { FilterSearchInput } from '@/components/ui/filter/FilterSearchInput';
import { dictionaryApi } from "@/api/dictionary";
import React, { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/toast";
import { SmartphoneNfc, Search, Plus, MoreVertical, KeyRound, Download, PauseCircle, RotateCcw, X, ChevronRight, Check, UserPen, SquareX, LockOpen } from "lucide-react";
import { IconBan, IconBrandTelegram, IconFilter2, IconLockOpen, IconMailUp, IconReload, IconRestore, IconUserEdit, IconUserX } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { userManagement } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { Select } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { cn } from "@/components/ui/utils";
import { ResetPasswordModal } from "@/features/security-authorization/user-management/profile/components/ResetPasswordModal";
import { ResetMfaModal } from "@/features/security-authorization/user-management/profile/components/ResetMfaModal";
import { passwordUserTokens } from "@/features/security-authorization/user-management/profile/components/passwordUserTokens";
import { UnlockAccountModal } from "@/features/security-authorization/user-management/profile/components/UnlockAccountModal";
import { SuspendModal } from "@/features/security-authorization/user-management/profile/components/SuspendModal";
import { TerminateModal } from "@/features/security-authorization/user-management/profile/components/TerminateModal";
import { ExpandUserAccessProfilesRow } from "@/features/security-authorization/user-management/profile/components/ExpandUserAccessProfilesRow";
import { User, UserRoleLabel, UserStatus, TableColumn } from "@/types/userManagement.types";
import { DEFAULT_COLUMNS, USER_STATUS_DESCRIPTIONS } from "@/features/security-authorization/user-management/constants";
import { formatDateNumeric } from "@/utils/format";
import { Avatar } from "@/components/ui/avatar";
import {
  FullPageLoading,
  SectionLoading,
} from "@/components/ui/loading/Loading";
import { useUserList } from "@/features/security-authorization/user-management/profile/hooks/useUserList";
import { usePortalDropdown, PortalDropdownPosition } from "@/hooks/usePortalDropdown";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import {
  FilterDrawer,
  FilterAccordionItem,
} from "@/components/ui/filter/FilterDrawer";
import { settingsApi } from "@/api/settings";
import type { UserActionCapabilitiesResponse } from "@/api/settings";
import { subscribeNotificationRealtime } from "@/lib/realtime/notificationRealtime";
import { DataTable, type DataTableAction, type DataTableColumn, type DataTableColumnLayout } from "@/components/ui/table/DataTable";
import { CustomColumnDrawer, useTableColumnPreferences } from "@/components/ui/table";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useBranding } from "@/components/branding/BrandLogo";
import { useLanguage, tr, getCatalogLanguage } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { ROUTES } from "@/config/routes";

// --- Main Component ---

/** The genders an account can hold; the values are the ones the server stores and filters by. */
const GENDER_OPTIONS = [
  { label: "All", value: "All" },
  { label: "Male", value: "Male" },
  { label: "Female", value: "Female" },
  { label: "Other", value: "Other" },
];

export const UserManagementView: React.FC = () => {
  const { tLabel } = useLanguage();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const toApiDate = (value: string) => {
    if (!value) return "";
    const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return value;
    const [, day, month, year] = match;
    return `${year}-${month}-${day}`;
  };

  const {
    users,
    filteredUsers,
    currentUsers,
    totalPages,
    totalItems,
    startIndex,
    availableDepartments,
    searchQuery,
    setSearchQuery,
    roleFilter,
    setRoleFilter,
    positionFilter,
    setPositionFilter,
    genderFilter,
    setGenderFilter,
    statusFilter,
    setStatusFilter,
    businessUnitFilter,
    setBusinessUnitFilter,
    departmentFilter,
    setDepartmentFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    setDateRange,
    lastUpdatedFrom,
    setLastUpdatedFrom,
    lastUpdatedTo,
    setLastUpdatedTo,
    setLastUpdatedRange,
    suspendFrom,
    setSuspendFrom,
    suspendTo,
    setSuspendTo,
    setSuspendRange,
    terminateFrom,
    setTerminateFrom,
    terminateTo,
    setTerminateTo,
    setTerminateRange,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    lookupAccessProfiles,
    lookupStatuses,
    lookupBusinessUnits,
    lookupDepartments,
    lookupPositions,
    suspendUser,
    terminateUser,
    reinstateUser,
    exportUsers,
    clearFilters,
    sortConfig,
    handleSort,
    isLoading,
    refreshUsers,
  } = useUserList();

  const customizableColumns = useMemo(() => [
    { id: "expand", label: "Expand", visible: true, order: 0, locked: true, pinned: true },
    ...DEFAULT_COLUMNS.map((column) => ({ ...column, order: column.order + 1, pinned: column.id === "no" ? true : column.pinned })),
  ], [getCatalogLanguage()]);
  const { columns, saveColumns, resetColumns } = useTableColumnPreferences("users.list", customizableColumns);
  // Pinning applies only to the desktop table; on mobile the table keeps its native touch scrolling.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const compactFilters = useBranding().compactDesktopFilters ?? false;
  const {
    openId: openDropdownId,
    position: dropdownPosition,
    getRef,
    toggle: handleDropdownToggle,
    close: closeDropdown,
  } = usePortalDropdown();
  const { navigateTo, isNavigating } = useNavigateWithLoading();
  const [resetMfaModal, setResetMfaModal] = useState({ isOpen: false, userId: "", userName: "" });
  const [resetPasswordModal, setResetPasswordModal] = useState({
    isOpen: false,
    userId: "",
    userName: "",
    userTokens: [] as string[],
  });
  const [suspendModal, setSuspendModal] = useState({
    isOpen: false,
    userId: "",
    userName: "",
  });
  const [terminateModal, setTerminateModal] = useState({
    isOpen: false,
    userId: "",
    userName: "",
  });
  const [reinstateModal, setReinstateModal] = useState({
    isOpen: false,
    userId: "",
    userName: "",
  });
  const [unlockModal, setUnlockModal] = useState({
    isOpen: false,
    userId: "",
    userName: "",
    userEmail: "",
  });
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["role", "status", "businessUnit", "department"]),
  );
  const [isDateFilterApplying, setIsDateFilterApplying] = useState(false);
  const [capabilityByUserId, setCapabilityByUserId] = useState<
    Record<string, UserActionCapabilitiesResponse>
  >({});
  const [expandedAccessProfileRowIds, setExpandedAccessProfileRowIds] = useState<Set<string>>(new Set());
  const shouldReduceMotion = useReducedMotion();
  const chevronTransitionConfig = useMemo(
    () => (shouldReduceMotion ? { duration: 0 } : { type: "spring" as const, stiffness: 90, damping: 16 }),
    [shouldReduceMotion],
  );
  const toggleAccessProfileRow = (userId: string) => {
    setExpandedAccessProfileRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  // One control, placed by breakpoint and filter mode (see the filter section and the table section below).
  const customizeDrawer = (
    <CustomColumnDrawer
      columns={columns}
      fixedColumns={[{ id: "action", label: "Action" }]}
      onApply={async (next) => {
        if (!(await saveColumns(next))) showToast({ type: "error", title: tr("Column layout not saved"), message: "The server did not accept the change. Please try again." });
      }}
      onReset={async () => {
        if (!(await resetColumns())) showToast({ type: "error", title: tr("Column layout not reset"), message: "The server did not accept the change. Please try again." });
      }}
      allowPin={isDesktop}
    />
  );

  /** One cell of the users table, by column id. */
  const renderUserCell = (user: User, columnId: string, index: number): React.ReactNode => {
    switch (columnId) {
      case "no":
        return <span className="text-slate-500 font-medium">{startIndex + index + 1}</span>;
      case "status": {
        const lockedOut = user.accountLocked && user.status === "Active";
        return (
          <Badge
            size="sm"
            color={lockedOut ? "red" : statusColor(user.status)}
            pill
            title={lockedOut ? tr("Login is locked out after too many failed attempts") : USER_STATUS_DESCRIPTIONS[user.status]}
          >
            {lockedOut ? "Locked" : user.status}
          </Badge>
        );
      }
      case "lastLogin":
        return (
          <span className={user.inactive ? "text-amber-700" : "text-slate-700"} title={user.inactive ? tr("Still Active: this is only a reminder that the account has not been used for a long time.") : undefined}>
            {user.lastLogin && user.lastLogin !== "Never" ? user.lastLogin : tr("Never signed in")}
            {typeof user.inactiveDays === "number" && (
              <span className="block text-2xs text-slate-500">
                {user.inactiveDays === 0 ? tr("Signed in today") : `${user.inactiveDays} ${tr("days since the last sign-in")}`}
              </span>
            )}
          </span>
        );
      case "role": {
        const profiles = user.accessProfileNames ?? [];
        if (profiles.length === 0) {
          return (
            <Badge size="sm" color="amber" title={tr("No Access Profile assigned -- this user cannot use any permission-gated function until one is granted.")}>
              {tr("Unassigned")}
            </Badge>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5">
            <Badge size="sm" color="slate">{profiles[0]}</Badge>
            {profiles.length > 1 && <span className="text-2xs text-slate-500 font-medium">+{profiles.length - 1}</span>}
          </span>
        );
      }
      case "gender":
        return user.gender ? tr(user.gender) : "—";
      case "fullName":
        return (
          <div className="flex items-center gap-2.5">
            <Avatar name={user.fullName || user.username || "User"} src={user.avatar} tone="brand" className="h-8 w-8" />
            <span className="font-medium text-slate-900">{user.fullName}</span>
          </div>
        );
      case "employeeCode":
        return (
          <span
            className="font-medium text-emerald-600 cursor-pointer hover:underline"
            onClick={() => navigateTo(ROUTES.SETTINGS.USERS_PROFILE(user.id))}
          >
            {user.employeeCode}
          </span>
        );
      case "suspendedUntil":
        return user.suspendedUntil ? formatDateNumeric(user.suspendedUntil) : "-";
      case "terminationDate":
        return user.terminationDate ? formatDateNumeric(user.terminationDate) : "-";
      case "lastUpdated":
        return user.lastUpdated || "-";
      default:
        return String(user[columnId as keyof User] ?? "");
    }
  };

  const userColumns: DataTableColumn<User>[] = customizableColumns.map((column) =>
    column.id === "expand"
      ? {
          id: "expand",
          header: "",
          label: "Expand",
          locked: true,
          headerClassName: "w-9 px-2",
          cellClassName: "px-2 text-center",
          cell: (user) => {
            const expanded = expandedAccessProfileRowIds.has(user.id);
            return (
              <button
                type="button"
                onClick={() => toggleAccessProfileRow(user.id)}
                aria-label={tr(expanded ? "Collapse" : "Expand")}
                aria-expanded={expanded}
                className="flex items-center justify-center h-5 w-5 md:h-6 md:w-6 rounded-lg hover:bg-slate-200 transition-colors mx-auto"
              >
                <motion.span
                  animate={{ rotate: expanded ? 90 : 0 }}
                  transition={chevronTransitionConfig}
                  className="inline-flex items-center justify-center"
                >
                  <ChevronRight className="h-3.5 w-3.5 md:h-4 md:w-4 text-slate-500" />
                </motion.span>
              </button>
            );
          },
        }
      : {
          id: column.id,
          header: column.label,
          label: column.label,
          locked: column.locked,
          cell: (user, index) => renderUserCell(user, column.id, index),
          sort: column.id === "no"
            ? undefined
            : { direction: sortConfig.key === column.id ? sortConfig.direction : undefined, onSort: () => handleSort(column.id) },
        },
  );
  // The saved layout of this table (key "users.list") decides the order, the hidden and the pinned columns on desktop;
  // a phone always shows the default layout, without pinning. The chevron column is always there.
  const layoutColumns = (isDesktop ? columns : customizableColumns)
    .filter((column) => column.visible || column.id === "expand")
    .sort((a, b) => a.order - b.order);
  const userColumnById = new Map(userColumns.map((column) => [column.id, column]));
  const userColumnLayout: DataTableColumnLayout<User> = {
    columns: layoutColumns
      .map((column) => userColumnById.get(column.id))
      .filter((column): column is DataTableColumn<User> => column !== undefined),
    pinnedIds: isDesktop ? layoutColumns.filter((column) => column.pinned).map((column) => column.id) : [],
  };
  const userAction: DataTableAction<User> = {
    header: "Action",
    cell: (user) => (
      <button
        ref={getRef(user.id)}
        onClick={(e) => handleActionMenuToggle(user.id, e)}
        aria-label={tr("More actions")}
        className="inline-flex items-center justify-center h-7 w-7 md:h-8 md:w-8 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
      >
        <MoreVertical className="h-3.5 w-3.5 md:h-4 md:w-4" />
      </button>
    ),
  };

  const handleResetPassword = (user: User) => {
    setResetPasswordModal({
      isOpen: true,
      userId: user.id,
      userName: user.fullName,
      userTokens: passwordUserTokens(user),
    });
    closeDropdown();
  };

  const handleResetMfa = (user: User) => {
    setResetMfaModal({ isOpen: true, userId: user.id, userName: user.fullName });
    closeDropdown();
  };

  const handleSuspend = (user: User) => {
    setSuspendModal({ isOpen: true, userId: user.id, userName: user.fullName });
    closeDropdown();
  };

  const handleTerminate = (user: User) => {
    setTerminateModal({
      isOpen: true,
      userId: user.id,
      userName: user.fullName,
    });
    closeDropdown();
  };

  const handleReinstate = (user: User) => {
    setReinstateModal({
      isOpen: true,
      userId: user.id,
      userName: user.fullName,
    });
    closeDropdown();
  };

  const confirmSuspend = (reason: string, suspendedUntil: string, signatureToken: string, suspensionKind?: "LONG_LEAVE" | "OTHER") => {
    suspendUser(
      suspendModal.userId,
      suspendModal.userName,
      reason,
      suspendedUntil,
      signatureToken,
      suspensionKind,
    );
    setSuspendModal({ isOpen: false, userId: "", userName: "" });
  };

  const confirmTerminate = (reason: string, terminationDate: string, signatureToken: string) => {
    terminateUser(
      terminateModal.userId,
      terminateModal.userName,
      reason,
      terminationDate,
      signatureToken,
    );
    setTerminateModal({ isOpen: false, userId: "", userName: "" });
  };

  const confirmReinstate = () => {
    reinstateUser(reinstateModal.userId, reinstateModal.userName);
    setReinstateModal({ isOpen: false, userId: "", userName: "" });
  };

  const handleUnlock = (user: User) => {
    setUnlockModal({ isOpen: true, userId: user.id, userName: user.fullName, userEmail: user.email });
    closeDropdown();
  };

  const loadUserCapabilities = async (userId: string) => {
    try {
      const capabilities = await settingsApi.getUserCapabilities(userId);
      setCapabilityByUserId((prev) => ({ ...prev, [userId]: capabilities }));
    } catch {
      setCapabilityByUserId((prev) => ({
        ...prev,
        [userId]: {
          userId,
          actions: {},
        },
      }));
    }
  };

  const handleActionMenuToggle = (
    userId: string,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    // The list already carries what this user may do with the account: no request, and the menu opens with its items decided. The request is only
    // for a row that came without it.
    if (!users.find((u) => u.id === userId)?.capabilities && !capabilityByUserId[userId]) {
      void loadUserCapabilities(userId);
    }
    handleDropdownToggle(userId, event, { menuWidth: 240, menuHeight: 500 });
  };

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };

  const getOptionClassName = (isActive: boolean) =>
    cn(
      "w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all",
      isActive
        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
        : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50",
    );

  const applyDateRange = (
    applyFn: (startDate: string, endDate: string) => void,
    startDate: string,
    endDate: string,
  ) => {
    setIsDateFilterApplying(true);
    applyFn(startDate, endDate);
  };

  React.useEffect(() => {
    if (isDateFilterApplying && !isLoading) {
      setIsDateFilterApplying(false);
    }
  }, [isDateFilterApplying, isLoading]);

  return (
    <div className="space-y-6 w-full flex-1 flex flex-col">
      {/* Header */}
      <TableExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        dataset="users"
        title={tr("Users")}
        totalRecords={totalItems}
        onExport={exportUsers}
      />

      <PageHeader
        title={tr("User Management")}
        breadcrumbItems={userManagement()}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              className="flex items-center gap-2 whitespace-nowrap"
              onClick={() => setIsExportOpen(true)}
            >
              <Download className="h-4 w-4" />
              {tr("Export")}
            </Button>
            <Button
              size="sm"
              className="flex items-center gap-2 whitespace-nowrap"
              onClick={() => navigateTo(ROUTES.SETTINGS.USERS_ADD)}
            >
              <Plus className="h-4 w-4" />
              {tr("Add User")}
            </Button>
          </>
        }
      />

      {/* Unified Content Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
        {/* Filter Section */}
        <div className="compact-filter-section px-4 pt-4 md:p-5 flex flex-col">
          <div className="px-1.5 -mx-1.5 pb-1.5 -mb-1.5">
            <div className="flex md:hidden flex-col gap-1.5 w-full mb-4">
              <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">
                {tr("Search")}
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Search className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                    type="text"
                    placeholder={tr("Search by name, username, email...")}
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="block w-full pl-10 pr-9 h-10 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => {
                        setSearchQuery("");
                        setCurrentPage(1);
                      }}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <Button
                  variant="outline"
                  onClick={() => setIsFilterDrawerOpen(true)}
                  className="whitespace-nowrap gap-2"
                >
                  <IconFilter2 className="h-4 w-4" />
                  {tr("Filters")}
                </Button>
              </div>
            </div>

<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{customizeDrawer}</div>}
  search={
    <FilterSearchInput
      aria-label={tr("Search")}
      value={searchQuery}
      onChange={(value) => {
        setSearchQuery(value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search by name, username, email...")}
    />
  }
  filters={[
    {
      id: "roleFilter",
      label: tr("Access Profile"),
      value: String(roleFilter),
      options: [{ label: "All", value: "All" }, ...lookupAccessProfiles],
      onChange: (value) => setRoleFilter(value as UserRoleLabel | "All"),
    },
    {
      id: "statusFilter",
      label: "Status",
      value: String(statusFilter),
      options: [{ label: "All", value: "All" }, ...lookupStatuses],
      onChange: (value) => setStatusFilter(value as UserStatus | "All"),
    },
    {
      id: "businessUnitFilter",
      label: tr("Business Unit"),
      value: String(businessUnitFilter),
      resetOnChange: { departmentFilter: "All" },
      options: [{ label: "All", value: "All" }, ...lookupBusinessUnits],
      onChange: (value) => {
        setBusinessUnitFilter(value);
        setDepartmentFilter("All");
      },
    },
    {
      id: "departmentFilter",
      label: "Department",
      value: String(departmentFilter),
      dependsOn: ["businessUnitFilter"],
      searchOptions: async (draft, query) => {
        const departments = await dictionaryApi.getDepartments();
        return departments
          .filter(
            (dept) =>
              (draft.businessUnitFilter === "All" ||
                dept.businessUnit === draft.businessUnitFilter) &&
              dept.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
          )
          .map((dept) => ({ raw: true, label: dept.name, value: dept.name }));
      },
      options: [{ label: "All", value: "All" }],
      getOptions: () => [{ label: "All", value: "All" }],
      onChange: setDepartmentFilter,
    },
    {
      id: "positionFilter",
      label: "Position",
      value: String(positionFilter),
      options: [{ label: "All", value: "" }, ...lookupPositions],
      onChange: (value) => setPositionFilter(value),
    },
    {
      id: "genderFilter",
      label: "Gender",
      value: genderFilter,
      options: GENDER_OPTIONS,
      onChange: setGenderFilter,
    },
  ]}
  dates={[
    {
      id: "dateFrom",
      label: tr("Created Date Range"),
      from: dateFrom,
      to: dateTo,
      onFromChange: (value) => setDateFrom(toApiDate(value)),
      onToChange: (value) => setDateTo(toApiDate(value)),
      onApply: ({ startDate, endDate }) =>
        applyDateRange(setDateRange, toApiDate(startDate), toApiDate(endDate)),
    },
    {
      id: "lastUpdatedFrom",
      label: tr("Last Updated Range"),
      from: lastUpdatedFrom,
      to: lastUpdatedTo,
      onFromChange: (value) => setLastUpdatedFrom(toApiDate(value)),
      onToChange: (value) => setLastUpdatedTo(toApiDate(value)),
      onApply: ({ startDate, endDate }) =>
        applyDateRange(setLastUpdatedRange, toApiDate(startDate), toApiDate(endDate)),
    },
    {
      id: "suspendFrom",
      label: tr("Suspended Until Range"),
      from: suspendFrom,
      to: suspendTo,
      onFromChange: (value) => setSuspendFrom(toApiDate(value)),
      onToChange: (value) => setSuspendTo(toApiDate(value)),
      onApply: ({ startDate, endDate }) =>
        applyDateRange(setSuspendRange, toApiDate(startDate), toApiDate(endDate)),
    },
    {
      id: "terminateFrom",
      label: tr("Termination Date Range"),
      from: terminateFrom,
      to: terminateTo,
      onFromChange: (value) => setTerminateFrom(toApiDate(value)),
      onToChange: (value) => setTerminateTo(toApiDate(value)),
      onApply: ({ startDate, endDate }) =>
        applyDateRange(setTerminateRange, toApiDate(startDate), toApiDate(endDate)),
    },
  ]}
>
<div className="hidden md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
              <div className="w-full">
                <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block transition-colors capitalize">
                  {tr("Search")}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none transition-colors">
                    <Search className="h-4 w-4 text-slate-400 transition-colors" />
                  </div>
                  <input
                    type="text"
                    placeholder={tr("Search by name, username, email...")}
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="block w-full pl-10 pr-10 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-all placeholder:text-slate-400"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <Select
                label={tr("Access Profile")}
                value={roleFilter}
                onChange={(value) => setRoleFilter(value as UserRoleLabel | "All")}
                options={[
                  { label: "All", value: "All" },
                  ...lookupAccessProfiles,
                ]}
              />

              {/* Status Filter */}
              <Select
                label={tr("Status")}
                value={statusFilter}
                onChange={(value) =>
                  setStatusFilter(value as UserStatus | "All")
                }
                options={[
                  { label: "All", value: "All" },
                  ...lookupStatuses,
                ]}
              />

              {/* Business Unit Filter */}
              <Select
                label={tr("Business Unit")}
                value={businessUnitFilter}
                onChange={(value) => {
                  setBusinessUnitFilter(value);
                  setDepartmentFilter("All");
                }}
                options={[
                  { label: "All", value: "All" },
                  ...lookupBusinessUnits,
                ]}
              />

              {/* Department Filter */}
              <Select
                label={tr("Department")}
                value={departmentFilter}
                onChange={setDepartmentFilter}
                options={availableDepartments.map((dept) => ({
                  label: dept,
                  value: dept,
                }))}
              />

              {/* Position Filter */}
              <Select
                label={tr("Position")}
                value={positionFilter}
                onChange={(value) => setPositionFilter(value)}
                options={[
                  { label: "All", value: "" },
                  ...lookupPositions,
                ]}
                placeholder={tr("All")}
              />

              {/* Gender Filter */}
              <Select
                label={tr("Gender")}
                value={genderFilter}
                onChange={setGenderFilter}
                options={GENDER_OPTIONS}
              />

              {/* Created Date Range Filter */}
              <DateRangePicker
                label={tr("Created Date Range")}
                startDate={dateFrom}
                endDate={dateTo}
                onStartDateChange={(value) => setDateFrom(toApiDate(value))}
                onEndDateChange={(value) => setDateTo(toApiDate(value))}
                onApply={({ startDate, endDate }) =>
                  applyDateRange(
                    setDateRange,
                    toApiDate(startDate),
                    toApiDate(endDate),
                  )
                }
                applyLoading={isDateFilterApplying}
                placeholder={tr("Select date range")}
              />

              <DateRangePicker
                label={tr("Last Updated Range")}
                startDate={lastUpdatedFrom}
                endDate={lastUpdatedTo}
                onStartDateChange={(value) =>
                  setLastUpdatedFrom(toApiDate(value))
                }
                onEndDateChange={(value) => setLastUpdatedTo(toApiDate(value))}
                onApply={({ startDate, endDate }) =>
                  applyDateRange(
                    setLastUpdatedRange,
                    toApiDate(startDate),
                    toApiDate(endDate),
                  )
                }
                applyLoading={isDateFilterApplying}
                placeholder={tr("Select date range")}
              />

              {/* Suspended Until Range Filter */}
              <DateRangePicker
                label={tr("Suspended Until Range")}
                startDate={suspendFrom}
                endDate={suspendTo}
                onStartDateChange={(value) => setSuspendFrom(toApiDate(value))}
                onEndDateChange={(value) => setSuspendTo(toApiDate(value))}
                onApply={({ startDate, endDate }) =>
                  applyDateRange(
                    setSuspendRange,
                    toApiDate(startDate),
                    toApiDate(endDate),
                  )
                }
                applyLoading={isDateFilterApplying}
                placeholder={tr("Select date range")}
              />

              {/* Termination Date Range Filter */}
              <DateRangePicker
                label={tr("Termination Date Range")}
                startDate={terminateFrom}
                endDate={terminateTo}
                onStartDateChange={(value) =>
                  setTerminateFrom(toApiDate(value))
                }
                onEndDateChange={(value) => setTerminateTo(toApiDate(value))}
                onApply={({ startDate, endDate }) =>
                  applyDateRange(
                    setTerminateRange,
                    toApiDate(startDate),
                    toApiDate(endDate),
                  )
                }
                applyLoading={isDateFilterApplying}
                placeholder={tr("Select date range")}
              />

              <div className="filter-actions flex items-end gap-2">
                <ClearFiltersButton onClearSearch={() => setSearchQuery("")} onClear={clearFilters}  disabled={!hasFilterValue(searchQuery, roleFilter, positionFilter, genderFilter, statusFilter, businessUnitFilter, departmentFilter, dateFrom, dateTo, lastUpdatedFrom, lastUpdatedTo, suspendFrom, suspendTo, terminateFrom, terminateTo)} />
                {customizeDrawer}
              </div>
            </div>
</ConfiguredDesktopFilters>
          </div>
        </div>

        {/* Table Section */}
        <div className="px-4 md:px-5 pb-4 md:pb-5 flex-1 flex flex-col relative">
          {isLoading && (
            <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center transition-all duration-300">
              <SectionLoading text="Searching..." minHeight="150px" />
            </div>
          )}

          <div className="overflow-hidden flex flex-col flex-1 transition-all duration-300 relative">
            <DataTable<User>
              rows={currentUsers}
              getRowKey={(user) => user.id}
              columns={userColumns}
              columnLayout={userColumnLayout}
              action={userAction}
              isLoading={isLoading}
              expandedRow={{
                isExpanded: (user) => expandedAccessProfileRowIds.has(user.id),
                render: (user) => (
                  <ExpandUserAccessProfilesRow
                    userId={user.id}
                    accessProfileNames={user.accessProfileNames ?? []}
                    isExpanded={true}
                    totalColumnsCount={userColumnLayout.columns.length + 1}
                  />
                ),
                asRow: false,
              }}
              emptyState={
                <TableEmptyState
                  title={tr("No Users Found")}
                  description={tr("We couldn't find any users matching your filters. Try adjusting your search criteria.")}
                />
              }
              pagination={
                <TablePagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={setItemsPerPage}
                  showItemCount={true}
                />
              }
            />
          </div>
        </div>
      </div>

      {/* Status Legend */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full p-4 md:p-5">
        <p className="text-xs sm:text-sm font-medium text-slate-700 mb-3">{tr("Account Status Meaning")}</p>
        <div className="flex flex-col gap-2.5">
          {(Object.keys(USER_STATUS_DESCRIPTIONS) as UserStatus[]).map((status) => (
            <div key={status} className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-1.5 h-1.5 w-1.5 rounded-full shrink-0",
                  status === "Active"
                    ? "bg-emerald-500"
                    : status === "Inactive"
                      ? "bg-slate-400"
                      : status === "Pending"
                        ? "bg-amber-500"
                        : status === "Suspended"
                          ? "bg-orange-500"
                          : "bg-red-500"
                )}
              />
              <p className="text-2xs sm:text-xs text-slate-500 leading-snug">
                <span className="font-medium text-slate-700">{tr(status)}</span> — {tr(USER_STATUS_DESCRIPTIONS[status])}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Action Menu */}
      <UserActionMenu
        isOpen={openDropdownId !== null}
        onClose={closeDropdown}
        position={dropdownPosition}
        user={users.find((u) => u.id === openDropdownId)}
        capabilities={
          openDropdownId
            ? (users.find((u) => u.id === openDropdownId)?.capabilities ?? capabilityByUserId[openDropdownId])
            : undefined
        }
        onViewProfile={(id) => navigateTo(ROUTES.SETTINGS.USERS_PROFILE(id))}
        onResetPassword={handleResetPassword}
        onResetMfa={handleResetMfa}
        onSuspend={handleSuspend}
        onTerminate={handleTerminate}
        onReinstate={handleReinstate}
        onUnlock={handleUnlock}
      />

      {/* Reset Password Modal */}
      <ResetPasswordModal
        isOpen={resetPasswordModal.isOpen}
        onClose={() =>
          setResetPasswordModal({ isOpen: false, userId: "", userName: "", userTokens: [] })
        }
        userId={resetPasswordModal.userId}
        userName={resetPasswordModal.userName}
        userTokens={resetPasswordModal.userTokens}
      />

      <ResetMfaModal
        isOpen={resetMfaModal.isOpen}
        onClose={() => setResetMfaModal({ isOpen: false, userId: "", userName: "" })}
        userId={resetMfaModal.userId}
        userName={resetMfaModal.userName}
      />

      {/* Suspend Modal */}
      <SuspendModal
        isOpen={suspendModal.isOpen}
        onClose={() =>
          setSuspendModal({ isOpen: false, userId: "", userName: "" })
        }
        onConfirm={confirmSuspend}
        userName={suspendModal.userName}
      />

      {/* Terminate Modal */}
      <TerminateModal
        isOpen={terminateModal.isOpen}
        onClose={() =>
          setTerminateModal({ isOpen: false, userId: "", userName: "" })
        }
        onConfirm={confirmTerminate}
        userName={terminateModal.userName}
      />

      {/* Reinstate Modal */}
      <AlertModal
        isOpen={reinstateModal.isOpen}
        onClose={() =>
          setReinstateModal({ isOpen: false, userId: "", userName: "" })
        }
        onConfirm={confirmReinstate}
        type="confirm"
        title={tr("Reinstate User")}
        description={`Are you sure you want to reinstate ${reinstateModal.userName}? Their account will be set to Active.`}
        confirmText={tr("Yes, Reinstate")}
        cancelText="Cancel"
        showCancel
      />

      {/* Unlock Account Modal */}
      <UnlockAccountModal
        isOpen={unlockModal.isOpen}
        onClose={() => setUnlockModal({ isOpen: false, userId: "", userName: "", userEmail: "" })}
        userId={unlockModal.userId}
        userName={unlockModal.userName}
        userEmail={unlockModal.userEmail}
        onSuccess={() => refreshUsers()}
      />

      {isNavigating && <FullPageLoading text="Loading..." />}

      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={() => {
          clearFilters();
          setCurrentPage(1);
        }}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem
          label={tr("Access Profile")}
          isExpanded={expandedSections.has("role")}
          onToggle={() => toggleSection("role")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "All" }, ...lookupAccessProfiles].map(
              (opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setRoleFilter(opt.value as UserRoleLabel | "All");
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(roleFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {roleFilter === opt.value && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ),
            )}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Position")}
          isExpanded={expandedSections.has("position")}
          onToggle={() => toggleSection("position")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "" }, ...lookupPositions].map(
              (opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setPositionFilter(opt.value);
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(positionFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {positionFilter === opt.value && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ),
            )}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Gender")}
          isExpanded={expandedSections.has("gender")}
          onToggle={() => toggleSection("gender")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {GENDER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setGenderFilter(opt.value)}
                className={getOptionClassName(genderFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {genderFilter === opt.value && (
                  <Check size={16} className="text-emerald-500" />
                )}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Status")}
          isExpanded={expandedSections.has("status")}
          onToggle={() => toggleSection("status")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {[{ label: "All", value: "All" }, ...lookupStatuses].map(
              (opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setStatusFilter(opt.value as UserStatus | "All");
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(statusFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {statusFilter === opt.value && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ),
            )}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Business Unit")}
          isExpanded={expandedSections.has("businessUnit")}
          onToggle={() => toggleSection("businessUnit")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {["All", ...lookupBusinessUnits.map((unit) => unit.value)].map(
              (unit) => (
                <button
                  key={unit}
                  onClick={() => {
                    setBusinessUnitFilter(unit);
                    setDepartmentFilter("All");
                    setCurrentPage(1);
                  }}
                  className={getOptionClassName(businessUnitFilter === unit)}
                >
                  <span className="text-xs">
                    {unit === "All"
                      ? "All"
                      : lookupBusinessUnits.find((item) => item.value === unit)
                          ?.label || unit}
                  </span>
                  {businessUnitFilter === unit && (
                    <Check size={16} className="text-emerald-500" />
                  )}
                </button>
              ),
            )}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Department")}
          isExpanded={expandedSections.has("department")}
          onToggle={() => toggleSection("department")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {availableDepartments.map((dept) => (
              <button
                key={dept}
                onClick={() => {
                  setDepartmentFilter(dept);
                  setCurrentPage(1);
                }}
                className={getOptionClassName(departmentFilter === dept)}
              >
                <span className="text-xs">{dept}</span>
                {departmentFilter === dept && (
                  <Check size={16} className="text-emerald-500" />
                )}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Created Date Range")}
          isExpanded={expandedSections.has("createdDate")}
          onToggle={() => toggleSection("createdDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
              startDate={dateFrom}
              endDate={dateTo}
              onStartDateChange={(value) => {
                setDateFrom(toApiDate(value));
                setCurrentPage(1);
              }}
              onEndDateChange={(value) => {
                setDateTo(toApiDate(value));
                setCurrentPage(1);
              }}
              onApply={({ startDate, endDate }) =>
                applyDateRange(
                  setDateRange,
                  toApiDate(startDate),
                  toApiDate(endDate),
                )
              }
              applyLoading={isDateFilterApplying}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Last Updated Range")}
          isExpanded={expandedSections.has("lastUpdated")}
          onToggle={() => toggleSection("lastUpdated")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
              startDate={lastUpdatedFrom}
              endDate={lastUpdatedTo}
              onStartDateChange={(value) =>
                setLastUpdatedFrom(toApiDate(value))
              }
              onEndDateChange={(value) => setLastUpdatedTo(toApiDate(value))}
              onApply={({ startDate, endDate }) =>
                applyDateRange(
                  setLastUpdatedRange,
                  toApiDate(startDate),
                  toApiDate(endDate),
                )
              }
              applyLoading={isDateFilterApplying}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Suspended Until Range")}
          isExpanded={expandedSections.has("suspendDate")}
          onToggle={() => toggleSection("suspendDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
              startDate={suspendFrom}
              endDate={suspendTo}
              onStartDateChange={(value) => {
                setSuspendFrom(toApiDate(value));
                setCurrentPage(1);
              }}
              onEndDateChange={(value) => {
                setSuspendTo(toApiDate(value));
                setCurrentPage(1);
              }}
              onApply={({ startDate, endDate }) =>
                applyDateRange(
                  setSuspendRange,
                  toApiDate(startDate),
                  toApiDate(endDate),
                )
              }
              applyLoading={isDateFilterApplying}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Termination Date Range")}
          isExpanded={expandedSections.has("terminationDate")}
          onToggle={() => toggleSection("terminationDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label=""
              startDate={terminateFrom}
              endDate={terminateTo}
              onStartDateChange={(value) => {
                setTerminateFrom(toApiDate(value));
                setCurrentPage(1);
              }}
              onEndDateChange={(value) => {
                setTerminateTo(toApiDate(value));
                setCurrentPage(1);
              }}
              onApply={({ startDate, endDate }) =>
                applyDateRange(
                  setTerminateRange,
                  toApiDate(startDate),
                  toApiDate(endDate),
                )
              }
              applyLoading={isDateFilterApplying}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>
      </FilterDrawer>
    </div>
  );
};

interface UserActionMenuProps {
  isOpen: boolean;
  onClose: () => void;
  position: PortalDropdownPosition;
  user: User | undefined;
  capabilities?: UserActionCapabilitiesResponse;
  onViewProfile: (id: string) => void;
  onResetPassword: (user: User) => void;
  onResetMfa: (user: User) => void;
  onSuspend: (user: User) => void;
  onTerminate: (user: User) => void;
  onReinstate: (user: User) => void;
  onUnlock: (user: User) => void;
}

const UserActionMenu: React.FC<UserActionMenuProps> = ({
  isOpen,
  onClose,
  position,
  user,
  capabilities,
  onViewProfile,
  onResetPassword,
  onResetMfa,
  onSuspend,
  onTerminate,
  onReinstate,
  onUnlock,
}) => {
  if (!user) return null;

  const isTerminated = user.status === "Terminated";
  const isSuspended = user.status === "Suspended";
  const can = (action: string) =>
    Boolean(capabilities?.actions?.[action]?.allowed);
  const reason = (action: string) =>
    capabilities?.actions?.[action]?.reason ||
    "Action is not currently allowed";
  const mutationCapabilityLoaded = Boolean(capabilities);

  return (
    <PortalDropdownMenu
      isOpen={isOpen}
      onClose={onClose}
      position={position}
      minWidth={240}
    >
      <div className="py-1 whitespace-nowrap">
        <button
          onClick={() => {
            onClose();
            onViewProfile(user.id);
          }}
          disabled={mutationCapabilityLoaded && !can("view")}
          title={
            mutationCapabilityLoaded && !can("view")
              ? reason("view")
              : undefined
          }
          className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
        >
          <IconUserEdit className="h-4 w-4 shrink-0" />
          <span className="font-medium text-slate-500">{tr("View/Edit Profile")}</span>
        </button>
        {!isTerminated && (
          <button
            onClick={() => {
              if (!can("resetPassword")) return;
              onClose();
              onResetPassword(user);
            }}
            disabled={!can("resetPassword")}
            title={!can("resetPassword") ? reason("resetPassword") : undefined}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors",
              !can("resetPassword") &&
                "opacity-50 cursor-not-allowed hover:bg-transparent",
            )}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">{tr("Reset Password")}</span>
          </button>
        )}
        {!isTerminated && can("resetMfa") && (
          <button
            onClick={() => {
              onClose();
              onResetMfa(user);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <SmartphoneNfc className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">{tr("Reset MFA")}</span>
          </button>
        )}

        {!isTerminated && !isSuspended && (
          <button
            onClick={() => {
              if (!can("suspend")) return;
              onClose();
              onSuspend(user);
            }}
            disabled={!can("suspend")}
            title={!can("suspend") ? reason("suspend") : undefined}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors",
              !can("suspend") &&
                "opacity-50 cursor-not-allowed hover:bg-transparent",
            )}
          >
            <PauseCircle className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">{tr("Suspend Account")}</span>
          </button>
        )}
        {!isTerminated && (
          <button
            onClick={() => {
              if (!can("terminate")) return;
              onClose();
              onTerminate(user);
            }}
            disabled={!can("terminate")}
            title={!can("terminate") ? reason("terminate") : undefined}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors",
              !can("terminate") &&
                "opacity-50 cursor-not-allowed hover:bg-transparent",
            )}
          >
            <IconUserX className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">
              {tr("Terminate Account")}
            </span>
          </button>
        )}
        {(isSuspended || isTerminated) && (
          <button
            onClick={() => {
              if (!can("reinstate")) return;
              onClose();
              onReinstate(user);
            }}
            disabled={!can("reinstate")}
            title={!can("reinstate") ? reason("reinstate") : undefined}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors",
              !can("reinstate") &&
                "opacity-50 cursor-not-allowed hover:bg-transparent",
            )}
          >
            <IconReload className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">{tr("Reinstate User")}</span>
          </button>
        )}
        {user.accountLocked && (
          <button
            onClick={() => {
              if (!can("unlock")) return;
              onClose();
              onUnlock(user);
            }}
            disabled={!can("unlock")}
            title={!can("unlock") ? reason("unlock") : undefined}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors",
              !can("unlock") &&
                "opacity-50 cursor-not-allowed hover:bg-transparent",
            )}
          >
            <IconLockOpen className="h-4 w-4 shrink-0" />
            <span className="font-medium text-slate-500">{tr("Unlock Account")}</span>
          </button>
        )}
      </div>
    </PortalDropdownMenu>
  );
};
