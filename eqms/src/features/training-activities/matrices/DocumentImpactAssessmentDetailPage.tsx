import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { FormModal } from "@/components/ui/modal/FormModal";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { SectionLoading } from "@/components/ui/loading/Loading";
import type { TabItem } from "@/components/ui/tabs/TabNav";
import { useServerTable } from "@/features/settings/shared/hooks/useServerTable";
import { AuditTrailTab } from "@/features/documents/shared/components/AuditTrailTab";
import {
  trainingError, trainingFollowUpApi, type TrainingImpactDetail, type TrainingImpactHistoryRow, type TrainingListSubmissionRow, type TrainingListedPerson, type TrainingRequiredList, type TrainingRequiredPerson,
} from "@/services/api/trainingActivities";
import { ReadonlyField, ReadonlyGrid, TrainingDetailLayout } from "../shared/TrainingDetailLayout";
import { useTrainingBack } from "../shared/useTrainingBack";
import { STATUS_COLOR, STATUS_LABEL, trainingBreadcrumbs, when } from "../shared/trainingLabels";
import { IMPACT_COLOR, IMPACT_LABEL, NEXT_ACTION_LABEL, OUTCOME_LABEL } from "./DocumentImpactAssessmentView";
import { RequiredPeopleDialog, WorkPositionBadges } from "./RequiredPeopleDialog";
import { tr } from "@/i18n";

const LIST_PATH = "/training-management/document-impact-assessment";

/** The people of a list kept for the history, in a window (a list sent to Document Control, or the list that an assessment replaced). */
function ListedPeopleModal({ title, load, onClose }: { title: string; load: () => Promise<TrainingListedPerson[]>; onClose: () => void }) {
  const [people, setPeople] = useState<TrainingListedPerson[]>();
  const [error, setError] = useState("");
  useEffect(() => { load().then(setPeople).catch((e) => setError(trainingError(e))); }, [load]);
  const columns: DataTableColumn<TrainingListedPerson>[] = [
    { id: "no", header: "No.", locked: true, cell: (_p, i) => i + 1 },
    { id: "code", header: tr("Employee ID"), cell: (p) => p.employeeCode ?? "—" },
    { id: "name", header: tr("Full Name"), cell: (p) => <span className="font-medium text-slate-900">{p.fullName}</span> },
    { id: "email", header: tr("Email"), cell: (p) => p.email ?? "—" },
    { id: "source", header: tr("Why on the list"), cell: (p) => (p.source === "POSITION"
      ? <Badge color="slate">{tr("By position")}</Badge>
      : <div className="max-w-64 whitespace-normal"><Badge color="blue">{tr("Added by hand")}</Badge>{p.reason ? <div className="text-xs text-slate-500">{p.reason}</div> : null}</div>) },
  ];
  return (
    <FormModal isOpen onClose={onClose} onConfirm={onClose} title={title} confirmText={tr("Close")} showCancel={false} size="xl">
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !people ? <SectionLoading text="Loading…" /> : (
        <DataTable rows={people} getRowKey={(p, i) => `${p.fullName}-${i}`} columns={columns} emptyState={<TableEmptyState title={tr("The list was empty")} description="" />} />
      )}
    </FormModal>
  );
}

/**
 * One line of the Document Impact Assessment: a department of the Distribution List of a document. Only for the own department or for a person who may see all departments; every other
 * department is only listed (DEC-TRAINING-2026-12-01-02). The screen only reads: assessing opens the same window as the list, and so does the list of people.
 */
export function DocumentImpactAssessmentDetailPage() {
  const { distributionId = "" } = useParams();
  // another line is another page: the tab, the lists and the windows of the line before are not carried over
  return <DocumentImpactAssessmentDetail key={distributionId} distributionId={distributionId} />;
}

