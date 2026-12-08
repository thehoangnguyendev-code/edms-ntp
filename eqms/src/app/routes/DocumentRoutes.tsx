import React, { Suspense, lazy } from 'react';
import { Route, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { NavigateFunction } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { ROUTES } from '@/config/routes';
import { LoadingFallback } from './LoadingFallback';
import { navigateBack, type BackNavigationLocationState } from '@/lib/navigation/backNavigation';
import { ProtectedRoute } from '@/app/routes/ProtectedRoute';
import { workflowPermissions } from '@/features/workflow-diagrams/workflowDiagramModel';

const WorkflowDiagramsView = lazy(() => import('@/features/workflow-diagrams/WorkflowDiagramsView').then((m) => ({ default: m.WorkflowDiagramsView })));
const WorkflowDiagramEditView = lazy(() => import('@/features/workflow-diagrams/WorkflowDiagramEditView').then((m) => ({ default: m.WorkflowDiagramEditView })));

// ==================== LAZY LOADED ====================
const DetailDocumentView = lazy(() => import('@/features/documents/document-detail/DetailDocumentView').then(m => ({ default: m.DetailDocumentView })));
const DocumentsView = lazy(() => import('@/features/documents/document-list/DocumentsView').then(m => ({ default: m.DocumentsView })));
const NewDocumentView = lazy(() => import('@/features/documents/document-list/document-creation/NewDocumentView').then(m => ({ default: m.NewDocumentView })));
const LegacyImportView = lazy(() => import('@/features/documents/document-list/document-creation/LegacyImportView').then(m => ({ default: m.LegacyImportView })));
const DetailRevisionView = lazy(() => import('@/features/documents/document-revisions/detail-revision/DetailRevisionView').then(m => ({ default: m.DetailRevisionView })));
const RevisionListView = lazy(() => import('@/features/documents/document-revisions/views/RevisionListView').then(m => ({ default: m.RevisionListView })));
const NewRevisionView = lazy(() => import('@/features/documents/document-revisions/views/NewRevisionView').then(m => ({ default: m.NewRevisionView })));
const RevisionsOwnedByMeView = lazy(() => import('@/features/documents/document-revisions/views/RevisionsOwnedByMeView').then(m => ({ default: m.RevisionsOwnedByMeView })));
const RevisionCreateView = lazy(() => import('@/features/documents/document-revisions/views/RevisionCreateView').then(m => ({ default: m.RevisionCreateView })));
const PendingDocumentsView = lazy(() => import('@/features/documents/document-revisions/views/PendingDocumentsView').then(m => ({ default: m.PendingDocumentsView })));
const RevisionReviewView = lazy(() => import('@/features/documents/document-revisions/review-revision/RevisionReviewView').then(m => ({ default: m.RevisionReviewView })));
const RevisionApprovalView = lazy(() => import('@/features/documents/document-revisions/approval-revision/RevisionApprovalView').then(m => ({ default: m.RevisionApprovalView })));
const RevisionTrainingView = lazy(() => import('@/features/documents/document-revisions/training-revision/RevisionTrainingView').then(m => ({ default: m.RevisionTrainingView })));
const PublishingWorkspaceView = lazy(() => import('@/features/documents/publishing/PublishingWorkspaceView').then(m => ({ default: m.PublishingWorkspaceView })));
const ControlledCopiesView = lazy(() => import('@/features/documents/controlled-copies/ControlledCopiesView').then(m => ({ default: m.ControlledCopiesView })));
const ControlledCopyBatchStatusDiscrepanciesView = lazy(() => import('@/features/documents/controlled-copies/ControlledCopyBatchStatusDiscrepanciesView').then(m => ({ default: m.ControlledCopyBatchStatusDiscrepanciesView })));
const ControlledCopyRecallScanView = lazy(() => import('@/features/documents/controlled-copies/recall-scan/ControlledCopyRecallScanView').then(m => ({ default: m.ControlledCopyRecallScanView })));
const ControlledCopyDetailView = lazy(() => import('@/features/documents/controlled-copies/detail/ControlledCopyDetailView').then(m => ({ default: m.ControlledCopyDetailView })));
const DestroyControlledCopyView = lazy(() => import('@/features/documents/controlled-copies/DestroyControlledCopyView').then(m => ({ default: m.DestroyControlledCopyView })));
const DcoBatchZipDownloadView = lazy(() => import('@/features/documents/controlled-copies/DcoBatchZipDownloadView').then(m => ({ default: m.DcoBatchZipDownloadView })));
const RequestControlledCopyView = lazy(() => import('@/features/documents/document-revisions/views/RequestControlledCopyView').then(m => ({ default: m.RequestControlledCopyView })));
const UncontrolledCopiesView = lazy(() => import('@/features/documents/uncontrolled-copies/UncontrolledCopiesView').then(m => ({ default: m.UncontrolledCopiesView })));
const UncontrolledCopyDetailView = lazy(() => import('@/features/documents/uncontrolled-copies/UncontrolledCopyDetailView').then(m => ({ default: m.UncontrolledCopyDetailView })));
const UncontrolledCopyDownloadView = lazy(() => import('@/features/documents/uncontrolled-copies/UncontrolledCopyDownloadView').then(m => ({ default: m.UncontrolledCopyDownloadView })));
const OnlineRecordsView = lazy(() => import('@/features/documents/online-records/OnlineRecordsView').then(m => ({ default: m.OnlineRecordsView })));
const OnlineRecordDetailView = lazy(() => import('@/features/documents/online-records/OnlineRecordDetailView').then(m => ({ default: m.OnlineRecordDetailView })));
const ExecutedRecordsView = lazy(() => import('@/features/documents/executed-records/ExecutedRecordsView').then(m => ({ default: m.ExecutedRecordsView })));

// ==================== ROUTE WRAPPER ====================
interface RouteWrapperProps {
  render: (id: string, navigate: NavigateFunction) => React.ReactElement;
}

const RouteWrapper: React.FC<RouteWrapperProps> = ({ render }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  if (!id) return <Navigate to={ROUTES.DASHBOARD} replace />;
  return render(id, navigate);
};

// ==================== DETAIL WRAPPERS ====================
const DetailDocumentViewWrapper = () => {
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <DetailDocumentView
            documentId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.ALL)}
          />
        </Suspense>
      )}
    />
  );
};

