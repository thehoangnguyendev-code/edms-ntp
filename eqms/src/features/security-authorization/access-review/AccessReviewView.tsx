import { optionText } from "@/components/ui/select/Select";
import { trFormat as __ariaTrFormat } from "@/i18n";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Search, X, Check, ChevronUp, ChevronDown, MoreVertical, UserSearch } from "lucide-react";
import { IconFilter2, IconInfoCircle, IconX } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { KnowledgeSharesPanel } from "./KnowledgeSharesPanel";
import { KnowledgeLinksPanel } from "./KnowledgeLinksPanel";
import { CheckKnowledgeAccessModal } from "./CheckKnowledgeAccessModal";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { useToast } from "@/components/ui/toast/Toast";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { DataTable, useCustomColumnLayout, type DataTableAction, type DataTableColumn } from "@/components/ui/table/DataTable";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { ReviewerSelect } from "@/components/ui/ReviewerSelect";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { FormModal } from "@/components/ui/modal/FormModal";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { cn } from "@/components/ui/utils";
import { useDebounce } from "@/hooks/useDebounce";
import { useLocalizationPreferences } from "@/hooks/useLocalizationPreferences";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { settingsApi } from "@/api/settings";
import type { AccessReviewCampaignSummary, AccessReviewListOption } from "@/api/settings";
import { accessReview as accessReviewBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import { formatDateTime, formatDateUS } from "@/utils/format";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { statusColor } from "@/components/ui/badge/statusColors";

const statusBadge = (status: AccessReviewCampaignSummary["status"]) =>
  statusColor(status);

const ddmmyyyyToIso = (value: string): string | undefined => {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return undefined;
  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
};

const labelClass = "text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block";
const inputClass = "w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400";
const textareaClass = "w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400 resize-none";

const PAGE_TABS: TabItem[] = [
  { id: "campaigns", label: "Campaigns" },
  { id: "shares", get label() { return tr("Knowledge Shares"); } },
  { id: "links", get label() { return tr("Knowledge Links"); } },
];

export const AccessReviewView: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  /** Campaigns of the periodic review, or what the Department Heads shared in the Knowledge Base. */
  const [pageTab, setPageTab] = useState<"campaigns" | "shares" | "links">(searchParams.get("tab") === "shares" ? "shares" : searchParams.get("tab") === "links" ? "links" : "campaigns");
  /** Effective Access of the Knowledge Base: why a user can or cannot see a document (opened from the page title). */
  const [checkAccessOpen, setCheckAccessOpen] = useState(false);
  useLocalizationPreferences();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canView = hasPermissionAlias("security.access_review.view");
  const canManage = hasPermissionAlias("security.access_review.manage");
  const [campaigns, setCampaigns] = useState<AccessReviewCampaignSummary[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  // Server-side query state.
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") ?? "ALL");
  const [createdFrom, setCreatedFrom] = useState(() => searchParams.get("createdFrom") ?? "");
  const [createdTo, setCreatedTo] = useState(() => searchParams.get("createdTo") ?? "");
  const [updatedFrom, setUpdatedFrom] = useState(() => searchParams.get("updatedFrom") ?? "");
  const [updatedTo, setUpdatedTo] = useState(() => searchParams.get("updatedTo") ?? "");
  const [sortKey, setSortKey] = useState(() => searchParams.get("sortBy") ?? "createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">(() => (searchParams.get("sortDir") === "asc" ? "asc" : "desc"));
  const [currentPage, setCurrentPage] = useState(() => Math.max(1, Number(searchParams.get("page")) || 1));
  const [itemsPerPage, setItemsPerPage] = useState(() => Math.max(1, Number(searchParams.get("limit")) || 10));

  React.useLayoutEffect(() => {
    setSearch(searchParams.get("search") ?? "");
    setStatusFilter(searchParams.get("status") ?? "ALL");
    setCreatedFrom(searchParams.get("createdFrom") ?? "");
    setCreatedTo(searchParams.get("createdTo") ?? "");
    setUpdatedFrom(searchParams.get("updatedFrom") ?? "");
    setUpdatedTo(searchParams.get("updatedTo") ?? "");
    setSortKey(searchParams.get("sortBy") ?? "createdAt");
    setSortDir(searchParams.get("sortDir") === "asc" ? "asc" : "desc");
    setCurrentPage(Math.max(1, Number(searchParams.get("page")) || 1));
    setItemsPerPage(Math.max(1, Number(searchParams.get("limit")) || 10));
  }, [searchParams]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (createdFrom) params.set("createdFrom", createdFrom);
    if (createdTo) params.set("createdTo", createdTo);
    if (updatedFrom) params.set("updatedFrom", updatedFrom);
    if (updatedTo) params.set("updatedTo", updatedTo);
    if (sortKey !== "createdAt") params.set("sortBy", sortKey);
    if (sortDir !== "desc") params.set("sortDir", sortDir);
    if (currentPage > 1) params.set("page", String(currentPage));
    if (itemsPerPage !== 10) params.set("limit", String(itemsPerPage));
    if (params.toString() !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [search, debouncedSearch, statusFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, currentPage, itemsPerPage, searchParams, setSearchParams]);
  const [statusValues, setStatusValues] = useState<AccessReviewListOption[]>([]);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [expandedFilterSections, setExpandedFilterSections] = useState<Set<string>>(
    () => new Set(["status"]),
  );

  const toggleFilterSection = (section: string) => {
    setExpandedFilterSections((previous) => {
      const next = new Set(previous);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [campaignName, setCampaignName] = useState("");
  const [createSubmitted, setCreateSubmitted] = useState(false);
  const [campaignDescription, setCampaignDescription] = useState("");
  const [reviewerUserId, setReviewerUserId] = useState("");
  const [reviewPeriodStart, setReviewPeriodStart] = useState("");
  const [reviewPeriodEnd, setReviewPeriodEnd] = useState("");
  const [creating, setCreating] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AccessReviewCampaignSummary | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const waiting = useWaitingForMe("sec-access-review", () => setCurrentPage(1));
  const load = useCallback(async () => {
    if (!canView) {
      setCampaigns([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await settingsApi.listAccessReviewsPaged({
        ...waiting.params,
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        updatedFrom: updatedFrom || undefined,
        updatedTo: updatedTo || undefined,
        sortBy: sortKey,
        sortDir,
      });
      setCampaigns(res.data ?? []);
      setTotalItems(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.totalPages ?? 1);
    } catch {
      showToast({ type: "error", message: tr("Failed to load access reviews") });
    } finally {
      setLoading(false);
    }
  }, [canView, currentPage, itemsPerPage, debouncedSearch, statusFilter, createdFrom, createdTo, updatedFrom, updatedTo, sortKey, sortDir, showToast, waiting.params]);

  useEffect(() => {
    if (!canView) return;
    settingsApi.getAccessReviewListOptions()
      .then((o) => setStatusValues(o.statuses ?? []))
      .catch(() => setStatusValues([]));
  }, [canView]);

  const statusOptions: SelectOption[] = [
    { label: "All", value: "ALL" },
    ...statusValues.map((status) => ({ label: status.label, value: status.value })),
  ];
  const hasFilters = !!search || statusFilter !== "ALL" || !!createdFrom || !!createdTo || !!updatedFrom || !!updatedTo;
  const clearFilters = () => { setSearch(""); setStatusFilter("ALL"); setCreatedFrom(""); setCreatedTo(""); setUpdatedFrom(""); setUpdatedTo(""); setCurrentPage(1); };
  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setCurrentPage(1);
  };

  const closeCreateModal = () => {
    if (creating) return;
    setIsCreateModalOpen(false);
  };

  const openCreateModal = () => {
    setCampaignName("");
    setCampaignDescription("");
    setReviewerUserId("");
    setReviewPeriodStart("");
    setReviewPeriodEnd("");
    setCreateSubmitted(false);
    setIsCreateModalOpen(true);
  };

  const createCampaign = async () => {
    setCreateSubmitted(true);
    if (!campaignName.trim()) return;
    setCreating(true);
    try {
      const detail = await settingsApi.createAccessReview({
        name: campaignName.trim(),
        description: campaignDescription.trim() || undefined,
        reviewPeriodStart: ddmmyyyyToIso(reviewPeriodStart),
        reviewPeriodEnd: ddmmyyyyToIso(reviewPeriodEnd),
        reviewerUserId: reviewerUserId || undefined,
      });
      setIsCreateModalOpen(false);
      showToast({ type: "success", message: tr("Access review campaign created") });
      navigate(`${ROUTES.SECURITY.ACCESS_REVIEW}/${detail.campaign.id}`);
    } catch (e: any) {
      showToast({ type: "error", message: e?.response?.data?.message ?? "Failed to create campaign" });
    } finally {
      setCreating(false);
    }
  };

  const cancelCampaign = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await settingsApi.cancelAccessReview(cancelTarget.id);
      showToast({ type: "success", message: tr("Campaign cancelled") });
      setCancelTarget(null);
      void load();
    } catch (e: any) {
      showToast({ type: "error", message: e?.response?.data?.message ?? "Failed to cancel campaign" });
    } finally {
      setCancelling(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const campaignColumns: DataTableColumn<AccessReviewCampaignSummary>[] = [
                    {
                      id: "no",
                      header: "No.",
                      label: "No.",
                      locked: true,
                      headerClassName: TABLE_STYLES.headerCell34,
                      cellClassName: "text-center text-slate-500",
                      cell: (_campaign, index) => (currentPage - 1) * itemsPerPage + index + 1,
                    },
                    {
                      id: "campaignNumber",
                      header: tr("Campaign Number"),
                      label: tr("Campaign Number"),
                      sort: { direction: sortKey === "campaignNumber" ? sortDir : undefined, onSort: () => handleSort("campaignNumber") },
                      cell: (campaign) => <span className="text-xs sm:text-sm font-medium text-emerald-600 whitespace-nowrap">{campaign.campaignNumber ?? "—"}</span>,
                    },
                    {
                      id: "name",
                      header: "Campaign",
                      label: "Campaign",
                      sort: { direction: sortKey === "name" ? sortDir : undefined, onSort: () => handleSort("name") },
                      cell: (campaign) => (
                        <>
                          {campaign.name}
                          {campaign.description && <div className="max-w-[280px] truncate text-xs text-slate-400">{campaign.description}</div>}
                        </>
                      ),
                    },
                    {
                      id: "period",
                      header: "Period",
                      label: "Period",
                      cell: (campaign) => (
                        <>
                          {campaign.reviewPeriodStart ? formatDateUS(campaign.reviewPeriodStart) : "—"} → {campaign.reviewPeriodEnd ? formatDateUS(campaign.reviewPeriodEnd) : "—"}
                        </>
                      ),
                    },
                    {
                      id: "status",
                      header: "Status",
                      label: "Status",
                      sort: { direction: sortKey === "status" ? sortDir : undefined, onSort: () => handleSort("status") },
                      cell: (campaign) => (
                        <Badge color={statusBadge(campaign.status)} size="sm">
                          {campaign.statusLabel}
                        </Badge>
                      ),
                    },
                    {
                      id: "totalItems",
                      header: "Users",
                      label: "Users",
                      sort: { direction: sortKey === "totalItems" ? sortDir : undefined, onSort: () => handleSort("totalItems") },
                      cell: (campaign) => campaign.totalItems,
                    },
                    {
                      id: "pendingItems",
                      header: "Pending",
                      label: "Pending",
                      sort: { direction: sortKey === "pendingItems" ? sortDir : undefined, onSort: () => handleSort("pendingItems") },
                      cell: (campaign) => (
                        <span className={campaign.pendingItems > 0 ? "text-amber-600 font-medium" : "text-emerald-600"}>{campaign.pendingItems}</span>
                      ),
                    },
                    {
                      id: "reviewer",
                      header: "Reviewer",
                      label: "Reviewer",
                      cell: (campaign) => campaign.reviewerName ?? "—",
                    },
                    {
                      id: "createdAt",
                      header: tr("Created Date"),
                      label: tr("Created Date"),
                      sort: { direction: sortKey === "createdAt" ? sortDir : undefined, onSort: () => handleSort("createdAt") },
                      cell: (campaign) => formatDateTime(campaign.createdAt),
                    },
                    {
                      id: "updatedAt",
                      header: tr("Last Updated"),
                      label: tr("Last Updated"),
                      sort: { direction: sortKey === "updatedAt" ? sortDir : undefined, onSort: () => handleSort("updatedAt") },
                      cell: (campaign) => formatDateTime(campaign.updatedAt),
                    },
  ];
  const campaignAction: DataTableAction<AccessReviewCampaignSummary> = {
                    header: "Actions",
                    cell: (campaign) => (
                      <>
                        <button
                          ref={getRef(campaign.id)}
                          onClick={(event) => toggle(campaign.id, event)}
                          className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg hover:bg-slate-100 transition-colors"
                          aria-label={__ariaTrFormat("Actions for {v1}", { v1: campaign.name })}
                        >
                          <MoreVertical className="h-4 w-4 text-slate-600" />
                        </button>
                        <PortalDropdownMenu isOpen={openId === campaign.id} onClose={close} position={position}>
                          <div className="py-1">
                            <DropdownMenuItem icon={<IconInfoCircle className="h-4 w-4" />} onClick={() => { close(); navigate(`${ROUTES.SECURITY.ACCESS_REVIEW}/${campaign.id}`); }}>
                              {tr("View Details")}
                            </DropdownMenuItem>
                            {canManage && campaign.status === "IN_PROGRESS" && (
                              <DropdownMenuItem icon={<IconX className="h-4 w-4" />} onClick={() => { close(); setCancelTarget(campaign); }}>
                                {tr("Cancel Campaign")}
                              </DropdownMenuItem>
                            )}
                          </div>
                        </PortalDropdownMenu>
                      </>
                    ),
  };
  const { layout: campaignLayout, control: campaignControl } = useCustomColumnLayout("access-review.campaigns", campaignColumns, campaignAction);

  return (
    <div className="flex flex-col h-full gap-4 md:gap-6">
      <PageHeader
        title={tr("Access Review")}
        breadcrumbItems={accessReviewBreadcrumb(navigate)}
        actions={
          pageTab === "shares" ? (
            canView ? (
              <Button size="sm" variant="default" className="whitespace-nowrap gap-2" onClick={() => setCheckAccessOpen(true)}>
                <UserSearch className="h-4 w-4" />
                {tr("Check Access")}
              </Button>
            ) : undefined
          ) : canManage ? (
            <Button size="sm" className="whitespace-nowrap gap-2" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              {tr("New Campaign")}
            </Button>
          ) : undefined
        }
      />

      {!canView ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-sm">
          <TableEmptyState title={tr("Permission denied")} description={tr("You do not have permission to view access reviews.")} />
        </div>
      ) : pageTab === "shares" ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col flex-1">
          <TabNav tabs={PAGE_TABS} activeTab={pageTab} onChange={(id) => setPageTab(id === "shares" ? "shares" : id === "links" ? "links" : "campaigns")} variant="underline" />
          <KnowledgeSharesPanel />
        </div>
      ) : pageTab === "links" ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col flex-1">
          <TabNav tabs={PAGE_TABS} activeTab={pageTab} onChange={(id) => setPageTab(id === "shares" ? "shares" : id === "links" ? "links" : "campaigns")} variant="underline" />
          <KnowledgeLinksPanel />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm w-full overflow-hidden flex flex-col">
          <TabNav tabs={PAGE_TABS} activeTab={pageTab} onChange={(id) => setPageTab(id === "shares" ? "shares" : id === "links" ? "links" : "campaigns")} variant="underline" />
          <div className="p-4 md:p-5 flex-1 flex flex-col">
            {waiting.node && <div className="mb-3">{waiting.node}</div>}

            {/* Mobile: search + filter drawer */}
            <div className="flex md:hidden items-center gap-2 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                  placeholder={tr("Search campaigns…")}
                  className="w-full pl-9 pr-8 h-10 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                />
                {search && (
                  <button onClick={() => { setSearch(""); setCurrentPage(1); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Button variant="outline" onClick={() => setIsFilterDrawerOpen(true)} className="whitespace-nowrap gap-2">
                <IconFilter2 className="h-4 w-4" />
                {tr("Filters")}
              </Button>
            </div>

            {/* Desktop filters */}
<ConfiguredDesktopFilters
  trailing={<div className="hidden md:block">{campaignControl}</div>}
  search={
    <input
      aria-label={tr("Search")}
      value={search}
      onChange={(e) => {
        setSearch(e.target.value);
        setCurrentPage(1);
      }}
      placeholder={tr("Search campaigns…")}
      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500"
    />
  }
  filters={[
    {
      id: "statusFilter",
      label: "Status",
      value: String(statusFilter),
      options: statusOptions,
      onChange: (v) => {
        setStatusFilter(String(v));
        setCurrentPage(1);
      },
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
        setCurrentPage(1);
      },
      onToChange: (value) => {
        setCreatedTo(value);
        setCurrentPage(1);
      },
    },
    {
      id: "updatedFrom",
      label: tr("Last Updated Range"),
      from: updatedFrom,
      to: updatedTo,
      onFromChange: (value) => {
        setUpdatedFrom(value);
        setCurrentPage(1);
      },
      onToChange: (value) => {
        setUpdatedTo(value);
        setCurrentPage(1);
      },
    },
  ]}
>
<div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5">
              <div className="w-full">
                <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                    placeholder={tr("Search campaigns…")}
                    className="w-full pl-9 pr-3 h-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
                  />
                </div>
              </div>
              <Select label={tr("Status")} value={statusFilter} onChange={(v) => { setStatusFilter(String(v)); setCurrentPage(1); }} options={statusOptions} />
              <DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply />
              <DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply />
              <div className="filter-actions flex items-end gap-2">
                <ClearFiltersButton onClearSearch={() => setSearch("")} onClear={clearFilters} disabled={!hasFilters} />
                {campaignControl}
              </div>
            </div>
</ConfiguredDesktopFilters>

            <div className="flex-1 flex flex-col relative">
              {loading && (
                <div className="absolute inset-0 z-20 bg-white/40 backdrop-blur-[4px] flex items-center justify-center rounded-xl">
                  <SectionLoading minHeight="150px" />
                </div>
              )}
              {!loading && campaigns.length === 0 ? (
                <div className="border border-slate-200 rounded-xl py-12 bg-white">
                  <TableEmptyState

                    title={tr("No Access Review Campaigns")}
                    description={tr("Create a campaign to snapshot and review every user's current access.")}
                  />
                </div>
              ) : (
                <DataTable
                  rows={campaigns}
                  getRowKey={(campaign) => campaign.id}
                  columns={campaignLayout.columns}
                  columnLayout={campaignLayout}
                  action={campaignAction}
                  onRowClick={(campaign) => navigate(`${ROUTES.SECURITY.ACCESS_REVIEW}/${campaign.id}`)}
                  pagination={
                    totalItems > 0 ? (
                      <div className="border-t border-slate-200">
                        <TablePagination
                          currentPage={currentPage}
                          totalPages={totalPages}
                          totalItems={totalItems}
                          itemsPerPage={itemsPerPage}
                          isLoading={loading}
                          onPageChange={setCurrentPage}
                          onItemsPerPageChange={(v) => { setItemsPerPage(v); setCurrentPage(1); }}
                          itemsPerPageOptions={[10, 20, 50]}
                        />
                      </div>
                    ) : undefined
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}

      <CheckKnowledgeAccessModal isOpen={checkAccessOpen} onClose={() => setCheckAccessOpen(false)} />

      {/* Mobile filter drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={clearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem label={tr("Created Date Range")} isExpanded={expandedFilterSections.has("createdDate")} onToggle={() => toggleFilterSection("createdDate")}>
          <div className="pt-1 pb-4"><DateRangePicker label={tr("Created Date Range")} startDate={createdFrom} endDate={createdTo} onStartDateChange={(value) => { setCreatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setCreatedTo(value); setCurrentPage(1); }} placeholder={tr("Select created date range")} autoApply /></div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Last Updated Range")} isExpanded={expandedFilterSections.has("updatedDate")} onToggle={() => toggleFilterSection("updatedDate")}>
          <div className="pt-1 pb-4"><DateRangePicker label={tr("Last Updated Range")} startDate={updatedFrom} endDate={updatedTo} onStartDateChange={(value) => { setUpdatedFrom(value); setCurrentPage(1); }} onEndDateChange={(value) => { setUpdatedTo(value); setCurrentPage(1); }} placeholder={tr("Select last updated range")} autoApply /></div>
        </FilterAccordionItem>
        <FilterAccordionItem label={tr("Status")} isExpanded={expandedFilterSections.has("status")} onToggle={() => toggleFilterSection("status")}>
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {statusOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => { setStatusFilter(String(opt.value)); setCurrentPage(1); }}
                className={cn(
                  "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
                  statusFilter === opt.value
                    ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm shadow-emerald-100/50"
                    : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-300",
                )}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check className="h-4 w-4 text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>
      </FilterDrawer>

      <FormModal
        isOpen={isCreateModalOpen}
        onClose={closeCreateModal}
        onConfirm={() => void createCampaign()}
        title={tr("New Access Review Campaign")}
        description={tr("Snapshots every user's current access for periodic review (EU-GMP Annex 11).")}
        confirmText={tr("Create Campaign")}
        isLoading={creating}
        size="lg"
      >
        <div className="space-y-4">
          <div>
            <label className={labelClass}>{tr("Name")} <span className="text-red-500">*</span></label>
            <input
              className={`${inputClass}${createSubmitted && !campaignName.trim() ? " border-red-500 focus:border-red-500 focus:ring-red-500" : ""}`}
              value={campaignName}
              onChange={(event) => setCampaignName(event.target.value)}
              placeholder={tr("Q3 2026 Periodic Access Review")}
              aria-invalid={createSubmitted && !campaignName.trim()}
              autoFocus
            />
            {createSubmitted && !campaignName.trim() && <p role="alert" className="mt-1.5 text-xs text-red-600">{tr("Enter a name for this campaign.")}</p>}
          </div>
          <div>
            <label className={labelClass}>{tr("Description")}</label>
            <textarea className={textareaClass} rows={2} value={campaignDescription} onChange={(event) => setCampaignDescription(event.target.value)} />
          </div>
          <ReviewerSelect load={settingsApi.getAccessReviewReviewers} value={reviewerUserId} onChange={setReviewerUserId} disabled={creating} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DateTimePicker label={tr("Review Period Start")} value={reviewPeriodStart} onChange={setReviewPeriodStart} placeholder={tr("Select start date")} />
            <DateTimePicker label={tr("Review Period End")} value={reviewPeriodEnd} onChange={setReviewPeriodEnd} placeholder={tr("Select end date")} />
          </div>
        </div>
      </FormModal>

      <AlertModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => { if (!cancelling) setCancelTarget(null); }}
        onConfirm={() => void cancelCampaign()}
        type="warning"
        title={tr("Cancel Access Review Campaign")}
        description={cancelTarget ? `Are you sure you want to cancel "${cancelTarget.name}"? This action cannot be undone.` : ""}
        confirmText={tr("Cancel Campaign")}
        cancelText="Back"
        showCancel
        isLoading={cancelling}
      />
    </div>
  );
};
