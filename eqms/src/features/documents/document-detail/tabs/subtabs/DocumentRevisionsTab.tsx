import { useViewState } from "@/hooks/useViewState";
import React, { useState, useEffect } from "react";
import { Search } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge/Badge";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { cn } from "@/components/ui/utils";
import { mapRevisionSummaryFromApi } from "@/features/documents/shared/statusMapping";
import { useServerPagedList } from "@/hooks/useServerPagedList";
import { SortableTh, nextSort, type SortDirection } from "@/components/table/SortableTh";
import { ROUTES } from "@/config/routes";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { documentApi } from "@/api/documents";
import { buildRevisionDetailSnapshotState } from "@/features/documents/shared/detailSnapshotHelpers";
import { Revision } from "@/features/documents/document-detail/tabs/subtabs/subtabs.types";
import {
    type RevisionWorkspaceState,
    type WorkspaceNavigationMode,
} from "@/features/documents/shared/navigationContext";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";

interface DocumentRevisionsTabProps {
    revisions?: Revision[];
    onCountChange?: (count: number) => void;
    documentId?: string;
    navigationMode?: WorkspaceNavigationMode;
    workspaceReturnPath?: string;
    workspaceState?: RevisionWorkspaceState | null;
    documentAuthor?: string;
    documentStatus?: string;
    documentCreated?: string;
    revisionFile?: File | null;
    formData?: any;
    reviewers?: any[];
    approvers?: any[];
    documentNumber?: string;
    relationshipDocs?: any[];
    correlatedDocuments?: any[];
}