function DocumentImpactAssessmentDetail({ distributionId }: { distributionId: string }) {
  const navigate = useNavigate();
  const goBack = useTrainingBack(LIST_PATH);
  const [detail, setDetail] = useState<TrainingImpactDetail>();
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [reloadKey, setReloadKey] = useState(0);
  const [people, setPeople] = useState<TrainingRequiredList>();
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [viewing, setViewing] = useState<{ title: string; load: () => Promise<TrainingListedPerson[]> }>();

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  useEffect(() => {
    let alive = true;
    trainingFollowUpApi.impactDetail(distributionId).then((d) => { if (alive) { setDetail(d); setError(""); } }).catch((e) => { if (alive) setError(trainingError(e)); });
    trainingFollowUpApi.requiredPeople(distributionId).then((l) => { if (alive) setPeople(l); }).catch(() => { if (alive) setPeople(undefined); });
    return () => { alive = false; };
  }, [distributionId, reloadKey]);

  const assessmentsFetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingFollowUpApi.impactAssessments(distributionId, params as Record<string, string | number | undefined>), [distributionId]);
  const submissionsFetcher = useCallback((params: Record<string, string | number | boolean | undefined>) => trainingFollowUpApi.impactSubmissions(distributionId, params as Record<string, string | number | undefined>), [distributionId]);
  const assessments = useServerTable<TrainingImpactHistoryRow>({ persistKey: `training.documentImpactAssessment.detail.assessments.${distributionId}`, liveTypes: ["TRAINING"], fetcher: assessmentsFetcher, defaultSortBy: "", initialItemsPerPage: 10, syncToUrl: false });
  const submissions = useServerTable<TrainingListSubmissionRow>({ persistKey: `training.documentImpactAssessment.detail.submissions.${distributionId}`, liveTypes: ["TRAINING"], fetcher: submissionsFetcher, defaultSortBy: "", initialItemsPerPage: 10, syncToUrl: false });

  const title = tr("Document Impact Assessment Details");
  const crumbs = trainingBreadcrumbs(navigate, "documentImpactAssessment", title);
  const tabs: TabItem[] = [
    { id: "overview", label: tr("General Information") },
    { id: "people", label: tr("People to Be Trained"), count: people?.people.length },
    { id: "assessments", label: tr("Assessment History"), count: assessments.totalItems },
    { id: "submissions", label: tr("Lists Sent"), count: submissions.totalItems },
    { id: "audit", label: tr("Audit Trail") },
  ];

  const peopleColumns: DataTableColumn<TrainingRequiredPerson>[] = [
    { id: "no", header: "No.", locked: true, cell: (_p, i) => i + 1 },
    { id: "code", header: tr("Employee ID"), cell: (p) => p.employeeCode ?? "—" },
    { id: "name", header: tr("Full Name"), cell: (p) => <span className="font-medium text-slate-900">{p.fullName}</span> },
    { id: "email", header: tr("Email"), cell: (p) => p.email ?? "—" },
    { id: "workPosition", header: tr("Work Position"), cell: (p) => <WorkPositionBadges person={p} /> },
    { id: "position", header: tr("Job Title"), cell: (p) => p.position ?? "—" },
    { id: "source", header: tr("Why on the list"), cell: (p) => (p.source === "POSITION"
      ? <Badge color="slate">{tr("By position")}</Badge>
      : <div className="max-w-64 whitespace-normal"><Badge color="blue">{tr("Added by hand")}</Badge>{p.reason ? <div className="text-xs text-slate-500">{p.reason}</div> : null}</div>) },
  ];
  const assessmentColumns: DataTableColumn<TrainingImpactHistoryRow>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, i) => (assessments.currentPage - 1) * assessments.itemsPerPage + i + 1 },
    { id: "when", header: tr("Assessed On (Date - Time)"), cell: (r) => when(r.assessedAt) },
    { id: "by", header: tr("Assessed By"), cell: (r) => r.assessedByName },
    { id: "outcome", header: tr("Result of the assessment"), cell: (r) => <div className="max-w-72 whitespace-normal">{tr(OUTCOME_LABEL[r.outcome] ?? r.outcome)}</div> },
    { id: "positions", header: tr("Work Positions"), cell: (r) => <div className="max-w-72 whitespace-normal">{r.positionNames || "—"}</div> },
    { id: "reason", header: tr("Reason"), cell: (r) => <div className="max-w-80 whitespace-normal">{r.reason || "—"}</div> },
    { id: "signed", header: tr("Signature"), cell: (r) => (r.signed ? <Badge color="emerald">{tr("Signed")}</Badge> : <Badge color="slate">{tr("Not signed")}</Badge>) },
    { id: "previous", header: tr("List it replaced"), cell: (r) => (r.hasPreviousList
      ? <Button size="sm" variant="outline-emerald" onClick={() => setViewing({ title: tr("List it replaced"), load: () => trainingFollowUpApi.impactAssessmentPeople(distributionId, r.id) })}>{tr("View")}</Button>
      : "—") },
  ];
  const submissionColumns: DataTableColumn<TrainingListSubmissionRow>[] = [
    { id: "no", header: "No.", locked: true, cell: (_r, i) => (submissions.currentPage - 1) * submissions.itemsPerPage + i + 1 },
    { id: "when", header: tr("Sent On (Date - Time)"), cell: (r) => when(r.submittedAt) },
    { id: "by", header: tr("Sent By"), cell: (r) => r.submittedByName },
    { id: "count", header: tr("Number of people"), cell: (r) => r.peopleCount },
    { id: "signed", header: tr("Signature"), cell: (r) => (r.signed ? <Badge color="emerald">{tr("Signed")}</Badge> : <Badge color="slate">{tr("Not signed")}</Badge>) },
    { id: "people", header: tr("People to Be Trained"), cell: (r) => <Button size="sm" variant="outline-emerald" onClick={() => setViewing({ title: tr("List sent to Document Control"), load: () => trainingFollowUpApi.impactSubmissionPeople(distributionId, r.id) })}>{tr("View")}</Button> },
  ];

  if (!detail) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageHeader title={title} breadcrumbItems={crumbs} />
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <SectionLoading text="Loading…" />}
      </div>
    );
  }
  const pagination = (t: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number; setCurrentPage: (p: number) => void; setItemsPerPage: (n: number) => void }) => (
    t.totalItems > 0 ? <TablePagination currentPage={t.currentPage} totalPages={t.totalPages} totalItems={t.totalItems} itemsPerPage={t.itemsPerPage} onPageChange={t.setCurrentPage} onItemsPerPageChange={t.setItemsPerPage} /> : undefined
  );
  const footer = (
    <>
      {detail.canAssess && <Button size="sm" variant="outline-emerald" onClick={() => navigate(`${LIST_PATH}?assess=${detail.id}`)}>{detail.impactStatus === "PENDING" ? tr("Assess Impact") : tr("Assess Again")}</Button>}
      {detail.needsTraining && <Button size="sm" variant="outline-emerald" onClick={() => setPeopleOpen(true)}>{detail.canSendList && detail.listPending ? tr("Send the List of People") : tr("People to Be Trained")}</Button>}
      {detail.activityId && <Button size="sm" variant="outline-emerald" onClick={() => navigate(`/training-management/activities/${detail.activityId}`)}>{tr("View Training Activity")}</Button>}
    </>
  );
  return (
    <>
      <TrainingDetailLayout title={title} breadcrumbItems={crumbs} onBack={goBack} tabs={tabs} activeTab={tab} onTab={setTab} tabLayoutId="training-impact-detail-tabs" footer={footer}>
        {tab === "overview" && (
          <ReadonlyGrid>
            <ReadonlyField label={tr("Document Number")} value={detail.documentNumber} />
            <ReadonlyField label={tr("Document Name")} value={detail.documentName} />
            <ReadonlyField label={tr("Revision Number")} value={detail.revisionNumber} />
            <ReadonlyField label={tr("Training Number")} value={detail.trainingNumber} />
            <ReadonlyField label={tr("Department")} value={detail.departmentName} />
            <ReadonlyField label={tr("Training Status")}><div className="flex min-h-9 items-center">{detail.activityStatus ? <Badge color={STATUS_COLOR[detail.activityStatus] ?? "slate"}>{STATUS_LABEL[detail.activityStatus] ?? detail.activityStatus}</Badge> : "—"}</div></ReadonlyField>
            <ReadonlyField label={tr("Impact on the Matrix")}><div className="flex min-h-9 items-center"><Badge color={IMPACT_COLOR[detail.impactStatus]}>{tr(IMPACT_LABEL[detail.impactStatus])}</Badge></div></ReadonlyField>
            <ReadonlyField label={tr("Action Needed")} value={NEXT_ACTION_LABEL[detail.nextAction ?? ""] ? tr(NEXT_ACTION_LABEL[detail.nextAction ?? ""]) : "—"} />
            <ReadonlyField label={tr("Result of the assessment")} value={detail.outcome ? tr(OUTCOME_LABEL[detail.outcome] ?? detail.outcome) : "—"} />
            <ReadonlyField label={tr("Work Positions")} value={detail.positionNames.length ? detail.positionNames.join(", ") : "—"} />
            <ReadonlyField label={tr("Assessed By")} value={detail.assessedByName} />
            <ReadonlyField label={tr("Assessed On (Date - Time)")} value={when(detail.assessedAt)} />
            <ReadonlyField label={tr("Effective matrix version")} value={detail.effectiveMatrixVersion != null ? String(detail.effectiveMatrixVersion) : tr("The department has no effective matrix yet.")} />
            <ReadonlyField label={tr("Reason")} value={detail.assessmentReason} wide multiline />
          </ReadonlyGrid>
        )}
        {tab === "people" && (
          <DataTable rows={people?.people ?? []} getRowKey={(p) => p.personId} columns={peopleColumns}
            emptyState={<TableEmptyState title={detail.needsTraining ? tr("Nobody is on the list yet") : tr("This department needs no training on the document")} description="" />} />
        )}
        {tab === "assessments" && (
          <DataTable rows={assessments.items} getRowKey={(r) => r.id} isLoading={assessments.isLoading} columns={assessmentColumns}
            emptyState={<TableEmptyState title={tr("Not assessed yet")} description="" />} pagination={pagination(assessments)} />
        )}
        {tab === "submissions" && (
          <DataTable rows={submissions.items} getRowKey={(r) => r.id} isLoading={submissions.isLoading} columns={submissionColumns}
            emptyState={<TableEmptyState title={tr("No list was sent to Document Control yet")} description="" />} pagination={pagination(submissions)} />
        )}
        {tab === "audit" && <AuditTrailTab entityId={detail.documentId} entityType="DOCUMENT" />}
      </TrainingDetailLayout>
      {peopleOpen && <RequiredPeopleDialog line={detail} readOnly={!detail.canSendList} onClose={() => setPeopleOpen(false)} onChanged={reload} />}
      {viewing && <ListedPeopleModal title={viewing.title} load={viewing.load} onClose={() => setViewing(undefined)} />}
    </>
  );
}
