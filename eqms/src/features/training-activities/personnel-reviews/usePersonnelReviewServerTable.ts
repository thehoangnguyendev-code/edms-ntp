import { useCallback, useEffect, useMemo, useState } from "react";
import { usePersistedState } from "@/hooks/usePersistedState";
import { recoverEmptyPage, useTableRequest } from "@/hooks/useTableRequest";
import { useServerTable } from "@/hooks/useServerTable";
import { trainingError, trainingReviewsApi, type TrainingPersonnelReviewSummary } from "@/api/trainingActivities";
import { useDateRange, useDepartmentNameOptions } from "@/hooks/listFilters";

/**
 * The list of training reviews: the filters, the dates, the search, the sort and the paging, all done by the server. It is the counterpart of `useDocumentServerTable`
 * for this list, so the screen only draws what the hook gives. Every filter is remembered for the screen.
 */
/** `waitingForMe`: only the reviews that wait for the person's signature; the status and the closer are then decided by the server. */
export function usePersonnelReviewServerTable(active: boolean, waitingForMe = false) {
  const [statusFilter, setStatusFilterState] = usePersistedState("training.reviews.status", "");
  const [kindFilter, setKindFilterState] = usePersistedState("training.reviews.kind", "");
  const [departmentFilter, setDepartmentFilterState] = usePersistedState("training.reviews.department", "");
  const departmentOptions = useDepartmentNameOptions();
  const [closerFilter, setCloserFilterState] = usePersistedState("training.reviews.closer", "");
  const [closerOptions, setCloserOptions] = useState<{ label: string; value: string }[]>([]);
  const eventRange = useDateRange("training.reviews.event", "Event Date Range");
  const openedRange = useDateRange("training.reviews.opened", "Opened Date Range");

  const request = useCallback((params: Record<string, string | number | boolean | undefined>) =>
    trainingReviewsApi.list(params).then(recoverEmptyPage), []);
  const { fetcher, error } = useTableRequest(request, trainingError);
  const extraParams = useMemo(
    () => ({
      waitingForMe: waitingForMe || undefined,
      status: waitingForMe ? undefined : statusFilter || undefined,
      kind: kindFilter || undefined,
      department: departmentFilter || undefined,
      closerId: waitingForMe ? undefined : closerFilter || undefined,
      ...eventRange.params("eventFrom", "eventTo"),
      ...openedRange.params("createdFrom", "createdTo"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waitingForMe, statusFilter, kindFilter, departmentFilter, closerFilter, eventRange.from, eventRange.to, openedRange.from, openedRange.to],
  );
  const table = useServerTable<TrainingPersonnelReviewSummary>({
    persistKey: "training.reviews",
    syncToUrl: active,
    liveTypes: ["TRAINING"],
    fetcher,
    defaultSortBy: "createdAt",
    defaultSortDirection: "desc",
    extraParams,
    initialItemsPerPage: 10,
  });

  // Read again with the list: a review that is closed or given to another person changes the choices.
  useEffect(() => {
    trainingReviewsApi.closers().then((people) => setCloserOptions(people.map((p) => ({ raw: true, label: p.fullName, value: p.id })))).catch(() => setCloserOptions([]));
  }, [table.items]);

  // A change of a filter or of the search sends the list back to its first page.
  const setSearchQuery = (value: string) => { table.setSearchQuery(value); table.setCurrentPage(1); };
  const setStatusFilter = (value: string) => { setStatusFilterState(value); table.setCurrentPage(1); };
  const setKindFilter = (value: string) => { setKindFilterState(value); table.setCurrentPage(1); };
  const setDepartmentFilter = (value: string) => { setDepartmentFilterState(value); table.setCurrentPage(1); };
  const setCloserFilter = (value: string) => { setCloserFilterState(value); table.setCurrentPage(1); };
  const clearFilters = () => {
    setCloserFilterState("");
    setStatusFilterState("");
    setKindFilterState("");
    setDepartmentFilterState("");
    eventRange.clear();
    openedRange.clear();
    table.setCurrentPage(1);
  };
  const hasActiveFilters = Boolean(statusFilter || kindFilter || departmentFilter || closerFilter || eventRange.isSet || openedRange.isSet || table.searchQuery);

  return {
    closerFilter,
    setCloserFilter,
    closerOptions,
    listParams: table.listParams,
    searchQuery: table.searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    kindFilter,
    setKindFilter,
    departmentFilter,
    setDepartmentFilter,
    departmentOptions,
    eventRange,
    openedRange,
    currentPage: table.currentPage,
    setCurrentPage: table.setCurrentPage,
    itemsPerPage: table.itemsPerPage,
    setItemsPerPage: table.setItemsPerPage,
    totalItems: table.totalItems,
    totalPages: table.totalPages,
    reviews: table.items,
    isLoading: table.isLoading,
    error,
    sortConfig: table.sortConfig,
    handleSort: table.handleSort,
    clearFilters,
    hasActiveFilters,
  };
}
