import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { usePermissions } from "@/hooks/usePermissions";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { useServerTable } from "@/hooks/useServerTable";
import {
  trainingJobsApi, trainingRecordsApi, trainingReviewsApi, trainingSpecimenApi,
  type TrainingJobSummary, type TrainingPage, type TrainingPersonnelReviewSummary, type TrainingRecord, type TrainingSpecimen,
} from "@/api/trainingActivities";
import { JOB_STATUS_COLOR, JOB_STATUS_LABEL } from "@/features/training-activities/jobs/TrainingJobListView";
import { REVIEW_KIND_LABEL, REVIEW_STATUS_COLOR, REVIEW_STATUS_LABEL } from "@/utils/labels/personnelReviewLabels";
import { METHOD_LABEL, day, when } from "@/utils/labels/trainingLabels";
import { tr, trFormat } from "@/i18n";

type Kind = string;
/** A tab of the screen itself (the copies sent to departments of a job assignment) that sits first in the same card. */
export interface ExtraRelatedTab { id: string; label: string; node: ReactNode }
const SPECIMEN_LABEL: Record<string, string> = { PENDING_CONFIRMATION: "Not confirmed (earlier workflow)", APPROVED: "Current", OBSOLETED: "Superseded" };
const RESULT_LABEL: Record<string, string> = { PASSED: "Qualified", READ: "Read and understood", ATTENDED: "Attended", TRAINER: "Trainer" };

type Sorted = (key: string) => { direction?: "asc" | "desc"; onSort: () => void };

/**
 * A server table of what the training module holds about one person, newest first: a search box above, a sortable header, drag-to-scroll, 10 rows a page. The search, the sort and the paging are
 * all done by the server, with the same scope as on the list of the module. `columns` receives the offset of the page (for the number) and the helper that makes a column sortable.
 */
function RelatedTable<T extends { id: string }>({ persistKey, personId, fetcher, columns, empty, defaultSortBy, searchPlaceholder }: {
  persistKey: string; personId: string; defaultSortBy: string; empty: string; searchPlaceholder: string;
  fetcher: (params: Record<string, string | number | boolean | undefined>) => Promise<TrainingPage<T>>;
  columns: (offset: number, sorted: Sorted) => DataTableColumn<T>[];
}) {
  const drag = useTableDragScroll();
  const extraParams = useMemo(() => ({ personId }), [personId]);
  const table = useServerTable<T>({ persistKey, liveTypes: ["TRAINING"], fetcher, defaultSortBy, defaultSortDirection: "desc", extraParams, initialItemsPerPage: 10, syncToUrl: false });
  const sorted: Sorted = (key) => ({ direction: table.sortConfig.key === key ? table.sortConfig.direction : undefined, onSort: () => table.handleSort(key) });
  return (
    <div className="space-y-3 pb-4">
      <FilterSearchInput aria-label={tr("Search")} value={table.searchQuery} onChange={(value) => { table.setSearchQuery(value); table.setCurrentPage(1); }} placeholder={searchPlaceholder} />
      <DataTable
        rows={table.items} getRowKey={(r) => r.id} isLoading={table.isLoading}
        columns={columns((table.currentPage - 1) * table.itemsPerPage, sorted)}
        emptyState={<TableEmptyState title={empty} description={table.searchQuery ? tr("Change the search.") : ""} />}
        scrollerRef={drag.scrollerRef} scrollProps={drag.dragEvents} isDragging={drag.isDragging}
        pagination={table.totalItems > 0 ? <TablePagination currentPage={table.currentPage} totalPages={table.totalPages} totalItems={table.totalItems} itemsPerPage={table.itemsPerPage} onPageChange={table.setCurrentPage} onItemsPerPageChange={table.setItemsPerPage} /> : undefined}
      />
    </div>
  );
}