export const DocumentRevisionsTab: React.FC<DocumentRevisionsTabProps> = ({
    revisions = [],
    onCountChange,
    documentId = "",
    documentAuthor = "",
    documentStatus = "Draft",
    documentCreated = "",
    revisionFile = null,
    formData = null,
    reviewers = [],
    approvers = [],
    documentNumber = "",
    relationshipDocs = [],
    correlatedDocuments = []
}) => {
  const { navigateTo, navigateToPrepared } = useNavigateWithLoading();
  const [searchQuery, setSearchQuery] = useViewState("DocumentRevisionsTab.searchQuery", "");
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery.trim());
  const [currentPage, setCurrentPage] = useViewState("DocumentRevisionsTab.currentPage", 1);
  const [itemsPerPage, setItemsPerPage] = useViewState("DocumentRevisionsTab.itemsPerPage", 10);
  // Default: newest revision first. Search, sort and paging are all done by the server.
  const [sort, setSort] = useState<{ key: string; direction: SortDirection }>({ key: "revisionNumber", direction: "desc" });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // The parent reloads `revisions` after actions (upgrade, publish...); a change there must refresh this page too.
  const revisionsSignature = revisions.map((revision) => `${revision.id}:${revision.statusCode}`).join(",");

  const { items: serverRevisions, total, totalPages, loading, error, hasLoadedOnce } = useServerPagedList<Revision>(
    async () => {
      const response = await documentApi.getDocumentRevisionsPage(documentId, {
        search: debouncedSearch || undefined,
        sortBy: sort.key,
        sortDirection: sort.direction,
        page: currentPage,
        limit: itemsPerPage,
      });
      return {
        ...response,
        data: (response.data ?? []).map((revision: any) => {
          const mapped = mapRevisionSummaryFromApi(revision);
          return {
            id: mapped.id,
            revisionNumber: mapped.revisionNumber,
            created: mapped.created,
            openedBy: mapped.openedBy,
            revisionName: mapped.revisionName,
            statusBadge: mapped.statusBadge as any,
            statusCode: mapped.statusCode,
            statusLabel: mapped.statusLabel,
            canOpenAuthoringWorkspace: Boolean(revision.canOpenAuthoringWorkspace),
          } as Revision;
        }),
      };
    },
    [documentId, debouncedSearch, sort.key, sort.direction, currentPage, itemsPerPage, revisionsSignature],
    Boolean(documentId),
  );

  useEffect(() => {
    if (!loading && currentPage > totalPages) setCurrentPage(totalPages);
  }, [loading, currentPage, totalPages]);

  const handleSort = (key: string) => {
    setSort((prev) => nextSort(prev, key));
    setCurrentPage(1);
  };
  const th = (label: string, key: string, className?: string) => (
    <SortableTh label={label} sortKey={key} activeKey={sort.key} direction={sort.direction} onSort={handleSort} className={className} />
  );

    const handleRevisionClick = (revision: Revision) => {
        // A Draft revision owned by the current Author opens its own authoring
        // workspace. Every other row is historical/read-only and opens Detail.
        // The server supplies this capability for the exact revision id, so this
        // never resolves a different (for example, latest) revision.
        const canOpenAuthoringWorkspace = Boolean(revision.canOpenAuthoringWorkspace);
        const route = canOpenAuthoringWorkspace
            ? ROUTES.DOCUMENTS.REVISIONS.EDIT(revision.id)
            : ROUTES.DOCUMENTS.REVISIONS.DETAIL(revision.id);
        const returnTo = documentId
            ? ROUTES.DOCUMENTS.DETAIL(documentId)
            : ROUTES.DOCUMENTS.REVISIONS.ALL;
        const routeState = {
            from: returnTo,
            returnTo,
            parentDocumentId: documentId || undefined,
            revisionId: revision.id,
            sourceRevisionId: revision.id,
            revisionCreated: revision.created,
            revisionOpenedBy: revision.openedBy,
            documentNumber: documentNumber,
            documentName: revision.revisionName || (revision as any).documentName || "",
            documentAuthor: documentAuthor,
            documentStatus: documentStatus,
            documentCreated: documentCreated,
            fromDocumentDetail: true,
            revisionState: revision.statusBadge,
        };

        if (canOpenAuthoringWorkspace) {
            navigateTo(route, { state: routeState });
            return;
        }

        void navigateToPrepared(
            route,
            async () => ({
                ...buildRevisionDetailSnapshotState(await documentApi.getRevisionByIdSnapshot(revision.id)),
              }),
            { state: routeState },
        ).catch((error) => {
            console.error("Failed to preload revision detail from document detail", error);
            navigateTo(route, { state: routeState });
        });
    };
    // Keep the reported count equal to the server total (used for the tab badge by callers that ask for it).
    useEffect(() => {
        if (hasLoadedOnce) onCountChange?.(total);
    }, [total, hasLoadedOnce, onCountChange]);

    return (
        <div className="space-y-4">
            {/* Search Bar */}
            <div className="flex items-center gap-2">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                        type="text"
                        placeholder={tr("Search by revision number, name, or author...")}
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setCurrentPage(1);
                        }}
                        className="w-full h-9 pl-10 pr-10 border border-slate-200 rounded-lg text-sm placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                    />
                </div>
            </div>

            {/* Table */}
            <div className={cn("border rounded-xl bg-white shadow-sm overflow-hidden transition-opacity", loading && hasLoadedOnce && "opacity-60")}>
                <div className="overflow-x-auto">
                    <TableMarkup.Root className="w-full">
                        <TableMarkup.Head className="bg-slate-50 border-b border-slate-200">
                            <TableMarkup.Row>
                                <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell10}>
                                    {tr("No.")}
                                </TableMarkup.HeaderCell>
                                {th("Revision Number", "revisionNumber")}
                                {th("Created", "created", "hidden md:table-cell")}
                                {th("Opened By", "openedBy", "hidden md:table-cell")}
                                {th("Revision Name", "revisionName")}
                                {th("Status", "status")}
                            </TableMarkup.Row>
                        </TableMarkup.Head>
                        <TableMarkup.Body className="divide-y divide-slate-200 bg-white">
                            {loading && !hasLoadedOnce ? (
                                <TableMarkup.Row>
                                    <TableMarkup.Cell colSpan={6} className="py-12 text-center text-sm text-slate-500">{tr("Loading...")}</TableMarkup.Cell>
                                </TableMarkup.Row>
                            ) : error ? (
                                <TableMarkup.Row>
                                    <TableMarkup.Cell colSpan={6} className="py-12 text-center text-sm font-medium text-slate-500">{error}</TableMarkup.Cell>
                                </TableMarkup.Row>
                            ) : serverRevisions.length > 0 ? (
                                serverRevisions.map((revision, index) => (
                                    <TableMarkup.Row
                                        key={revision.id}
                                        className="hover:bg-slate-50/80 transition-colors"
                                    >
                                        <TableMarkup.Cell className={TABLE_STYLES.cell4}>
                                            {(currentPage - 1) * itemsPerPage + index + 1}
                                        </TableMarkup.Cell>
                                        <TableMarkup.Cell className="py-2 px-2 sm:py-3.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                                            <button
                                                onClick={() => handleRevisionClick(revision)}
                                                className="font-medium text-emerald-600 hover:text-emerald-700 hover:underline underline-offset-2 transition-colors cursor-pointer"
                                            >
                                                {revision.revisionNumber}
                                            </button>
                                        </TableMarkup.Cell>
                                        <TableMarkup.Cell className={TABLE_STYLES.cell8}>
                                            {revision.created}
                                        </TableMarkup.Cell>
                                        <TableMarkup.Cell className={TABLE_STYLES.cell8}>
                                            {revision.openedBy}
                                        </TableMarkup.Cell>
                                        <TableMarkup.Cell className={TABLE_STYLES.cell9}>
                                            {revision.revisionName}
                                        </TableMarkup.Cell>
                                        <TableMarkup.Cell className="py-2 px-2 sm:py-3.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                                            <StatusBadge status={revision.statusBadge as any} label={revision.statusLabel} />
                                        </TableMarkup.Cell>
                                    </TableMarkup.Row>
                                ))
                            ) : (
                                <TableMarkup.Row>
                                    <TableMarkup.Cell colSpan={6} className="py-12 text-center">
                                        <div className="flex flex-col items-center justify-center gap-2.5">
                                            <div className="h-10 w-10 rounded-full bg-slate-50 flex items-center justify-center">
                                                <Search className="h-5 w-5 text-slate-300" />
                                            </div>
                                            <p className="text-sm font-medium text-slate-500">
                                                {debouncedSearch
                                                    ? tr("No records matching your search")
                                                    : tr("No records to display")}
                                            </p>
                                        </div>
                                    </TableMarkup.Cell>
                                </TableMarkup.Row>
                            )}
                        </TableMarkup.Body>
                    </TableMarkup.Root>
                </div>

                {total > 0 && (
                    <TablePagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={total}
                        itemsPerPage={itemsPerPage}
                        onPageChange={setCurrentPage}
                        onItemsPerPageChange={(value) => {
                            setItemsPerPage(value);
                            setCurrentPage(1);
                        }}
                        showPageNumbers={false}
                    />
                )}
            </div>
        </div>
    );
};


