import React, { Suspense } from 'react';
import { routeLazy as lazy } from './navigationProgress';
import { Route, Navigate } from 'react-router-dom';
import { LoadingFallback } from './LoadingFallback';
import { ProtectedRoute } from '@/app/routes/ProtectedRoute';
import { ReportRevisionToLibraryRedirect } from './ReportTemplateRedirects';

// ==================== LAZY LOADED ====================
const ReportTemplatesView = lazy(() => import('@/features/report/templates/ReportTemplatesView').then(m => ({ default: m.ReportTemplatesView })));
const ReportHistoryView = lazy(() => import('@/features/report/history/ReportHistoryView').then(m => ({ default: m.ReportHistoryView })));
const ReportConfigurationView = lazy(() => import('@/features/report/templates/ReportTemplateCatalog').then(m => ({ default: () => <m.ReportTemplateCatalog inAdministration /> })));
const ReportDefinitionEditView = lazy(() => import('@/features/report/templates/ReportTemplateEditor').then(m => ({ default: m.ReportTemplateEditor })));
const ReportDefinitionApproveView = lazy(() => import('@/features/report/templates/ReportTemplateEditor').then(m => ({ default: () => <m.ReportTemplateEditor approve /> })));
const ReportRetentionView = lazy(() => import('@/features/report/analytics/admin/reportAdminScreens').then(m => ({ default: m.ReportRetentionView })));
const ReportDeliveryView = lazy(() => import('@/features/report/analytics/admin/reportAdminScreens').then(m => ({ default: m.ReportDeliveryView })));
const ReportTemplateRevisionsView = lazy(() => import('@/features/report/templates/ReportTemplateRevisionsView').then(m => ({ default: () => <m.ReportTemplateRevisionsView /> })));
const ReportTemplateRevisionsPendingView = lazy(() => import('@/features/report/templates/ReportTemplateRevisionsView').then(m => ({ default: () => <m.ReportTemplateRevisionsView pendingApproval /> })));
const ReportTemplateRevisionManagementPage = lazy(() => import('@/features/report/templates/ReportTemplateRevisionView').then(m => ({ default: () => <m.ReportTemplateRevisionView inAdministration /> })));
const ReportTemplateDetailManagementPage = lazy(() => import('@/features/report/templates/ReportTemplateDetailView').then(m => ({ default: () => <m.ReportTemplateDetailView inAdministration /> })));
const ReportTemplateDetailView = lazy(() => import('@/features/report/templates/ReportTemplateDetailView').then(m => ({ default: m.ReportTemplateDetailView })));
const ReportTemplateRunView = lazy(() => import('@/features/report/templates/ReportTemplateRunView').then(m => ({ default: m.ReportTemplateRunView })));
const ScheduleEditorView = lazy(() => import('@/features/report/scheduled/ScheduleEditorView').then(m => ({ default: m.ScheduleEditorView })));
const ReportRunDetailView = lazy(() => import('@/features/report/history/ReportRunDetailView').then(m => ({ default: m.ReportRunDetailView })));
const ScheduledReportsView = lazy(() => import('@/features/report/scheduled/ScheduledReportsView').then(m => ({ default: m.ScheduledReportsView })));
const BackupOverviewView = lazy(() => import('@/features/backup-monitoring/views/BackupOverviewView').then(m => ({ default: m.BackupOverviewView })));
const BackupHistoryView = lazy(() => import('@/features/backup-monitoring/views/BackupHistoryView').then(m => ({ default: m.BackupHistoryView })));
const BackupReportDetailView = lazy(() => import('@/features/backup-monitoring/views/BackupReportDetailView').then(m => ({ default: m.BackupReportDetailView })));
const RestoreRecordsView = lazy(() => import('@/features/backup-monitoring/views/RestoreRecordsView').then(m => ({ default: m.RestoreRecordsView })));
const RestoreRecordDetailView = lazy(() => import('@/features/backup-monitoring/views/RestoreRecordDetailView').then(m => ({ default: m.RestoreRecordDetailView })));
const AuditTrailView = lazy(() => import('@/features/audit-trail/AuditTrailView').then(m => ({ default: m.AuditTrailView })));
const AuditTrailDetailView = lazy(() => import('@/features/audit-trail/AuditTrailDetailView').then(m => ({ default: m.AuditTrailDetailView })));
const AuditTrailIntegrityView = lazy(() => import('@/features/audit-trail/integrity/AuditTrailIntegrityView').then(m => ({ default: m.AuditTrailIntegrityView })));
const AuditTrailReviewView = lazy(() => import('@/features/audit-trail/review/AuditTrailReviewView').then(m => ({ default: m.AuditTrailReviewView })));
const AuditTrailReviewCampaignDetailView = lazy(() => import('@/features/audit-trail/review/AuditTrailReviewCampaignDetailView').then(m => ({ default: m.AuditTrailReviewCampaignDetailView })));