/**
 * What the training module holds about the same person, under the footer buttons of a detail screen, as the sub-tabs of Document Details do: the personal training
 * records, the job assignments, the training reviews and the specimen signatures. Each tab is shown only to a person who may open that screen, and the server
 * applies the same scope as on the list; every row opens its own record.
 */
export function TrainingPersonRelatedCard({ personId, extraTabs = [] }: { personId: string; extraTabs?: ExtraRelatedTab[] }) {
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const tabs: (TabItem & { id: Kind })[] = [
    ...extraTabs.map((t) => ({ id: t.id, label: t.label })),
    ...(hasPermission("training.record.view") ? [{ id: "records" as const, label: tr("Training Records") }] : []),
    ...(hasPermission("training.job_assignment.view") ? [{ id: "jobs" as const, label: tr("Job Assignments") }, { id: "reviews" as const, label: tr("Training Reviews") }] : []),
    ...(hasPermission("training.signature.view") || hasPermission("training.signature.manage") ? [{ id: "specimens" as const, label: tr("Specimen Signatures") }] : []),
  ];
  const [chosen, setChosen] = useState<Kind>();
  // the job assignment whose whole list of Work Positions is open
  const [positionsOf, setPositionsOf] = useState<{ issueNo: number | string; names: string[] }>();
  if (tabs.length === 0) return null;
  const active = tabs.some((t) => t.id === chosen) ? (chosen as Kind) : tabs[0].id;
  const link = (text: string, to: string) => <button type="button" className="font-medium text-emerald-600 hover:underline" onClick={() => navigate(to)}>{text}</button>;
  const no = (offset: number) => ({ id: "rowNo", header: "No.", locked: true, cell: (_r: unknown, i: number) => offset + i + 1 });

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <TabNav tabs={tabs} activeTab={active} onChange={(id) => setChosen(id as Kind)} variant="simple-underline" />
      <div className="p-4 md:p-5">
        {/* kept mounted while another tab is open: a tab may put a command in the command row of the screen */}
        {extraTabs.map((t) => <div key={t.id} hidden={t.id !== active}>{t.node}</div>)}
        {active === "records" && (
          <RelatedTable<TrainingRecord> persistKey="training.related.records" personId={personId} fetcher={trainingRecordsApi.list} defaultSortBy="completedOn" empty="No training record" searchPlaceholder={tr("Search training, training number or SOP…")}
            columns={(offset, sorted) => [
              no(offset),
              { id: "number", header: tr("Training Number"), sort: sorted("trainingNumber"), cell: (r) => link(r.trainingNumber, `/training-management/activities/${r.activityId}`) },
              { id: "topic", header: "Training", sort: sorted("topicText"), cell: (r) => <div className="min-w-64 whitespace-normal">{r.topicText}</div> },
              { id: "method", header: "Mode", sort: sorted("method"), cell: (r) => METHOD_LABEL[r.method] ?? r.method },
              { id: "result", header: "Result", sort: sorted("result"), cell: (r) => (r.voidedAt ? <Badge color="red">{tr("Voided")}</Badge> : tr(RESULT_LABEL[r.result] ?? r.result)) },
              { id: "on", header: tr("Completed On"), sort: sorted("completedOn"), cell: (r) => day(r.completedOn) },
            ]} />
        )}
        {active === "jobs" && (
          <RelatedTable<TrainingJobSummary> persistKey="training.related.jobs" personId={personId} fetcher={trainingJobsApi.list} defaultSortBy="createdAt" empty="No job assignment" searchPlaceholder={tr("Search work position or department…")}
            columns={(offset, sorted) => [
              no(offset),
              { id: "issue", header: "Issue", sort: sorted("issue"), cell: (j) => link(trFormat("Issue {number}", { number: j.issueNo }), `/training-management/job-assignments/${j.id}`) },
              {
                id: "position",
                header: tr("Work Positions"),
                sort: sorted("position"),
                // an issuance lists the whole set of roles: the first ones are written, the rest are a number that opens the whole list
                cell: (j) => {
                  const names = (j.positionName ?? "").split(", ").filter(Boolean);
                  const shown = names.slice(0, 3).join(", ");
                  return (
                    <span>
                      {shown}
                      {names.length > 3 && (
                        <button type="button" className="ml-1.5 whitespace-nowrap font-medium text-emerald-600 hover:underline" onClick={() => setPositionsOf({ issueNo: j.issueNo, names })}>
                          {trFormat("+{count} more", { count: names.length - 3 })}
                        </button>
                      )}
                    </span>
                  );
                },
              },
              { id: "type", header: tr("Type"), sort: sorted("type"), cell: (j) => (j.caseType === "INITIAL" ? tr("Initial") : tr("Change")) },
              { id: "status", header: "Status", sort: sorted("status"), cell: (j) => <Badge color={JOB_STATUS_COLOR[j.status]}>{JOB_STATUS_LABEL[j.status]}</Badge> },
              { id: "effective", header: "Effective", sort: sorted("effective"), cell: (j) => day(j.effectiveAt) },
            ]} />
        )}
        {active === "reviews" && (
          <RelatedTable<TrainingPersonnelReviewSummary> persistKey="training.related.reviews" personId={personId} fetcher={trainingReviewsApi.list} defaultSortBy="createdAt" empty="No training review" searchPlaceholder={tr("Search note or opened by…")}
            columns={(offset, sorted) => [
              no(offset),
              { id: "no", header: "Review", cell: (r) => link(trFormat("Review {number}", { number: r.reviewNo }), `/training-management/personnel-reviews/${r.id}`) },
              { id: "kind", header: "Event", sort: sorted("kind"), cell: (r) => REVIEW_KIND_LABEL[r.kind] ?? r.kind },
              { id: "status", header: "Status", sort: sorted("status"), cell: (r) => <Badge color={REVIEW_STATUS_COLOR[r.status]}>{REVIEW_STATUS_LABEL[r.status]}</Badge> },
              { id: "open", header: tr("Open Items"), sort: sorted("openItems"), cell: (r) => r.openItems },
              { id: "created", header: tr("Created Time"), sort: sorted("createdAt"), cell: (r) => when(r.createdAt) },
            ]} />
        )}
        {active === "specimens" && (
          <RelatedTable<TrainingSpecimen> persistKey="training.related.specimens" personId={personId} fetcher={trainingSpecimenApi.list} defaultSortBy="createdAt" empty="No specimen signature" searchPlaceholder={tr("Search reason or uploaded by…")}
            columns={(offset, sorted) => [
              no(offset),
              { id: "version", header: "Version", sort: sorted("version"), cell: (s) => link(trFormat("Version {number}", { number: s.versionNo }), `/training-management/specimen-signatures?search=${encodeURIComponent(s.employeeCode ?? s.fullName)}`) },
              { id: "status", header: "Status", sort: sorted("status"), cell: (s) => tr(SPECIMEN_LABEL[s.status] ?? s.status) },
              { id: "effective", header: "Effective", sort: sorted("effective"), cell: (s) => day(s.effectiveDate) },
              { id: "uploaded", header: tr("Uploaded By"), sort: sorted("uploadedBy"), cell: (s) => s.uploadedByName },
              { id: "confirmed", header: tr("Confirmed By"), sort: sorted("confirmedBy"), cell: (s) => s.confirmedByName ?? "—" },
            ]} />
        )}
      </div>
      {positionsOf && (
        <Drawer title={tr("Work Positions")} subtitle={trFormat("Issue {number}", { number: positionsOf.issueNo })} onClose={() => setPositionsOf(undefined)}>
          <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {positionsOf.names.map((name, i) => (
              <li key={`${i}-${name}`} className="flex gap-3 px-4 py-2.5 text-sm text-slate-900">
                <span className="w-6 shrink-0 text-slate-400">{i + 1}</span>
                <span className="min-w-0 break-words">{name}</span>
              </li>
            ))}
          </ol>
        </Drawer>
      )}
    </div>
  );
}
