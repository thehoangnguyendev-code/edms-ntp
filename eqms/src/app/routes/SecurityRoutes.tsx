import React, { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, useLocation } from 'react-router-dom';
import { LoadingFallback } from './LoadingFallback';
import { ProtectedRoute } from '@/app/routes/ProtectedRoute';

const PermissionSetsView = lazy(() => import('@/features/security-authorization/permission-sets/PermissionSetsView').then(m => ({ default: m.PermissionSetsView })));
const PermissionSetDetailView = lazy(() => import('@/features/security-authorization/permission-sets/PermissionSetDetailView').then(m => ({ default: m.PermissionSetDetailView })));
const PermissionSetFormView = lazy(() => import('@/features/security-authorization/permission-sets/PermissionSetFormView').then(m => ({ default: m.PermissionSetFormView })));
const AccessProfileListView = lazy(() => import('@/features/security-authorization/access-profiles/views/AccessProfileListView').then(m => ({ default: m.AccessProfileListView })));
const AccessProfileDetailView = lazy(() => import('@/features/security-authorization/access-profiles/views/AccessProfileDetailView').then(m => ({ default: m.AccessProfileDetailView })));
const RoleSetupWizardView = lazy(() => import('@/features/security-authorization/access-profiles/views/RoleSetupWizardView').then(m => ({ default: m.RoleSetupWizardView })));
const LifecyclePoliciesView = lazy(() => import('@/features/security-authorization/lifecycle-policies/views/LifecyclePoliciesView').then(m => ({ default: m.LifecyclePoliciesView })));
const AuthorizationDiagnosticsView = lazy(() => import('@/features/security-authorization/lifecycle-policies/views/AuthorizationDiagnosticsView').then(m => ({ default: m.AuthorizationDiagnosticsView })));
const LifecyclePolicyFormView = lazy(() => import('@/features/security-authorization/lifecycle-policies/views/LifecyclePolicyFormView').then(m => ({ default: m.LifecyclePolicyFormView })));
const TransitionPolicyDetailView = lazy(() => import('@/features/security-authorization/lifecycle-policies/views/TransitionPolicyDetailView').then(m => ({ default: m.TransitionPolicyDetailView })));
const WorkflowPolicyDuplicateView = lazy(() => import('@/features/security-authorization/lifecycle-policies/views/WorkflowPolicyDuplicateView').then(m => ({ default: m.WorkflowPolicyDuplicateView })));
const SegregationOfDutiesView = lazy(() => import('@/features/security-authorization/sod/SegregationOfDutiesView').then(m => ({ default: m.SegregationOfDutiesView })));
const SodViolationReviewView = lazy(() => import('@/features/security-authorization/sod/SodViolationReviewView').then(m => ({ default: m.SodViolationReviewView })));
const SodConstraintFormView = lazy(() => import('@/features/security-authorization/sod/SodConstraintFormView').then(m => ({ default: m.SodConstraintFormView })));
const AccessReviewView = lazy(() => import('@/features/security-authorization/access-review/AccessReviewView').then(m => ({ default: m.AccessReviewView })));
const AccessReviewCampaignDetailView = lazy(() => import('@/features/security-authorization/access-review/AccessReviewCampaignDetailView').then(m => ({ default: m.AccessReviewCampaignDetailView })));

/** Old Policy Resolver address -> its tab in Engine Diagnostics, keeping any resolver query parameters. */
const PolicyResolverRedirect: React.FC = () => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('tab', 'resolver');
  return <Navigate to={`/security/authorization-diagnostics?${params.toString()}`} replace />;
};

const SecurityGuard: React.FC<React.PropsWithChildren<{ permission: string }>> = ({ permission, children }) => (
  <ProtectedRoute requiredPermissions={[permission]}>{children}</ProtectedRoute>
);

