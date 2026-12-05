import { optionText } from "@/components/ui/select/Select";
import { useViewState } from "@/hooks/useViewState";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronDown, ChevronUp, ClipboardCheck, MoreVertical, Search, X } from "lucide-react";
import { IconFilter2 } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { FormSection } from "@/components/ui/form/FormSection";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { Avatar } from "@/components/ui/avatar";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast/Toast";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { settingsApi } from "@/api/settings";
import type {
  AccessReviewCampaignDetail,
  AccessReviewCampaignSummary,
  AccessReviewItem,
  AccessReviewListOption,
} from "@/api/settings";
import { accessReview as accessReviewBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { ROUTES } from "@/config/routes";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { useDebounce } from "@/hooks/useDebounce";
import { useLocalizationPreferences } from "@/hooks/useLocalizationPreferences";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { formatDateTime, formatDateUS } from "@/utils/format";
import {
  IconCheck,
  IconCircleMinus,
  IconPencilMinus,
} from "@tabler/icons-react";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";

const DECISIONS: {
  value: AccessReviewItem["decision"];
  label: string;
  color: string;
}[] = [
  { value: "CONFIRMED", label: "Confirm", color: "emerald" },
  { value: "MODIFY_REQUESTED", label: "Modify", color: "amber" },
  { value: "REVOKE_REQUESTED", label: "Revoke", color: "red" },
];

const ITEM_COLUMNS: { key: string; label: string; sortable: boolean }[] = [
  { key: "employeeCode", get label() { return tr("Employee ID"); }, sortable: true },
  { key: "fullName", label: "User", sortable: true },
  { key: "username", label: "User Name", sortable: true },
  { key: "userStatus", label: "Status", sortable: true },
  { key: "accessProfiles", get label() { return tr("Access Profiles"); }, sortable: true },
  { key: "permissionCount", label: "Permissions", sortable: true },
  { key: "lastSignIn", get label() { return tr("Last Sign-in"); }, sortable: false },
  { key: "mfa", label: "MFA", sortable: false },
  { key: "timeLimited", get label() { return tr("Time-limited Until"); }, sortable: false },
  { key: "sod", get label() { return tr("SoD Conflicts"); }, sortable: false },
  { key: "flags", label: "Flags", sortable: false },
  { key: "decision", label: "Decision", sortable: true },
  { key: "decidedAt", label: "Decided", sortable: true },
];

const labelClass = "text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block";
const textareaClass =
  "w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400 resize-none";

const statusBadge = (status: AccessReviewCampaignSummary["status"]) =>
  statusColor(status);

const userStatusBadge = (status?: string | null) => {
  switch (status?.toUpperCase()) {
    case "ACTIVE":
      return "emerald";
    case "SUSPENDED":
      return "amber";
    case "INACTIVE":
    case "TERMINATED":
      return "red";
    default:
      return "slate";
  }
};

const DecisionModal: React.FC<{
  item: AccessReviewItem | null;
  decision: AccessReviewItem["decision"] | null;
  saving: boolean;
  note: string;
  onNoteChange: (v: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ item, decision, saving, note, onNoteChange, onClose, onConfirm }) => {
  if (!item || !decision) return null;
  const label =
    decision === "REVOKE_REQUESTED"
      ? "Revoke"
      : decision === "MODIFY_REQUESTED"
        ? "Modify"
        : "Confirm";
  return (
    <FormModal
      isOpen={Boolean(item && decision)}
      onClose={onClose}
      onConfirm={onConfirm}
      title={`${label} Access for ${item.fullName ?? item.username}`}
      description={
        decision === "CONFIRMED"
          ? tr("Confirm that this user's current access is appropriate.")
          : decision === "MODIFY_REQUESTED"
            ? tr("Flag this user's access for modification.")
            : tr("Flag this user's access for revocation.")
      }
      confirmText={label}
      cancelText="Cancel"
      showCancel
      isLoading={saving}
      confirmVariant={
        decision === "REVOKE_REQUESTED" ? "destructive" : "default"
      }
      size="lg"
    >
      <div>
        <label className={labelClass}>
          {tr("Note")}{" "}
          {decision !== "CONFIRMED" && (
            <span className="font-normal text-slate-400 text-xs">
              {tr("(optional)")}
            </span>
          )}
        </label>
        <textarea
          className={textareaClass}
          rows={2}
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder={tr("Reviewer note…")}
        />
      </div>
    </FormModal>
  );
};

export const AccessReviewCampaignDetailView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  useLocalizationPreferences();
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("security.access_review.manage");
  const { requestSignature, signatureModal } = useSecurityESign();
  const { openId, position, getRef, toggle, close } = usePortalDropdown();

  const [detail, setDetail] = useState<AccessReviewCampaignDetail | null>(null);
  const [items, setItems] = useState<AccessReviewItem[]>([]);
  const [itemTotal, setItemTotal] = useState(0);
  const [itemTotalPages, setItemTotalPages] = useState(1);
  const [itemPage, setItemPage] = useState(1);
  const [itemPageSize, setItemPageSize] = useState(10);
  const [search, setSearch] = useViewState("AccessReviewCampaignDetailView.search", "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [userStatusFilter, setUserStatusFilter] = useViewState("AccessReviewCampaignDetailView.userStatusFilter", "ALL");
  const [decisionFilter, setDecisionFilter] = useViewState("AccessReviewCampaignDetailView.decisionFilter", "ALL");
  const [sortKey, setSortKey] = useViewState("AccessReviewCampaignDetailView.sortKey", "username");
  const [sortDir, setSortDir] = useViewState<"asc" | "desc">("AccessReviewCampaignDetailView.sortDir", "asc");
  const [listOptions, setListOptions] = useState<Record<string, AccessReviewListOption[]>>({});
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedFilterSections, setExpandedFilterSections] = useState<Set<string>>(new Set(["userStatus", "decision"]));
  const [loading, setLoading] = useState(true);
  const [decisionTarget, setDecisionTarget] = useState<{
    item: AccessReviewItem;
    decision: AccessReviewItem["decision"];
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [decisionSaving, setDecisionSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [campaign, page] = await Promise.all([
        settingsApi.getAccessReviewSummary(id),
        settingsApi.listAccessReviewItemsPaged(id, {
          page: itemPage,
          limit: itemPageSize,
          search: debouncedSearch || undefined,
          userStatus: userStatusFilter === "ALL" ? undefined : userStatusFilter,
          decision: decisionFilter === "ALL" ? undefined : decisionFilter,
          sortBy: sortKey,
          sortDir,
        }),
      ]);
      setDetail({ campaign, items: [] });
      setItems(page.data ?? []);
      setItemTotal(page.pagination?.total ?? 0);
      setItemTotalPages(page.pagination?.totalPages ?? 1);
    } catch {
      showToast({ type: "error", message: tr("Failed to load campaign") });
    } finally {
      setLoading(false);
    }
  }, [id, itemPage, itemPageSize, debouncedSearch, userStatusFilter, decisionFilter, sortKey, sortDir, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    settingsApi.getAccessReviewListOptions().then(setListOptions).catch(() => undefined);
  }, []);

  const handleSort = (key: string) => {
    if (key === sortKey) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setItemPage(1);
  };

  const hasFilters = Boolean(search) || userStatusFilter !== "ALL" || decisionFilter !== "ALL";
  const clearFilters = () => {
    setSearch("");
    setUserStatusFilter("ALL");
    setDecisionFilter("ALL");
    setItemPage(1);
  };
  const toggleFilterSection = (section: string) =>
    setExpandedFilterSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  const filterOptionClass = (active: boolean) =>
    cn(
      "w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all",
      active
        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
        : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50",
    );
  const toOptions = (key: string, allLabel: string): SelectOption[] => [
    { label: allLabel, value: "ALL" },
    ...(listOptions[key] ?? []).map((option) => ({ label: option.label, value: option.value })),
  ];

  const handleBack = () =>
    navigateBack(navigate, location.state, ROUTES.SECURITY.ACCESS_REVIEW);

  const openDecision = (
    item: AccessReviewItem,
    decision: AccessReviewItem["decision"],
  ) => {
    setDecisionNote("");
    setDecisionTarget({ item, decision });
  };

  const confirmDecision = async () => {
    if (!decisionTarget || !detail) return;
    const { item, decision } = decisionTarget;
    setDecisionSaving(true);
    try {
      await settingsApi.decideAccessReviewItem(detail.campaign.id, item.id, {
        decision,
        note: decisionNote.trim() || undefined,
      });
      setDecisionTarget(null);
      await load();
    } catch (e: any) {
      showToast({
        type: "error",
        message: e?.response?.data?.message ?? "Failed to record decision",
      });
    } finally {
      setDecisionSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!detail) return;
    const sig = await requestSignature(
      `Complete Access Review "${detail.campaign.name}"`,
      "Security Configuration Change",
    );
    if (!sig) return;
    setCompleting(true);
    try {
      const updated = await settingsApi.completeAccessReview(
        detail.campaign.id,
        sig,
      );
      showToast({
        type: "success",
        message: tr("Access review completed and signed"),
      });
      setDetail(updated);
      await load();
    } catch (e: any) {
      showToast({
        type: "error",
        message: e?.response?.data?.message ?? "Failed to complete review",
      });
    } finally {
      setCompleting(false);
    }
  };

  const handleCancel = async () => {
    if (!detail) return;
    try {
      setDetail(await settingsApi.cancelAccessReview(detail.campaign.id));
      await load();
      showToast({ type: "success", message: tr("Campaign cancelled") });
      setCancelConfirmOpen(false);
    } catch (e: any) {
      showToast({
        type: "error",
        message: e?.response?.data?.message ?? "Failed to cancel",
      });
    }
  };

  type ItemRow = (typeof items)[number];
  const itemColumns: DataTableColumn<ItemRow>[] = [
    { id: "no", header: "No.", label: "No.", locked: true, headerClassName: TABLE_STYLES.headerCell34, cellClassName: "text-center text-slate-500 font-medium", cell: (_item, idx) => (itemPage - 1) * itemPageSize + idx + 1 },
    {
      id: "employeeCode",
      header: tr("Employee ID"),
      label: tr("Employee ID"),
      sort: { direction: sortKey === "employeeCode" ? sortDir : undefined, onSort: () => handleSort("employeeCode") },
      cellClassName: (item) => cn("font-medium", item.userId ? "text-emerald-600" : "text-slate-400"),
      cell: (item) => (
        <span
          className={item.userId ? "cursor-pointer hover:underline" : undefined}
          onClick={(event) => {
            if (!item.userId) return;
            event.stopPropagation();
            navigate(ROUTES.SETTINGS.USERS_PROFILE(item.userId), { state: { returnTo: location.pathname } });
          }}
        >
          {item.employeeCode ?? "—"}
        </span>
      ),
    },
    {
      id: "fullName",
      header: "User",
      label: "User",
      sort: { direction: sortKey === "fullName" ? sortDir : undefined, onSort: () => handleSort("fullName") },
      cell: (item) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={item.fullName || item.username || "User"} tone="brand" className="h-8 w-8" />
          <span className="font-medium text-slate-900">{item.fullName ?? item.username}</span>
        </div>
      ),
    },
    { id: "username", header: "User Name", label: "User Name", sort: { direction: sortKey === "username" ? sortDir : undefined, onSort: () => handleSort("username") }, cell: (item) => item.username },
    {
      id: "userStatus",
      header: "Status",
      label: "Status",
      sort: { direction: sortKey === "userStatus" ? sortDir : undefined, onSort: () => handleSort("userStatus") },
      cell: (item) => <Badge color={userStatusBadge(item.userStatus)} size="sm">{item.userStatusLabel ?? "—"}</Badge>,
    },
    {
      id: "accessProfiles",
      header: tr("Access Profiles"),
      label: tr("Access Profiles"),
      sort: { direction: sortKey === "accessProfiles" ? sortDir : undefined, onSort: () => handleSort("accessProfiles") },
      cellClassName: "text-slate-700",
      cell: (item) => (
        <span title={item.accessProfiles ?? undefined}>
          {item.accessProfiles || <span className="italic text-slate-400">{tr("None")}</span>}
        </span>
      ),
    },
    {
      id: "permissionCount",
      header: "Permissions",
      label: "Permissions",
      sort: { direction: sortKey === "permissionCount" ? sortDir : undefined, onSort: () => handleSort("permissionCount") },
      cellClassName: "text-slate-700",
      cell: (item) => (item.superAdmin ? "All (super admin)" : item.permissionCount),
    },
    {
      id: "lastSignIn",
      header: tr("Last Sign-in"),
      label: tr("Last Sign-in"),
      cellClassName: "text-slate-700",
      cell: (item) =>
        item.inactiveDays == null ? (
          <span className="text-slate-400" title={tr("This campaign was made before this fact was captured")}>{tr("Not captured")}</span>
        ) : (
          <>
            <div>{item.lastLoginAt ? formatDateTime(item.lastLoginAt) : tr("Never signed in")}</div>
            <div className={cn("text-xs", item.inactive ? "font-medium text-amber-700" : "text-slate-500")}>{item.inactiveDays} {tr("days without sign-in")}</div>
          </>
        ),
    },
    {
      id: "mfa",
      header: "MFA",
      label: "MFA",
      cell: (item) =>
        item.mfaState ? (
          <Badge size="sm" color={item.mfaState === "ENROLLED" ? "emerald" : item.mfaState === "REQUIRED_NOT_ENROLLED" ? "red" : "slate"}>{item.mfaStateLabel ?? item.mfaState}</Badge>
        ) : (
          <span className="text-slate-400">{tr("Not captured")}</span>
        ),
    },
    {
      id: "timeLimited",
      header: tr("Time-limited Until"),
      label: tr("Time-limited Until"),
      cellClassName: "text-slate-700",
      cell: (item) => (item.timeLimitedUntil ? formatDateTime(item.timeLimitedUntil) : <span className="text-slate-400">—</span>),
    },
    {
      id: "sod",
      header: tr("SoD Conflicts"),
      label: tr("SoD Conflicts"),
      cellClassName: "text-slate-700",
      cell: (item) =>
        item.superAdmin ? (
          <span className="text-slate-400" title={tr("Holds every permission")}>{tr("All")}</span>
        ) : item.openSodViolations == null ? (
          <span className="text-slate-400">{tr("Not captured")}</span>
        ) : item.openSodViolations > 0 ? (
          <Badge size="sm" color="red">{item.openSodViolations}</Badge>
        ) : (
          <span className="text-slate-400">0</span>
        ),
    },
    {
      id: "flags",
      header: "Flags",
      label: "Flags",
      cell: (item) => (
        <div className="flex flex-wrap gap-1">
          {item.superAdmin && <Badge color="purple" size="sm">{tr("Super Admin")}</Badge>}
          {!item.superAdmin && item.permissionCount === 0 && <Badge color="slate" size="sm">{tr("No Permissions")}</Badge>}
          {item.inactive && <Badge color={statusColor("INACTIVE")} size="sm">{tr("Inactive")}</Badge>}
          {!item.superAdmin && item.permissionCount !== 0 && !item.inactive && <span className="text-slate-400">—</span>}
        </div>
      ),
    },
    {
      id: "decision",
      header: "Decision",
      label: "Decision",
      sort: { direction: sortKey === "decision" ? sortDir : undefined, onSort: () => handleSort("decision") },
      cell: (item) => (
        <>
          <Badge
            size="sm"
            color={
              item.decision === "CONFIRMED"
                ? "emerald"
                : item.decision === "PENDING"
                  ? "slate"
                  : item.decision === "REVOKE_REQUESTED"
                    ? "red"
                    : "amber"
            }
          >
            {item.decisionLabel}
          </Badge>
          {item.decisionNote && (
            <div className="mt-0.5 max-w-[200px] truncate text-xs text-slate-500" title={item.decisionNote}>
              {item.decisionNote}
            </div>
          )}
        </>
      ),
    },
    {
      id: "decidedAt",
      header: "Decided",
      label: "Decided",
      sort: { direction: sortKey === "decidedAt" ? sortDir : undefined, onSort: () => handleSort("decidedAt") },
      cellClassName: "text-slate-700",
      cell: (item) =>
        item.decidedAt ? (
          <>
            <div>{formatDateTime(item.decidedAt)}</div>
            {item.decidedByName && <div className="text-xs text-slate-500">{item.decidedByName}</div>}
          </>
        ) : (
          "—"
        ),
    },
  ];
  const itemAction: DataTableAction<ItemRow> = {
    header: "Actions",
    cell: (item) => (
      <>
        <button
          ref={getRef(item.id)}
          onClick={(e) => toggle(item.id, e)}
          className="inline-flex items-center justify-center h-7 w-7 md:h-8 md:w-8 rounded-lg hover:bg-slate-200 transition-colors"
          aria-label={tr("More actions")}
        >
          <MoreVertical className="h-3.5 w-3.5 md:h-4 md:w-4 text-slate-600" />
        </button>
        <PortalDropdownMenu isOpen={openId === item.id} onClose={close} position={position}>
          <div className="py-1">
            {DECISIONS.map((d) => (
              <DropdownMenuItem
                key={d.value}
                icon={
                  d.value === "CONFIRMED" ? (
                    <IconCheck className="h-4 w-4" />
                  ) : d.value === "MODIFY_REQUESTED" ? (
                    <IconPencilMinus className="h-4 w-4" />
                  ) : (
                    <IconCircleMinus className="h-4 w-4" />
                  )
                }
                disabled={item.decision === d.value}
                onClick={() => {
                  close();
                  openDecision(item, d.value);
                }}
              >
                {d.label}
              </DropdownMenuItem>
            ))}
          </div>
        </PortalDropdownMenu>
      </>
    ),
  };
  const { layout: itemLayout, control: itemControl } = useCustomColumnLayout("access-review.campaign-items", itemColumns);

  if (loading && !detail) {
    return <FullPageLoading text={tr("Loading access review campaign...")} />;
  }

  if (!detail) {
    return (
      <div className="space-y-4 md:space-y-6">
        <PageHeader
          title={tr("Access Review Details")}
          breadcrumbItems={accessReviewBreadcrumb(navigate, "Access Review Details")}
          actions={
            <Button variant="outline-emerald" size="sm" onClick={handleBack}>
              {tr("Back")}
            </Button>
          }
        />
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 flex flex-col items-center text-center gap-3">
          <p className="text-sm font-medium text-slate-700">
            {tr("Campaign not found")}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={handleBack}
          >
            {tr("Back to Access Review")}
          </Button>
        </div>
      </div>
    );
  }

  const { campaign } = detail;
  const inProgress = campaign.status === "IN_PROGRESS";


  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <PageHeader
        title={tr("Access Review Details")}
        breadcrumbItems={accessReviewBreadcrumb(
          navigate,
          "Access Review Details",
        )}
        actions={
          <>
            <Button
              variant="outline-emerald"
              size="sm"
              onClick={handleBack}
              className="whitespace-nowrap"
            >
              {tr("Back")}
            </Button>
            {canManage && inProgress && (
              <>
                <Button
                  variant="outline-emerald"
                  size="sm"
                  onClick={() => setCancelConfirmOpen(true)}
                  className="whitespace-nowrap"
                >
                  {tr("Cancel Campaign")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void handleComplete()}
                  disabled={completing || campaign.pendingItems > 0}
                  title={
                    campaign.pendingItems > 0
                      ? `${campaign.pendingItems} item(s) still pending`
                      : undefined
                  }
                  className="whitespace-nowrap"
                >
                  {completing ? "Completing…" : tr("Complete & Sign")}
                </Button>
              </>
            )}
          </>
        }
      />

      <FormSection
        title={campaign.name}
        icon={<ClipboardCheck className="h-4 w-4" />}
        headerRight={<Badge color={statusBadge(campaign.status)} size="sm">{campaign.statusLabel}</Badge>}
        contentClassName="space-y-4 p-4 md:p-5"
      >
        {(campaign.campaignNumber || campaign.description) && (
          <div className="space-y-2">
            {campaign.campaignNumber && (
              <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700" title={tr("Access Review Campaign Number")}>
                {campaign.campaignNumber}
              </span>
            )}
            {campaign.description && <p className="text-sm text-slate-600">{campaign.description}</p>}
          </div>
        )}

        {(() => {
          const reviewed = Math.max(0, campaign.totalItems - campaign.pendingItems);
          const percent = campaign.totalItems > 0 ? Math.round((reviewed / campaign.totalItems) * 100) : 0;
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 sm:gap-3 md:gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <p className="text-xl sm:text-2xl font-semibold text-slate-900">{campaign.totalItems}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{tr("Total Users")}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <p className="text-xl sm:text-2xl font-semibold text-emerald-700">{reviewed}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{tr("Reviewed")}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <p className={cn("text-xl sm:text-2xl font-semibold", campaign.pendingItems > 0 ? "text-amber-600" : "text-emerald-700")}>{campaign.pendingItems}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{tr("Pending")}</p>
                </div>
              </div>
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={tr("Review progress")}>
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{percent}{tr("% reviewed")}</p>
              </div>
            </div>
          );
        })()}

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: "Reviewer", value: campaign.reviewerName ?? "—" },
            {
              label: tr("Review Period"),
              value: campaign.reviewPeriodStart || campaign.reviewPeriodEnd
                ? `${campaign.reviewPeriodStart ? formatDateUS(campaign.reviewPeriodStart) : "—"} – ${campaign.reviewPeriodEnd ? formatDateUS(campaign.reviewPeriodEnd) : "—"}`
                : "—",
            },
            { label: "Signed", value: campaign.signedAt ? formatDateTime(campaign.signedAt) : "—" },
            { label: "Created", value: campaign.createdAt ? formatDateTime(campaign.createdAt) : "—" },
            { label: tr("Last Updated"), value: campaign.updatedAt ? formatDateTime(campaign.updatedAt) : "—" },
          ].map((field) => (
            <div key={field.label} className="min-w-0">
              <dt className="text-xs text-slate-500">{field.label}</dt>
              <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{field.value}</dd>
            </div>
          ))}
        </dl>
      </FormSection>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
        <div className="p-4 md:p-5 flex-1 flex flex-col">
          {/* Mobile: search + filter drawer */}
          <div className="flex md:hidden items-center gap-2 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setItemPage(1); }}
                placeholder={tr("Search users…")}
                className="w-full pl-9 pr-9 h-10 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
              />
              {search && (
                <button type="button" onClick={() => { setSearch(""); setItemPage(1); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
              <IconFilter2 className="h-4 w-4" />
              {tr("Filters")}
            </Button>
          </div>

          {/* Desktop / tablet filters: three equal fields on one row, Clear Filters in the last cell */}
          <div className="hidden md:block pb-4 md:pb-5">
          <div className="grid grid-cols-3 gap-4 items-end">
            <div className="w-full min-w-0">
              <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setItemPage(1); }}
                  placeholder={tr("Search name, username, employee ID, profile…")}
                  className="w-full pl-9 pr-9 h-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => { setSearch(""); setItemPage(1); }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <Select
              label={tr("User Status")}
              value={userStatusFilter}
              onChange={(v) => { setUserStatusFilter(String(v)); setItemPage(1); }}
              options={toOptions("userStatuses", "All")}
            />
            <Select
              label={tr("Decision")}
              value={decisionFilter}
              onChange={(v) => { setDecisionFilter(String(v)); setItemPage(1); }}
              options={toOptions("decisions", "All")}
            />
            <div className="filter-actions flex items-end gap-2">
              <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
              {itemControl}
            </div>
          </div>
          </div>

          <div className="flex-1 flex flex-col relative">
            {loading && (
              <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                <SectionLoading minHeight="150px" />
              </div>
            )}
            {!loading && items.length === 0 ? (
              <div className="border border-slate-200 rounded-xl py-12 bg-white">
                <TableEmptyState
                 
                  title={tr("No Users Found")}
                  description={tr("No reviewed users match the current filters.")}
                />
              </div>
            ) : (
              <div className={cn("flex flex-1 flex-col transition-all duration-300", loading && "blur-[2px] opacity-80")}>
                <DataTable
                  rows={items}
                  getRowKey={(item) => item.id}
                  columns={itemLayout.columns}
                  columnLayout={itemLayout}
                  action={inProgress && canManage ? itemAction : undefined}
                  scrollerRef={scrollerRef}
                  scrollProps={dragEvents}
                  isDragging={isDragging}
                  pagination={
                    itemTotal > 0 ? (
                      <TablePagination
                        currentPage={itemPage}
                        totalPages={itemTotalPages}
                        totalItems={itemTotal}
                        itemsPerPage={itemPageSize}
                        isLoading={loading}
                        onPageChange={setItemPage}
                        onItemsPerPageChange={(value) => {
                          setItemPageSize(value);
                          setItemPage(1);
                        }}
                        itemsPerPageOptions={[10, 20, 50]}
                      />
                    ) : undefined
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem
          label={tr("User Status")}
          isExpanded={expandedFilterSections.has("userStatus")}
          onToggle={() => toggleFilterSection("userStatus")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {toOptions("userStatuses", "All").map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setUserStatusFilter(String(opt.value)); setItemPage(1); }}
                className={filterOptionClass(userStatusFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {userStatusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
        <FilterAccordionItem
          label={tr("Decision")}
          isExpanded={expandedFilterSections.has("decision")}
          onToggle={() => toggleFilterSection("decision")}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {toOptions("decisions", "All").map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setDecisionFilter(String(opt.value)); setItemPage(1); }}
                className={filterOptionClass(decisionFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {decisionFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
      </FilterDrawer>

      <DecisionModal
        item={decisionTarget?.item ?? null}
        decision={decisionTarget?.decision ?? null}
        saving={decisionSaving}
        note={decisionNote}
        onNoteChange={setDecisionNote}
        onClose={() => setDecisionTarget(null)}
        onConfirm={() => void confirmDecision()}
      />

      <AlertModal
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => void handleCancel()}
        type="warning"
        title={tr("Cancel Access Review Campaign")}
        description={`Are you sure you want to cancel "${campaign.name}"? This action cannot be undone.`}
        confirmText={tr("Cancel Campaign")}
        cancelText="Back"
        showCancel
      />

      {signatureModal}
    </div>
  );
};