const DetailRevisionViewWrapper = () => {
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <DetailRevisionView
            revisionId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.REVISIONS.ALL)}
          />
        </Suspense>
      )}
    />
  );
};

const RevisionReviewViewWrapper = () => {
  const { user } = useAuth();
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <RevisionReviewView
            revisionId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.REVISIONS.PENDING_REVIEW)}
            currentUserId={user?.id || ''}
          />
        </Suspense>
      )}
    />
  );
};

const RevisionApprovalViewWrapper = () => {
  const { user } = useAuth();
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <RevisionApprovalView
            revisionId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.REVISIONS.PENDING_APPROVAL)}
            currentUserId={user?.id || ''}
          />
        </Suspense>
      )}
    />
  );
};

const RevisionTrainingViewWrapper = () => {
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <RevisionTrainingView
            revisionId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.REVISIONS.ALL)}
          />
        </Suspense>
      )}
    />
  );
};

const PublishingWorkspaceViewWrapper = () => {
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <PublishingWorkspaceView
            revisionId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.REVISIONS.DETAIL(id))}
          />
        </Suspense>
      )}
    />
  );
};

const ControlledCopyDetailViewWrapper = () => {
  const location = useLocation();
  return (
    <RouteWrapper
      render={(id, navigate) => (
        <Suspense fallback={<LoadingFallback />}>
          <ControlledCopyDetailView
            controlledCopyId={id}
            onBack={() => navigateBack(navigate, location.state as BackNavigationLocationState | null | undefined, ROUTES.DOCUMENTS.CONTROLLED_COPIES.ALL)}
          />
        </Suspense>
      )}
    />
  );
};

