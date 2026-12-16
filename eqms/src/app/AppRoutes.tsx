import React, { Suspense, useEffect, useState } from 'react';
import { routeLazy as lazy, useProgressRoutes } from './routes/navigationProgress';
import { Routes, Route, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';

// Layout
import { MainLayout } from "@/app/layout/main-layout/MainLayout";

// Auth Guard
import { ProtectedRoute } from '@/app/routes/ProtectedRoute';

// Auth Context
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from "@/api/auth";
import type { AuthUser, LoginChallengeResponse } from '@/api/auth';
import { canBypassMaintenance } from '@/utils/maintenance';

// Route Constants
import { ROUTES } from '@/config/routes';

// Features - Auth (eager load for login page)
import { LoginView } from "@/features/auth/LoginView";
import { ForgotPasswordView } from "@/features/auth/ForgotPasswordView";
import { TwoFactorView } from "@/features/auth/TwoFactorView";
import { ForcePasswordChangeView } from "@/features/auth/ForcePasswordChangeView";
import { MfaSetupView } from "@/features/auth/MfaSetupView";
import { MaintenanceModeView } from "@/features/auth/MaintenanceModeView";
import { UnderConstruction } from './UnderConstruction';

// Loading & Domain Routes
import { LoadingFallback } from './routes/LoadingFallback';
import { documentRoutes } from './routes/DocumentRoutes';
import { trainingRoutes } from './routes/TrainingRoutes';
import { settingsRoutes } from './routes/SettingsRoutes';
import { qualityRoutes } from './routes/QualityRoutes';
import { securityRoutes } from './routes/SecurityRoutes';
import { navigateBack } from '@/lib/navigation/backNavigation';
import { ROUTE_REDIRECT_EVENT, type RouteRedirectDetail } from '@/lib/navigation/routeRedirect';
import { SessionTimeoutGuard } from "@/features/auth/components/SessionTimeoutGuard";
import { AuthRoutesFrame } from "@/features/auth/components/AuthRoutesFrame";
import { authErrorEnglish } from '@/lib/auth/authErrors';

// ==================== CORE VIEWS ====================
const DashboardView = lazy(() => import('@/features/dashboard/DashboardView').then(m => ({ default: m.DashboardView })));
const DataPrivacyNoticeView = lazy(() => import('@/features/legal/privacy/DataPrivacyNoticeView').then(m => ({ default: m.DataPrivacyNoticeView })));
const VerifyEmailView = lazy(() => import('@/features/auth/verify-email/VerifyEmailView').then(m => ({ default: m.VerifyEmailView })));
const ControlledCopyPreviewView = lazy(() => import('@/features/documents/controlled-copies/ControlledCopyPreviewView').then(m => ({ default: m.ControlledCopyPreviewView })));
const KnowledgeExplorerView = lazy(() => import('@/features/knowledge/explorer/KnowledgeExplorerView').then(m => ({ default: m.KnowledgeExplorerView })));
const KnowledgeLinkView = lazy(() => import('@/features/knowledge/KnowledgeLinkView').then(m => ({ default: m.KnowledgeLinkView })));
const KnowledgeDocumentPreviewView = lazy(() => import('@/features/knowledge/KnowledgeDocumentPreviewView').then(m => ({ default: m.KnowledgeDocumentPreviewView })));
const OnlineRecordEditorPage = lazy(() => import('@/features/documents/online-records/OnlineRecordEditorPage').then(m => ({ default: m.OnlineRecordEditorPage })));
const OnlyOfficeEditorView = lazy(() => import('@/features/documents/shared/pages/OnlyOfficeEditorView').then(m => ({ default: m.OnlyOfficeEditorView })));
const NotificationsView = lazy(() => import('@/features/notifications/NotificationsView').then(m => ({ default: m.NotificationsView })));

// ==================== MAIN ROUTES ====================

export const AppRoutes: React.FC = () => {
  const MFA_CHALLENGE_STORAGE_KEY = 'pending_mfa_challenge';

  const resolvePostAuthRoute = (permissions?: string[], maintenanceMode?: boolean) => {
    if (maintenanceMode && !canBypassMaintenance(permissions)) {
      return ROUTES.MAINTENANCE;
    }
    return ROUTES.DASHBOARD;
  };

  const resolveAuthenticatedLandingRouteForUser = (
    candidateUser?: {
      requirePasswordChange?: boolean;
      mfaSetupRequired?: boolean;
      permissions?: string[];
      maintenanceMode?: boolean;
    } | null,
  ) => {
    if (candidateUser?.requirePasswordChange) {
      return ROUTES.FORCE_PASSWORD_CHANGE;
    }
    if (candidateUser?.mfaSetupRequired) {
      return ROUTES.MFA_SETUP;
    }
    return resolvePostAuthRoute(candidateUser?.permissions, candidateUser?.maintenanceMode);
  };

  const resolveAuthenticatedLandingRoute = () => resolveAuthenticatedLandingRouteForUser(user);

  const persistChallenge = (challenge: LoginChallengeResponse) => {
    sessionStorage.setItem(
      MFA_CHALLENGE_STORAGE_KEY,
      JSON.stringify({
        challenge,
        persistedAt: Date.now(),
      })
    );
  };

  const clearPersistedChallenge = () => {
    sessionStorage.removeItem(MFA_CHALLENGE_STORAGE_KEY);
  };

  const navigate = useNavigate();
  const { initiateLogin, verifyMFA, updateUser, logout, user, isAuthenticated } = useAuth();
  const [pendingChallenge, setPendingChallenge] = useState<LoginChallengeResponse | null>(null);
  const [isChallengeHydrated, setIsChallengeHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(MFA_CHALLENGE_STORAGE_KEY);
      if (!raw) {
        setIsChallengeHydrated(true);
        return;
      }
      clearPersistedChallenge();
    } catch {
      clearPersistedChallenge();
    } finally {
      setIsChallengeHydrated(true);
    }
  }, []);

  const handleLogin = async (
    username: string,
    password: string
  ): Promise<{ success: boolean; error?: string; passwordManagerEligible?: boolean }> => {
    const result = await initiateLogin({ username, password });

    if (!result.success) {
      return {
        success: false,
        error: result.error?.message || 'Unable to sign in. Please try again.',
      };
    }

    if (result.mfaRequired && result.challenge) {
      setPendingChallenge(result.challenge);
      persistChallenge(result.challenge);
      window.setTimeout(() => navigate(ROUTES.TWO_FACTOR), 0);
      return { success: true };
    }

    setPendingChallenge(null);
    clearPersistedChallenge();

    // Let LoginView remove the credential form before this SPA route change. This gives
    // browser password managers the equivalent success signal of a normal form navigation.
    window.setTimeout(() => {
      void navigateAfterLogin(resolveAuthenticatedLandingRouteForUser(result.user));
    }, 0);
    return { success: true, passwordManagerEligible: true };
  };

  const handleVerify2FA = async ({
    code,
    method,
    rememberDevice,
  }: {
    code: string;
    method: 'email' | 'app';
    rememberDevice: boolean;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!pendingChallenge?.mfaToken) {
      return {
        success: false,
        error: 'Login session has expired. Please sign in again.',
      };
    }

    const result = await verifyMFA({
      mfaToken: pendingChallenge.mfaToken,
      otp: code,
      method,
      rememberDevice,
    });

    if (result.success) {
      setPendingChallenge(null);
      clearPersistedChallenge();
      await navigateAfterLogin(resolveAuthenticatedLandingRouteForUser(result.user));
      return { success: true };
    }

    return {
      success: false,
      error: result.error?.message || 'Verification failed. Please try again.',
    };
  };

  const handleResend2FA = async (): Promise<{ success: boolean; error?: string; cooldownSeconds?: number }> => {
    if (!pendingChallenge?.mfaToken) {
      return {
        success: false,
        error: 'Login session has expired. Please sign in again.',
      };
    }

    try {
      const response = await authApi.sendEmailOtp({ mfaToken: pendingChallenge.mfaToken });
      return { success: true, cooldownSeconds: response.cooldownSeconds };
    } catch (error) {
      return {
        success: false,
        error: authErrorEnglish(error, 'Unable to resend code right now.'),
      };
    }
  };

  const handleForgotPassword = () => {
    navigate(ROUTES.FORGOT_PASSWORD);
  };

  const handleBackToLogin = () => {
    setPendingChallenge(null);
    clearPersistedChallenge();
    navigateBack(navigate, null, ROUTES.LOGIN);
  };

  const handleMfaSetupBackToLogin = async () => {
    // MFA enrollment is performed with an authenticated, restricted session.
    // Logging out first prevents the login route from immediately redirecting the
    // person back to setup and allows them to choose a different account.
    setPendingChallenge(null);
    clearPersistedChallenge();
    await logout();
    navigate(ROUTES.LOGIN, { replace: true });
  };

  const navigateAfterStateFlush = async (path: string) => {
    navigate(path);
  };

  const navigateAfterLogin = async (path: string) => {
    await navigateAfterStateFlush(path);
  };

  useEffect(() => {
    const handleRedirect = (event: Event) => {
      const detail = (event as CustomEvent<RouteRedirectDetail>).detail;
      if (!detail?.path) return;
      navigate(detail.path, { replace: detail.replace ?? true });
    };

    window.addEventListener(ROUTE_REDIRECT_EVENT, handleRedirect as EventListener);
    return () => {
      window.removeEventListener(ROUTE_REDIRECT_EVENT, handleRedirect as EventListener);
    };
  }, [navigate]);

  const handlePasswordResetRequest = async (identifier: string, reason: string) => {
    await authApi.forgotPassword({ identifier, reason });
  };

  // The sign-in screens share one key, so their frame stays (AuthRoutesFrame animates the screens inside it); every other page shares another,
  // so pages inside the app never remount. `custom` tells the leaving screen where it goes (back or forward, another sign-in screen or the app).
  const location = useLocation();
  const navigationType = useNavigationType();
  const isAuthPath = AUTH_PATHS.has(location.pathname);
  const pages = (
    <Routes location={location} key={isAuthPath ? 'auth' : 'app'}>
      {/* ==================== PUBLIC ROUTES ==================== */}
      <Route path="/" element={<Navigate to={ROUTES.LOGIN} replace />} />
      <Route path={ROUTES.MAINTENANCE} element={<MaintenanceModeView />} />
      {/* Public: the Data Privacy Notice can be read before signing in (link on the sign-in screen); its own page, outside MainLayout. */}
      <Route path={ROUTES.PRIVACY_NOTICE} element={<Suspense fallback={<LoadingFallback />}><DataPrivacyNoticeView /></Suspense>} />
      {/* the button of the verification e-mail: signed in or not, the secret of the link is the proof */}
      <Route path={ROUTES.VERIFY_EMAIL} element={<Suspense fallback={<LoadingFallback />}><VerifyEmailView /></Suspense>} />
      {/* Public, token-secured controlled-copy preview link (distribution emails) — intentionally
          outside ProtectedRoute/MainLayout: recipients open a PDF preview only, no system login. */}
      <Route
        path="/controlled-copy-preview/:id"
        element={
          <Suspense fallback={<LoadingFallback />}>
            <ControlledCopyPreviewView />
          </Suspense>
        }
      />
      {/* Authenticated but layout-less standalone preview page, opened in a new browser tab from
          the Knowledge Base — intentionally outside MainLayout: no sidebar/header/footer. Since
          MainLayout is what normally sends the real-interaction heartbeat and shows the idle-lock
          modal (see SessionTimeoutGuard), these routes mount that guard themselves so Session
          Timeout still applies exactly like everywhere else in the app. */}
      <Route
        path={ROUTES.DOCUMENTS.KNOWLEDGE_EXPLORER}
        element={
          /* The Knowledge Base is its own permission (DC-VISIBILITY-TIERS-2026-11-07): it must not depend on, nor be opened by, the Document Control module permission. */
          <ProtectedRoute requiredPermissions={["self_service.knowledge.view"]}>
            <SessionTimeoutGuard />
            <Suspense fallback={<LoadingFallback />}>
              <KnowledgeExplorerView />
            </Suspense>
          </ProtectedRoute>
        }
      />
      {/* A link made by a Head: any signed-in user may open it; the server decides (token, expiry, revoked, Knowledge permission). */}
      <Route
        path="/documents/knowledge/link/:token"
        element={
          <ProtectedRoute>
            <SessionTimeoutGuard />
            <Suspense fallback={<LoadingFallback />}>
              <KnowledgeLinkView />
            </Suspense>
          </ProtectedRoute>
        }
      />
      <Route
        path="/documents/knowledge/preview/:documentId"
        element={
          <ProtectedRoute>
            <SessionTimeoutGuard />
            <Suspense fallback={<LoadingFallback />}>
              <KnowledgeDocumentPreviewView />
            </Suspense>
          </ProtectedRoute>
        }
      />
      {/* The editor of an online record, full page in a tab of its own; the server decides who may open it. */}
      <Route
        path="/documents/online-records/:recordId/work/file"
        element={
          <ProtectedRoute>
            <SessionTimeoutGuard />
            <Suspense fallback={<LoadingFallback />}>
              <OnlineRecordEditorPage />
            </Suspense>
          </ProtectedRoute>
        }
      />
      {/* Authenticated but layout-less standalone page hosting the OnlyOffice editor, opened in a
          new browser tab by "Edit File Online"/"Open File to Comment" when OnlyOffice is the
          active provider — mirrors how Microsoft Graph's own Word Online flow opens a new tab. */}
      <Route
        path="/documents/revisions/:revisionId/onlyoffice-editor"
        element={
          <ProtectedRoute>
            <SessionTimeoutGuard />
            <Suspense fallback={<LoadingFallback />}>
              <OnlyOfficeEditorView />
            </Suspense>
          </ProtectedRoute>
        }
      />
      {/* Authenticated but layout-less standalone preview page, opened in a new browser tab from
          the Edit History panel — intentionally outside MainLayout: no sidebar/header/footer. */}
      {/* the reset link of e-mails sent before DEC-SEC-2026-12-03-06 leads to the request page: nobody resets their own password */}
      <Route path={ROUTES.RESET_PASSWORD} element={<Navigate to={ROUTES.FORGOT_PASSWORD} replace />} />

      {/* ==================== SIGN-IN SCREENS (one frame, kept while they change) ==================== */}
      <Route element={<AuthRoutesFrame navigationType={navigationType} />}>
        <Route
          path={ROUTES.LOGIN}
          element={
            isAuthenticated ? (
              <Navigate to={resolveAuthenticatedLandingRoute()} replace />
            ) : (
              <LoginView onLogin={handleLogin} onForgotPassword={handleForgotPassword} />
            )
          }
        />
        <Route
          path={ROUTES.TWO_FACTOR}
          element={
            !isChallengeHydrated ? (
              <LoadingFallback />
            ) : isAuthenticated ? (
              <Navigate to={resolvePostAuthRoute(user?.permissions, user?.maintenanceMode)} replace />
            ) : pendingChallenge ? (
              <TwoFactorView
                onVerify={handleVerify2FA}
                onResend={handleResend2FA}
                onBackToLogin={handleBackToLogin}
                username={pendingChallenge.username}
                email={pendingChallenge.maskedEmail}
                availableMethods={pendingChallenge.availableMethods}
                rememberDeviceAllowed={pendingChallenge.rememberDeviceAllowed !== false}
              />
            ) : (
              <Navigate to={ROUTES.LOGIN} replace />
            )
          }
        />
        <Route
          path={ROUTES.FORGOT_PASSWORD}
          element={
            isAuthenticated ? (
              <Navigate to={resolveAuthenticatedLandingRoute()} replace />
            ) : (
              <ForgotPasswordView onBackToLogin={handleBackToLogin} onRequestSubmit={handlePasswordResetRequest} />
            )
          }
        />
        <Route
          path={ROUTES.FORCE_PASSWORD_CHANGE}
          element={
            <ForcePasswordChangeView
              username={user?.fullName || user?.username || "User"}
              loginIdentifier={user?.username || user?.email || ""}
              passwordChangeReason={user?.passwordChangeReason}
              onBackToLogin={handleBackToLogin}
              onSubmit={async (data) => {
                try {
                  await authApi.changePassword({
                    currentPassword: data.currentPassword,
                    newPassword: data.newPassword,
                    confirmPassword: data.confirmPassword,
                  });
                  const refreshedUser = await authApi.getCurrentUser();
                  updateUser(refreshedUser);
                  // ForcePasswordChangeView removes its password form on this successful result;
                  // defer the SPA transition by one task so the browser can record the update.
                  window.setTimeout(() => {
                    void navigateAfterStateFlush(resolveAuthenticatedLandingRouteForUser(refreshedUser));
                  }, 0);
                  return { success: true };
                } catch (error) {
                  const message = authErrorEnglish(error, 'Unable to update password.');
                  return {
                    success: false,
                    error: message,
                  };
                }
              }}
            />
          }
        />
        <Route
          path={ROUTES.MFA_SETUP}
          element={
            isAuthenticated ? (
            <MfaSetupView
                email={user?.email}
                onBackToLogin={handleMfaSetupBackToLogin}
                onComplete={() => navigateAfterStateFlush(resolvePostAuthRoute(user?.permissions, user?.maintenanceMode))}
              />
            ) : (
              <Navigate to={ROUTES.LOGIN} replace />
            )
          }
        />
      </Route>

      {/* ==================== PROTECTED ROUTES (WITH LAYOUT) ==================== */}
      <Route path="/" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>

        {/* ===== CORE ===== */}
        {/* Dashboard & Notifications are baseline surfaces for every authenticated user — auth-only guard, no permission gate (same policy as Work Management) */}
        <Route path="dashboard" element={<ProtectedRoute requiredPermissions={["dashboard.module.view"]}><Suspense fallback={<LoadingFallback />}><DashboardView /></Suspense></ProtectedRoute>} />
        <Route path="notifications" element={<ProtectedRoute requiredPermissions={["notifications.module.view"]}><Suspense fallback={<LoadingFallback />}><NotificationsView /></Suspense></ProtectedRoute>} />
        {/* Self-Service > Knowledge -- moved out of the Documents module; Dashboard above is also
            a Self-Service child but keeps its long-standing top-level /dashboard path. */}
        {/* the address of the old Knowledge Base page (bookmarks, e-mails already sent) leads to the Explorer */}
        <Route path="self-service/knowledge" element={<Navigate to={ROUTES.DOCUMENTS.KNOWLEDGE_EXPLORER} replace />} />

        {/* ===== DOMAIN MODULES ===== */}
        {documentRoutes(navigate)}
        {trainingRoutes()}
        {settingsRoutes(navigate)}
        {qualityRoutes()}
        {securityRoutes()}

        {/* ===== FALLBACK ===== */}
        <Route path="*" element={<UnderConstruction />} />
      </Route>
    </Routes>
  );
  useProgressRoutes(pages.props.children);
  return (
    <Suspense fallback={<LoadingFallback />}>
    <AnimatePresence mode="wait" initial={false} custom={{ type: navigationType, toAuth: isAuthPath }}>
      {pages}
    </AnimatePresence>
    </Suspense>
  );
};

const AUTH_PATHS = new Set<string>([ROUTES.LOGIN, ROUTES.TWO_FACTOR, ROUTES.FORGOT_PASSWORD, ROUTES.FORCE_PASSWORD_CHANGE, ROUTES.MFA_SETUP]);

