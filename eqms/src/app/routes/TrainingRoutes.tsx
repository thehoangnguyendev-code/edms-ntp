import React, { Suspense, lazy } from 'react';
import { Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { LoadingFallback } from './LoadingFallback';
import { ProtectedRoute } from '@/app/routes/ProtectedRoute';
import { workflowPermissions } from '@/features/workflow-diagrams/workflowDiagramModel';

const WorkflowDiagramsView = lazy(() => import('@/features/workflow-diagrams/WorkflowDiagramsView').then((m) => ({ default: m.WorkflowDiagramsView })));
const WorkflowDiagramEditView = lazy(() => import('@/features/workflow-diagrams/WorkflowDiagramEditView').then((m) => ({ default: m.WorkflowDiagramEditView })));

// ==================== LAZY LOADED ====================
const TrainingActivityListView = lazy(() => import('@/features/training-activities/activities/TrainingActivityListView').then(m => ({ default: m.TrainingActivityListView })));
const TrainingSessionWorkspaceView = lazy(() => import('@/features/training-activities/activities/TrainingSessionWorkspaceView').then(m => ({ default: m.TrainingSessionWorkspaceView })));
const TrainingActivityCreateView = lazy(() => import('@/features/training-activities/activities/TrainingActivityCreateView').then(m => ({ default: m.TrainingActivityCreateView })));
const TrainingActivityDetailView = lazy(() => import('@/features/training-activities/activities/TrainingActivityDetailView').then(m => ({ default: m.TrainingActivityDetailView })));
const TrainingAssessmentListView = lazy(() => import('@/features/training-activities/assessments/TrainingAssessmentListView').then(m => ({ default: m.TrainingAssessmentListView })));
const TrainingAssessmentDetailView = lazy(() => import('@/features/training-activities/assessments/TrainingAssessmentDetailView').then(m => ({ default: m.TrainingAssessmentDetailView })));
const TrainingMatrixLandingView = lazy(() => import('@/features/training-activities/matrices/TrainingMatrixLandingView').then(m => ({ default: m.TrainingMatrixLandingView })));
const TrainingMatrixVersionView = lazy(() => import('@/features/training-activities/matrices/TrainingMatrixVersionView').then(m => ({ default: m.TrainingMatrixVersionView })));
const DocumentImpactAssessmentView = lazy(() => import('@/features/training-activities/matrices/DocumentImpactAssessmentView').then(m => ({ default: m.DocumentImpactAssessmentView })));
const TrainingRecordsView = lazy(() => import('@/features/training-activities/records/TrainingRecordsView').then(m => ({ default: m.TrainingRecordsView })));
const TrainingNumberAllocationLogView = lazy(() => import('@/features/training-activities/records/TrainingNumberAllocationLogView').then(m => ({ default: m.TrainingNumberAllocationLogView })));
const TrainingComplianceView = lazy(() => import('@/features/training-activities/compliance/TrainingComplianceView').then(m => ({ default: m.TrainingComplianceView })));
const TrainingJobListView = lazy(() => import('@/features/training-activities/jobs/TrainingJobListView').then(m => ({ default: m.TrainingJobListView })));
const TrainingJobCreateView = lazy(() => import('@/features/training-activities/jobs/TrainingJobCreateView').then(m => ({ default: m.TrainingJobCreateView })));
const TrainingJobDetailView = lazy(() => import('@/features/training-activities/jobs/TrainingJobDetailView').then(m => ({ default: m.TrainingJobDetailView })));
const PersonnelReviewListView = lazy(() => import('@/features/training-activities/personnel-reviews/PersonnelReviewListView').then(m => ({ default: m.PersonnelReviewListView })));
const PersonnelReviewDetailView = lazy(() => import('@/features/training-activities/personnel-reviews/PersonnelReviewDetailView').then(m => ({ default: m.PersonnelReviewDetailView })));
const TrainingExamView = lazy(() => import('@/features/training-activities/activities/TrainingExamView').then(m => ({ default: m.TrainingExamView })));
const TrainingMyParticipationView = lazy(() => import('@/features/training-activities/activities/TrainingMyParticipationView').then(m => ({ default: m.TrainingMyParticipationView })));
const TrainingSpecimenDetailView = lazy(() => import('@/features/training-activities/specimens/TrainingSpecimenDetailView').then(m => ({ default: m.TrainingSpecimenDetailView })));
const TrainingSpecimenView = lazy(() => import('@/features/training-activities/specimens/TrainingSpecimenView').then(m => ({ default: m.TrainingSpecimenView })));
const TrainingRecordExportsView = lazy(() => import('@/features/training-activities/records/TrainingRecordExportsView').then(m => ({ default: m.TrainingRecordExportsView })));
const TrainingRequirementListView = lazy(() => import('@/features/training-activities/requirements/TrainingRequirementListView').then(m => ({ default: m.TrainingRequirementListView })));
const DocumentImpactAssessmentDetailView = lazy(() => import('@/features/training-activities/matrices/DocumentImpactAssessmentDetailView').then(m => ({ default: m.DocumentImpactAssessmentDetailView })));
const TrainingRequirementDetailView = lazy(() => import('@/features/training-activities/requirements/TrainingRequirementDetailView').then(m => ({ default: m.TrainingRequirementDetailView })));
const TrainingLegacyEvidenceView = lazy(() => import('@/features/training-activities/records/TrainingLegacyEvidenceView').then(m => ({ default: m.TrainingLegacyEvidenceView })));
const MyTrainingView = lazy(() => import('@/features/training-activities/my-training/MyTrainingView').then(m => ({ default: m.MyTrainingView })));

/** The earlier address of My Training (one page, four tabs) and the links that carry ?tab=: they go to My Tasks or My Records. */
function MyTrainingRedirect() {
  const { search } = useLocation();
  const tab = new URLSearchParams(search).get('tab');
  if (tab === 'records' || tab === 'copies') return <Navigate to={`${ROUTES.TRAINING.MY_RECORDS}${tab === 'copies' ? '?tab=copies' : ''}`} replace />;
  return <Navigate to={`${ROUTES.TRAINING.MY_TASKS}${tab === 'sign' ? '?tab=sign' : ''}`} replace />;
}

/** Earlier addresses of the Training Tests Library: the same page under the new address, with the same id and query. */
function TestsLibraryRedirect() {
  const { pathname, search } = useLocation();
  const target = pathname
    .replace(/^\/training-management\/assessments/, '/training-management/tests-library')
    .replace(/^\/training-management\/tests(?=\/|$)/, '/training-management/tests-library');
  return <Navigate to={`${target}${search}`} replace />;
}

const guardedTrainingElement = (permission: string | string[], element: React.ReactNode) => (
  <ProtectedRoute requiredPermissions={Array.isArray(permission) ? permission : [permission]}>
    <Suspense fallback={<LoadingFallback />}>{element}</Suspense>
  </ProtectedRoute>
);

/** The Training Tests Library is for the people who view, manage or approve its tests (the same rights as the menu entry and the server). */
const ASSESSMENT_PERMISSIONS = ["training.assessment.view", "training.assessment.manage", "training.assessment.manage_all", "training.assessment.approve"];
/** Creating and changing: a person who manages their own tests, or all of them (the server decides which test each may change). */
const ASSESSMENT_MANAGE_PERMISSIONS = ["training.assessment.manage", "training.assessment.manage_all"];

// ==================== TRAINING ROUTES ====================
export function trainingRoutes() {
  return (
    <Route
      path="training-management"
      element={
        <ProtectedRoute requiredPermissions={["training.module.view"]}>
          <Outlet />
        </ProtectedRoute>
      }
    >
      <Route path="activities" element={guardedTrainingElement("training.activity.view", <TrainingActivityListView />)} />
      <Route path="activities/new" element={guardedTrainingElement("training.activity.organize", <TrainingActivityCreateView />)} />
      {/* Read by the permission to view activities, or by a person named in the flow of this one (trainer, approver, list preparer): the server decides (owner 2026-12-04). */}
      <Route path="activities/:activityId" element={guardedTrainingElement("training.module.view", <TrainingActivityDetailView />)} />
      <Route path="activities/:activityId/edit" element={guardedTrainingElement("training.activity.organize", <TrainingActivityDetailView mode="edit" />)} />
      <Route path="activities/:activityId/sessions/:sessionId/workspace" element={guardedTrainingElement("training.module.view", <TrainingSessionWorkspaceView />)} />
      <Route path="activities/:activityId/prepare" element={guardedTrainingElement("training.module.view", <TrainingActivityDetailView mode="prepare" />)} />
      <Route path="activities/:activityId/conduct" element={guardedTrainingElement("training.module.view", <TrainingActivityDetailView mode="conduct" />)} />
      {/* The review step of the content was retired (2026-11-23): a link to it, from a notice sent before, opens the approval. */}
      <Route path="activities/:activityId/review" element={<Navigate to="../approve" relative="path" replace />} />
      <Route path="activities/:activityId/approve" element={guardedTrainingElement("training.module.view", <TrainingActivityDetailView mode="approve" />)} />
      <Route path="activities/:activityId/confirm" element={guardedTrainingElement("training.activity.close", <TrainingActivityDetailView mode="confirm" />)} />
      <Route path="activities/:activityId/participate" element={guardedTrainingElement("training.module.view", <TrainingActivityDetailView mode="participate" />)} />
      <Route path="participations/:participantId" element={guardedTrainingElement("training.self.view", <TrainingMyParticipationView />)} />
      <Route path="participations/:participantId/test" element={guardedTrainingElement("training.self.view", <TrainingExamView />)} />
      <Route path="check-in" element={guardedTrainingElement("training.self.view", <MyTrainingView section="tasks" openCheckIn />)} />
      <Route path="workflow" element={guardedTrainingElement(workflowPermissions("TRAINING"), <WorkflowDiagramsView key="TRAINING" module="TRAINING" />)} />
      <Route path="workflow/:diagramId/edit" element={guardedTrainingElement("training.workflow_diagram.manage", <WorkflowDiagramEditView key="TRAINING" module="TRAINING" />)} />
      {/* earlier addresses (assessments, tests) lead to the Training Tests Library */}
      <Route path="assessments/*" element={<TestsLibraryRedirect />} />
      <Route path="tests/*" element={<TestsLibraryRedirect />} />
      <Route path="tests-library" element={guardedTrainingElement(ASSESSMENT_PERMISSIONS, <TrainingAssessmentListView />)} />
      <Route path="tests-library/new" element={guardedTrainingElement(ASSESSMENT_MANAGE_PERMISSIONS, <TrainingAssessmentDetailView isNew />)} />
      <Route path="tests-library/:assessmentId" element={guardedTrainingElement(ASSESSMENT_PERMISSIONS, <TrainingAssessmentDetailView />)} />
      <Route path="tests-library/:assessmentId/edit" element={guardedTrainingElement(ASSESSMENT_MANAGE_PERMISSIONS, <TrainingAssessmentDetailView mode="edit" />)} />
      <Route path="matrix" element={guardedTrainingElement("training.matrix.view", <TrainingMatrixLandingView />)} />
      <Route path="matrix/:versionId" element={guardedTrainingElement("training.matrix.view", <TrainingMatrixVersionView />)} />
      <Route path="document-impact-assessment" element={guardedTrainingElement("training.matrix.view", <DocumentImpactAssessmentView />)} />
      <Route path="document-impact-assessment/:distributionId" element={guardedTrainingElement("training.matrix.view", <DocumentImpactAssessmentDetailView />)} />
      {/* The screen was called Document Trainings: the address in notifications already sent, in bookmarks and in the last route of a person still works. */}
      <Route path="document-trainings" element={<Navigate to={ROUTES.TRAINING.DOCUMENT_IMPACT_ASSESSMENT} replace />} />
      <Route path="records" element={guardedTrainingElement("training.record.view", <TrainingRecordsView />)} />
      <Route path="job-assignments" element={guardedTrainingElement("training.job_assignment.view", <TrainingJobListView />)} />
      <Route path="job-assignments/new" element={guardedTrainingElement("training.job_assignment.manage", <TrainingJobCreateView />)} />
      <Route path="job-assignments/:jobId" element={<Suspense fallback={<LoadingFallback />}><TrainingJobDetailView /></Suspense>} />
      <Route path="personnel-reviews" element={guardedTrainingElement("training.job_assignment.view", <PersonnelReviewListView />)} />
      {/* the checklists moved to System Administration, Training Administration: the old address still works */}
      <Route path="personnel-reviews/templates" element={<Navigate to={ROUTES.SETTINGS.TRAINING_ADMINISTRATION.REVIEW_CHECKLISTS} replace />} />
      <Route path="personnel-reviews/:reviewId" element={<Suspense fallback={<LoadingFallback />}><PersonnelReviewDetailView /></Suspense>} />
      <Route path="specimen-signatures" element={<Suspense fallback={<LoadingFallback />}><TrainingSpecimenView /></Suspense>} />
      <Route path="specimen-signatures/:specimenId" element={<Suspense fallback={<LoadingFallback />}><TrainingSpecimenDetailView /></Suspense>} />
      <Route path="record-exports" element={guardedTrainingElement("training.record.export", <TrainingRecordExportsView />)} />
      <Route path="requirements" element={guardedTrainingElement("training.requirement.view", <TrainingRequirementListView />)} />
      <Route path="requirements/:requirementId" element={<Suspense fallback={<LoadingFallback />}><TrainingRequirementDetailView /></Suspense>} />
      <Route path="requirements/:requirementId/edit" element={<Suspense fallback={<LoadingFallback />}><TrainingRequirementDetailView mode="edit" /></Suspense>} />
      <Route path="requirements/:requirementId/review" element={<Suspense fallback={<LoadingFallback />}><TrainingRequirementDetailView mode="review" /></Suspense>} />
      <Route path="requirements/:requirementId/approve" element={<Suspense fallback={<LoadingFallback />}><TrainingRequirementDetailView mode="approve" /></Suspense>} />
      <Route path="requirements/:requirementId/track" element={<Suspense fallback={<LoadingFallback />}><TrainingRequirementDetailView mode="track" /></Suspense>} />
      <Route path="legacy-evidence" element={guardedTrainingElement("training.activity.view", <TrainingLegacyEvidenceView />)} />
      <Route path="compliance" element={guardedTrainingElement("training.compliance.view", <TrainingComplianceView />)} />
      <Route path="number-allocation-log" element={guardedTrainingElement("training.compliance.view", <TrainingNumberAllocationLogView />)} />
      <Route path="my-training" element={<MyTrainingRedirect />} />
      <Route path="my-training/tasks" element={guardedTrainingElement("training.self.view", <MyTrainingView section="tasks" />)} />
      <Route path="my-training/records" element={guardedTrainingElement("training.self.view", <MyTrainingView section="records" />)} />

      {/* Default redirect */}
      <Route index element={<Navigate to={ROUTES.TRAINING.ACTIVITIES} replace />} />
    </Route>
  );
}