// ==================== DOCUMENT ROUTES ====================
export function documentRoutes(navigate: NavigateFunction) {
  return (
    <Route
      path="documents"
      element={
        <ProtectedRoute requiredPermissions={["documents.module.view"]}>
          <Outlet />
        </ProtectedRoute>
      }
    >
      {/* Document Lists */}
      <Route path="owned" element={<Suspense fallback={<LoadingFallback />}><DocumentsView viewType="owned-by-me" /></Suspense>} />
      <Route path="all" element={<Suspense fallback={<LoadingFallback />}><DocumentsView viewType="all" /></Suspense>} />
      <Route path="all/new" element={<Suspense fallback={<LoadingFallback />}><NewDocumentView /></Suspense>} />
      <Route path="all/legacy-import" element={<ProtectedRoute requiredPermissions={["documents.document.create"]}><Suspense fallback={<LoadingFallback />}><LegacyImportView /></Suspense></ProtectedRoute>} />
      <Route path="all/edit/:id" element={<Suspense fallback={<LoadingFallback />}><NewDocumentView /></Suspense>} />

      {/* Document Administration -- moved to System Administration, see SettingsRoutes.tsx
          (route registered at documents/administration/* -- URL unchanged since it is also the
          backend @RequestMapping base path on several controllers). */}

      {/* Workflow diagrams */}
      <Route path="workflow" element={<ProtectedRoute requiredPermissions={workflowPermissions("DOCUMENT_CONTROL")}><Suspense fallback={<LoadingFallback />}><WorkflowDiagramsView key="DOCUMENT_CONTROL" module="DOCUMENT_CONTROL" /></Suspense></ProtectedRoute>} />
      <Route path="workflow/:diagramId/edit" element={<ProtectedRoute requiredPermissions={["documents.workflow_diagram.manage"]}><Suspense fallback={<LoadingFallback />}><WorkflowDiagramEditView key="DOCUMENT_CONTROL" module="DOCUMENT_CONTROL" /></Suspense></ProtectedRoute>} />

      {/* Document Detail */}
      <Route path=":id" element={<DetailDocumentViewWrapper />} />

      {/* Document Revisions */}
      <Route path="revisions">
        <Route path="all" element={<Suspense fallback={<LoadingFallback />}><RevisionListView /></Suspense>} />
        <Route path="owned" element={<Suspense fallback={<LoadingFallback />}><RevisionsOwnedByMeView /></Suspense>} />
        <Route path=":id" element={<DetailRevisionViewWrapper />} />
        <Route path="pending-review" element={<Suspense fallback={<LoadingFallback />}><PendingDocumentsView viewType="review" /></Suspense>} />
        <Route path="pending-approval" element={<Suspense fallback={<LoadingFallback />}><PendingDocumentsView viewType="approval" /></Suspense>} />
        <Route path="new" element={<Suspense fallback={<LoadingFallback />}><NewRevisionView /></Suspense>} />
        <Route path="create" element={<Suspense fallback={<LoadingFallback />}><RevisionCreateView /></Suspense>} />
        <Route path="edit/:id" element={<Suspense fallback={<LoadingFallback />}><RevisionCreateView /></Suspense>} />
        <Route path=":id/publishing" element={<PublishingWorkspaceViewWrapper />} />
        <Route path="review/:id" element={<RevisionReviewViewWrapper />} />
        <Route path="approval/:id" element={<RevisionApprovalViewWrapper />} />
        <Route path="training/:id" element={<RevisionTrainingViewWrapper />} />
        <Route path="*" element={<Suspense fallback={<LoadingFallback />}><DocumentsView viewType="all" /></Suspense>} />
      </Route>

      {/* Controlled Copies */}
      <Route path="controlled-copies">
        <Route index element={<Navigate to={ROUTES.DOCUMENTS.CONTROLLED_COPIES.ALL} replace />} />
        <Route path="all" element={<Suspense fallback={<LoadingFallback />}><ControlledCopiesView viewType="all" /></Suspense>} />
        <Route path="ready" element={<Suspense fallback={<LoadingFallback />}><ControlledCopiesView viewType="ready" /></Suspense>} />
        <Route path="distributed" element={<Suspense fallback={<LoadingFallback />}><ControlledCopiesView viewType="distributed" /></Suspense>} />
        <Route path="discrepancies" element={<Suspense fallback={<LoadingFallback />}><ControlledCopyBatchStatusDiscrepanciesView /></Suspense>} />
        <Route path="recall-scan" element={<Suspense fallback={<LoadingFallback />}><ControlledCopyRecallScanView /></Suspense>} />
        {/* Must come before ":id" -- otherwise "batches" is captured there instead. */}
        <Route path="batches/:batchId/dco-zip" element={<Suspense fallback={<LoadingFallback />}><DcoBatchZipDownloadView /></Suspense>} />
        <Route path=":id" element={<ControlledCopyDetailViewWrapper />} />
        <Route path=":id/destroy" element={<Suspense fallback={<LoadingFallback />}><DestroyControlledCopyView /></Suspense>} />
        <Route path="*" element={<Suspense fallback={<LoadingFallback />}><DocumentsView viewType="all" /></Suspense>} />
      </Route>
      <Route path="controlled-copy/request" element={<Suspense fallback={<LoadingFallback />}><RequestControlledCopyView /></Suspense>} />

      {/* Uncontrolled Copies -- separate feature/API from Controlled Copies */}
      <Route path="uncontrolled-copies">
        <Route index element={<Navigate to={ROUTES.DOCUMENTS.UNCONTROLLED_COPIES.ALL} replace />} />
        <Route path="all" element={<Suspense fallback={<LoadingFallback />}><UncontrolledCopiesView viewType="all" /></Suspense>} />
        <Route path="ready" element={<Suspense fallback={<LoadingFallback />}><UncontrolledCopiesView viewType="ready" /></Suspense>} />
        <Route path="distributed" element={<Suspense fallback={<LoadingFallback />}><UncontrolledCopiesView viewType="distributed" /></Suspense>} />
        <Route path=":id/download" element={<Suspense fallback={<LoadingFallback />}><UncontrolledCopyDownloadView /></Suspense>} />
        <Route path=":id" element={<Suspense fallback={<LoadingFallback />}><UncontrolledCopyDetailView /></Suspense>} />
      </Route>

      {/* Records -- the scan of every returned paper copy (and older executed forms), each user seeing only the copies they may see */}
      {/* Online records: the people named for a record open it without the list permission; the server decides on every record */}
      <Route path="online-records" element={<Suspense fallback={<LoadingFallback />}><OnlineRecordsView /></Suspense>} />
      <Route path="online-records/:recordId" element={<Suspense fallback={<LoadingFallback />}><OnlineRecordDetailView mode="view" /></Suspense>} />
      <Route path="online-records/:recordId/work" element={<Suspense fallback={<LoadingFallback />}><OnlineRecordDetailView mode="work" /></Suspense>} />
      <Route path="records" element={<Suspense fallback={<LoadingFallback />}><ExecutedRecordsView /></Suspense>} />
    </Route>
  );
}