const protectedElement = (permission: string, element: React.ReactNode) => (
  <ProtectedRoute requiredPermissions={[permission]}>
    <Suspense fallback={<LoadingFallback />}>{element}</Suspense>
  </ProtectedRoute>
);

/** Making a report template is for the people who may see or manage definitions; running one needs only the module. */
const TEMPLATE_MANAGEMENT_PERMISSIONS = ['reports.definition.view'];
const managementElement = (element: React.ReactNode) => (
  <ProtectedRoute requiredPermissions={TEMPLATE_MANAGEMENT_PERMISSIONS}>
    <Suspense fallback={<LoadingFallback />}>{element}</Suspense>
  </ProtectedRoute>
);

// ==================== REPORTING & AUDIT ROUTES ====================
export function qualityRoutes() {
  return (
    <>
      <Route path="report" element={<Navigate to="/report/templates" replace />} />
      <Route path="report/templates" element={protectedElement("report.module.view", <ReportTemplatesView />)} />
      {/* A person who runs reports has no page of revisions; the revisions are with the template, under Report Templates. */}
      <Route path="report/templates/:code/revisions/:revision" element={<ReportRevisionToLibraryRedirect />} />
      <Route path="report/templates/:code" element={protectedElement("report.module.view", <ReportTemplateDetailView />)} />
      <Route path="report/templates/:code/run" element={protectedElement("report.module.view", <ReportTemplateRunView />)} />
      <Route path="report/template-management" element={managementElement(<ReportConfigurationView />)} />
      <Route path="report/template-management/:code/revisions/:revision" element={managementElement(<ReportTemplateRevisionManagementPage />)} />
      <Route path="report/template-management/:code/details" element={managementElement(<ReportTemplateDetailManagementPage />)} />
      <Route path="report/template-management/:code/approve" element={managementElement(<ReportDefinitionApproveView />)} />
      <Route path="report/template-management/:code" element={managementElement(<ReportDefinitionEditView />)} />
      <Route path="report/template-revisions" element={managementElement(<ReportTemplateRevisionsView />)} />
      <Route path="report/template-revisions/pending-approval" element={managementElement(<ReportTemplateRevisionsPendingView />)} />
      {/* REPORT-MENU-2026-11-15: the two registers are tabs of Report Run History and Scheduled Reports, below the address of their menu entry. The old addresses lead to them. */}
      <Route path="report/history/legal-holds" element={managementElement(<ReportRetentionView />)} />
      <Route path="report/scheduled/delivery-log" element={managementElement(<ReportDeliveryView />)} />
      <Route path="report/legal-holds" element={<Navigate to="/report/history/legal-holds" replace />} />
      <Route path="report/delivery-log" element={<Navigate to="/report/scheduled/delivery-log" replace />} />
      <Route path="report/history" element={protectedElement("report.module.view", <ReportHistoryView />)} />
      <Route path="report/runs/:runId" element={protectedElement("report.module.view", <ReportRunDetailView />)} />
      <Route path="report/scheduled" element={protectedElement("report.module.view", <ScheduledReportsView />)} />
      <Route path="report/scheduled/new" element={protectedElement("report.module.view", <ScheduleEditorView />)} />
      <Route path="report/scheduled/:id" element={protectedElement("report.module.view", <ScheduleEditorView />)} />
      <Route path="report/*" element={<Navigate to="/report/templates" replace />} />
      {/* DEC-BACKUP-2026-12-04-01: the server backs up and restores; these screens show its reports and keep the restore records. */}
      <Route path="backup-restore" element={<Navigate to="/backup-restore/overview" replace />} />
      <Route path="backup-restore/overview" element={protectedElement("backup.module.view", <BackupOverviewView />)} />
      <Route path="backup-restore/history" element={protectedElement("backup.module.view", <BackupHistoryView />)} />
      <Route path="backup-restore/history/:reportNumber" element={protectedElement("backup.module.view", <BackupReportDetailView />)} />
      <Route path="backup-restore/restore-records" element={protectedElement("backup.module.view", <RestoreRecordsView />)} />
      <Route path="backup-restore/restore-records/:recordNumber" element={protectedElement("backup.module.view", <RestoreRecordDetailView />)} />
      <Route path="backup-restore/*" element={<Navigate to="/backup-restore/overview" replace />} />
      <Route path="audit-trail" element={protectedElement("audittrail.module.view", <AuditTrailView />)} />
      <Route path="audit-trail/integrity" element={protectedElement("audittrail.module.view", <AuditTrailIntegrityView />)} />
      <Route path="audit-trail/:recordId" element={protectedElement("audittrail.module.view", <AuditTrailDetailView />)} />
      <Route path="audit-trail/reviews" element={protectedElement("audit.review.view", <AuditTrailReviewView />)} />
      <Route path="audit-trail/reviews/:id" element={protectedElement("audit.review.view", <AuditTrailReviewCampaignDetailView />)} />
    </>
  );
}