export function securityRoutes() {
  return (
    <Route
      path="security"
      element={
        <ProtectedRoute
          requiredPermissions={[
            "settings.user.view",
            "security.access_profiles.view",
            "security.permission_sets.view",
            "security.workflow_authorization.view",
            "security.sod.view",
            "security.access_review.view",
          ]}
        >
          <Outlet />
        </ProtectedRoute>
      }
    >
      <Route path="permission-sets">
        <Route index element={<SecurityGuard permission="security.permission_sets.view"><Suspense fallback={<LoadingFallback />}><PermissionSetsView /></Suspense></SecurityGuard>} />
        <Route path="new" element={<SecurityGuard permission="security.permission_sets.update"><Suspense fallback={<LoadingFallback />}><PermissionSetFormView /></Suspense></SecurityGuard>} />
        <Route path=":id/edit" element={<SecurityGuard permission="security.permission_sets.update"><Suspense fallback={<LoadingFallback />}><PermissionSetFormView /></Suspense></SecurityGuard>} />
        <Route path=":id" element={<SecurityGuard permission="security.permission_sets.view"><Suspense fallback={<LoadingFallback />}><PermissionSetDetailView /></Suspense></SecurityGuard>} />
      </Route>
      <Route path="access-profiles">
        <Route index element={<SecurityGuard permission="security.access_profiles.view"><Suspense fallback={<LoadingFallback />}><AccessProfileListView /></Suspense></SecurityGuard>} />
        {/* Old "advanced" create form was removed; keep old links working */}
        <Route path="new" element={<Navigate to="/security/access-profiles/wizard" replace />} />
        <Route path="wizard" element={<SecurityGuard permission="security.access_profiles.update"><SecurityGuard permission="security.access_profiles.assign"><Suspense fallback={<LoadingFallback />}><RoleSetupWizardView /></Suspense></SecurityGuard></SecurityGuard>} />
        <Route path=":id/edit" element={<SecurityGuard permission="security.access_profiles.update"><Suspense fallback={<LoadingFallback />}><AccessProfileDetailView /></Suspense></SecurityGuard>} />
        <Route path=":id" element={<SecurityGuard permission="security.access_profiles.view"><Suspense fallback={<LoadingFallback />}><AccessProfileDetailView /></Suspense></SecurityGuard>} />
      </Route>
      <Route path="lifecycle-policies">
        <Route index element={<SecurityGuard permission="security.workflow_authorization.view"><Suspense fallback={<LoadingFallback />}><LifecyclePoliciesView /></Suspense></SecurityGuard>} />
        {/* Policy Resolver now lives in Engine Diagnostics; keep old links working (query string kept) */}
        <Route path="policy-resolver" element={<PolicyResolverRedirect />} />
        <Route path="transitions" element={<Navigate to="/security/lifecycle-policies?tab=transitions" replace />} />
        <Route path="capabilities" element={<Navigate to="/security/lifecycle-policies?tab=capabilities" replace />} />
        <Route path="roles" element={<Navigate to="/security/lifecycle-policies?tab=roles" replace />} />
        <Route path="state-policies">
          <Route index element={<Navigate to="/security/lifecycle-policies?tab=capabilities" replace />} />
          <Route path="new" element={<SecurityGuard permission="security.workflow_authorization.manage"><Suspense fallback={<LoadingFallback />}><LifecyclePolicyFormView /></Suspense></SecurityGuard>} />
          <Route path=":id/edit" element={<SecurityGuard permission="security.workflow_authorization.manage"><Suspense fallback={<LoadingFallback />}><LifecyclePolicyFormView /></Suspense></SecurityGuard>} />
        </Route>
        <Route path="new" element={<SecurityGuard permission="security.workflow_authorization.manage"><Suspense fallback={<LoadingFallback />}><LifecyclePolicyFormView /></Suspense></SecurityGuard>} />
        <Route path=":id/edit" element={<SecurityGuard permission="security.workflow_authorization.manage"><Suspense fallback={<LoadingFallback />}><LifecyclePolicyFormView /></Suspense></SecurityGuard>} />
        <Route path=":id/duplicate" element={<SecurityGuard permission="security.workflow_authorization.manage"><Suspense fallback={<LoadingFallback />}><WorkflowPolicyDuplicateView /></Suspense></SecurityGuard>} />
        {/* Transition Policy Details: read-only, its own page (Edit is ":id/edit") */}
        <Route path=":id" element={<SecurityGuard permission="security.workflow_authorization.view"><Suspense fallback={<LoadingFallback />}><TransitionPolicyDetailView /></Suspense></SecurityGuard>} />
      </Route>
      {/* Backward-compat redirect: old bookmarks/shared links to the pre-merge path */}
      <Route path="workflow-authorization/*" element={<Navigate to="/security/lifecycle-policies?tab=transitions" replace />} />
      <Route path="authorization-diagnostics" element={<SecurityGuard permission="security.workflow_authorization.view"><Suspense fallback={<LoadingFallback />}><AuthorizationDiagnosticsView /></Suspense></SecurityGuard>} />
      {/* the Workflow Role Catalog is a tab of Workflow Authorization now; old bookmarks keep working */}
      <Route path="advanced/workflow-roles" element={<Navigate to="/security/lifecycle-policies?tab=roles" replace />} />
      {/* the Object Access Rules were removed (VISIBILITY-TIERS-2026-11-20): who sees what is chosen on the Access Profile; an old bookmark goes to the profiles */}
      <Route path="object-rules/*" element={<Navigate to="/security/access-profiles" replace />} />
      <Route path="sod">
        <Route index element={<SecurityGuard permission="security.sod.view"><Suspense fallback={<LoadingFallback />}><SegregationOfDutiesView /></Suspense></SecurityGuard>} />
        <Route path="new" element={<SecurityGuard permission="security.sod.manage"><Suspense fallback={<LoadingFallback />}><SodConstraintFormView /></Suspense></SecurityGuard>} />
        <Route path=":id/edit" element={<SecurityGuard permission="security.sod.manage"><Suspense fallback={<LoadingFallback />}><SodConstraintFormView /></Suspense></SecurityGuard>} />
      </Route>
      <Route path="sod-violation-review" element={<SecurityGuard permission="security.sod.view"><Suspense fallback={<LoadingFallback />}><SodViolationReviewView /></Suspense></SecurityGuard>} />
      <Route path="access-review">
        <Route index element={<SecurityGuard permission="security.access_review.view"><Suspense fallback={<LoadingFallback />}><AccessReviewView /></Suspense></SecurityGuard>} />
        <Route path="new" element={<Navigate to="/security/access-review" replace />} />
        <Route path=":id" element={<SecurityGuard permission="security.access_review.view"><Suspense fallback={<LoadingFallback />}><AccessReviewCampaignDetailView /></Suspense></SecurityGuard>} />
      </Route>
    </Route>
  );
}
