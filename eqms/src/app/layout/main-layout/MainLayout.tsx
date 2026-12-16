import React, { Suspense, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { ROUTES, isDashboardPath } from '@/config/routes';
import { Sidebar } from '@/app/layout/sidebar/Sidebar';
import { Header } from '@/app/layout/header/Header';
import { useBranding } from '@/components/branding/BrandLogo';
import { Footer } from '@/app/layout/footer/Footer';
import { NotificationDockProvider, useNotificationDock } from '@/app/layout/header/NotificationDockContext';
import { NotificationDock } from '@/app/layout/header/NotificationDock';
import { NetworkStatusMonitor } from '@/app/layout/NetworkStatusMonitor';
import { ServiceStatusMonitor } from '@/app/layout/ServiceStatusMonitor';
import { ScrollToTop } from '@/components/ui/scroll-to-top/ScrollToTop';
import { AssistantPanel } from '@/features/assistant/AssistantPanel';
import { useResponsiveSidebar } from '@/app/layout/main-layout/useResponsiveSidebar';
import { useNavigation } from '@/app/layout/main-layout/useNavigation';
import { useBreadcrumb } from '@/contexts/BreadcrumbContext';
import { resetViewportZoom, isIOSSafari } from '@/utils/viewport';
import { SessionReplacedModal } from "@/features/auth/components/SessionReplacedModal";
import { SessionTimeoutModal } from "@/features/auth/components/SessionTimeoutModal";
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/api/auth';
import { settingsApi } from '@/api/settings';
import { SECURITY_CONFIG_STORAGE_KEY } from '@/config/security';
import { AnnouncementHost } from '@/app/layout/AnnouncementHost';
import { RouteFade } from '@/app/layout/main-layout/RouteFade';
import { PageAccessBoundary } from '@/components/ui/document-state/PageAccess';
import { LoadingFallback } from '@/app/routes/LoadingFallback';
import { recordRoute } from '@/lib/navigation/routeTrail';
import { recordViewLocation } from '@/lib/navigation/viewNavigation';
import { subscribeNotificationRealtime } from '@/lib/realtime/notificationRealtime';
import { ACTIVITY_EVENTS, latestActivity, listenForEditorActivity, shareActivity } from "@/lib/session/idleActivity";
import { noteAppShown } from '@/components/auth/LoginSplitLayout';
import { useFindOnPage } from '@/hooks/useFindOnPage';

/** Widths of the page column under which grids of three or more columns show two, and under which every grid shows one. */
const PAGE_NARROW = 900;
const PAGE_TIGHT = 560;

const MainLayoutContent: React.FC = () => {
  const navigate = useNavigate();
  const { canDock, assistantOpen, closeAssistant } = useNotificationDock();
  const location = useLocation();
  useFindOnPage();
  useEffect(() => { recordRoute(location.pathname); }, [location.pathname]);
  const { isSidebarCollapsed, isMobileMenuOpen, toggleSidebar, closeMobileMenu } = useResponsiveSidebar();
  const { user, logout, isAuthenticated } = useAuth();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    recordViewLocation(location, navigationType, user?.id ?? 'anonymous');
  }, [location, navigationType, user?.id]);
  const { activeId, breadcrumbs = [], handleNavigate } = useNavigation();
  const { setBreadcrumbs } = useBreadcrumb();
  useEffect(() => {
    setBreadcrumbs(breadcrumbs);
  }, [breadcrumbs, setBreadcrumbs]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef(new Map<string, number>());
  const previousLocationRef = useRef(location);
  const pageColumnRef = useRef<HTMLDivElement>(null);
  /** The box the scroll-to-top button is positioned inside; its right edge follows the page column. */
  const scrollTopHolderRef = useRef<HTMLDivElement>(null);
  const heartbeatInFlightRef = useRef<Promise<void> | null>(null);
  const lastHeartbeatAtRef = useRef(0);
  const sessionLockedRef = useRef(false);
  const HEARTBEAT_THROTTLE_MS = 30_000;

  // Page title in header (shown when scrolled past page h1)
  // The width of the scroll bar of the page: the footer is outside the scrolling area, so it keeps the same gutter to stay on the same vertical line as the page content.
  const [scrollbarWidth, setScrollbarWidth] = useState(0);
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const measure = () => setScrollbarWidth(Math.max(0, container.offsetWidth - container.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    if (container.firstElementChild) observer.observe(container.firstElementChild);
    return () => observer.disconnect();
  }, []);
  const [headerTitle, setHeaderTitle] = useState('');
  const [showHeaderTitle, setShowHeaderTitle] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const { headerNavigationProgress = false } = useBranding();

  // The "scroll to top" button floats over the page, not over a panel beside it (such as the pinned notification list). The layout
  // measures its own page column, so the button follows whatever width that panel has, including while it slides in or out.
  useLayoutEffect(() => {
    const column = pageColumnRef.current;
    if (!column) return undefined;
    // Written straight to the element: this runs for every frame of a width animation, and a state update would render the layout each time.
    const measure = () => {
      const box = column.getBoundingClientRect();
      const holder = scrollTopHolderRef.current;
      if (holder) holder.style.right = `${Math.max(0, Math.round(window.innerWidth - box.right))}px`;
      // The grids of a page are sized for the window. A panel beside the page makes the column narrower than that, which utilities.css is told here.
      const width = box.width === 0 ? '' : box.width < PAGE_TIGHT ? 'tight' : box.width < PAGE_NARROW ? 'narrow' : '';
      if ((column.dataset.pageWidth ?? '') !== width) column.dataset.pageWidth = width;
    };
    measure();
    window.addEventListener('resize', measure);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // A new screen starts at the top; Back/Forward returns to where the reader left that history entry. A change of only the query string
  // (the page, the sort or a filter of the table the reader is working in) is the same screen: the reader stays where they are.
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return undefined;
    const previous = previousLocationRef.current;
    const changed = previous.key !== location.key;
    if (changed) {
      scrollPositionsRef.current.set(previous.key, container.scrollTop);
    }
    const saved = navigationType === 'POP' ? scrollPositionsRef.current.get(location.key) : undefined;
    previousLocationRef.current = location;
    const sameScreen = previous.pathname === location.pathname;
    if (!changed && saved === undefined) return undefined;
    if (sameScreen && saved === undefined) return undefined;
    const frame = requestAnimationFrame(() => {
      container.scrollTo({ top: saved ?? 0, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [location, navigationType]);

  // Observe page title (h1) visibility for sticky header title
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    setShowHeaderTitle(false);
    setHeaderTitle('');

    let intersectionObserver: IntersectionObserver | null = null;
    let currentH1: Element | null = null;
    let currentTitle = '';

    const syncTitle = () => {
      const h1 = scrollContainer.querySelector('main h1');
      if (h1) {
        const newTitle = h1.textContent?.trim() || '';
        if (newTitle !== currentTitle) {
          currentTitle = newTitle;
          setHeaderTitle(newTitle);
        }

        if (h1 !== currentH1) {
          currentH1 = h1;
          intersectionObserver?.disconnect();
          intersectionObserver = new IntersectionObserver(
            ([entry]) => {
              setShowHeaderTitle(!entry.isIntersecting);
            },
            { root: scrollContainer, threshold: 0 }
          );
          intersectionObserver.observe(h1);
        }
      } else if (currentH1) {
        currentH1 = null;
        currentTitle = '';
        setHeaderTitle('');
        setShowHeaderTitle(false);
        setScrollProgress(0);
        intersectionObserver?.disconnect();
      }
    };

    syncTitle();

    const domObserver = new MutationObserver(syncTitle);
    domObserver.observe(scrollContainer, { childList: true, subtree: true, characterData: true });

    // Scrolling fires far more often than the screen can draw. Measure at most once per frame and keep whole percents: the
    // 2 px progress bar cannot show less, and React skips the update when the percent is unchanged, so scrolling no longer
    // re-renders the whole layout (sidebar, header, footer) on every event.
    let frame = 0;
    const handleScrollProgress = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const container = scrollContainerRef.current;
        if (!container) return;
        const scrollHeight = container.scrollHeight - container.clientHeight;
        if (scrollHeight > 0) {
          setScrollProgress(Math.round((container.scrollTop / scrollHeight) * 100));
        }
      });
    };

    if (!headerNavigationProgress) {
      scrollContainer.addEventListener('scroll', handleScrollProgress, { passive: true });
      handleScrollProgress();
    }

    return () => {
      domObserver.disconnect();
      intersectionObserver?.disconnect();
      scrollContainer.removeEventListener('scroll', handleScrollProgress);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [location.pathname, headerNavigationProgress]);

  // Reset viewport zoom on iOS Safari
  useEffect(() => {
    if (isIOSSafari()) {
      const timer = setTimeout(() => {
        resetViewportZoom();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    let isActive = true;

    const hydrateSecurityConfig = async () => {
      try {
        // The app reads only the operational Documents policy (PDF preview options, download/print) and the session timeout from this
        // cache, so everyone loads just those two small sections. The full configuration carries the logos and backgrounds as images
        // (over half a megabyte) and is read by the Configuration screen alone.
        const documents = await settingsApi.getDocumentsOperationalConfig();
        const security = await settingsApi.getSecurityConfiguration().catch(() => undefined);
        let cached: Record<string, any> = {};
        try {
          cached = JSON.parse(window.localStorage.getItem(SECURITY_CONFIG_STORAGE_KEY) || '{}');
        } catch {
          cached = {};
        }
        const config: Record<string, any> = {
          documents,
          security: {
            ...(cached.security ?? {}),
            ...(security ? { sessionTimeoutMinutes: security.sessionTimeoutMinutes, sessionTimeoutEnabled: security.sessionTimeoutEnabled } : {}),
          },
        };
        if (!isActive) {
          return;
        }
        window.localStorage.setItem(SECURITY_CONFIG_STORAGE_KEY, JSON.stringify(config));
        window.dispatchEvent(new Event('eqms:security-config-updated'));
      } catch {
        // Keep using any previously cached configuration if the request fails.
      }
    };

    void hydrateSecurityConfig();
    const unsubscribeRealtime = subscribeNotificationRealtime((event) => {
      if (event.type === 'security-config-updated') void hydrateSecurityConfig();
    });
    const refreshOnVisible = () => { if (!document.hidden) void hydrateSecurityConfig(); };
    document.addEventListener('visibilitychange', refreshOnVisible);
    const refreshTimer = window.setInterval(refreshOnVisible, 60_000);

    return () => {
      isActive = false;
      unsubscribeRealtime();
      document.removeEventListener('visibilitychange', refreshOnVisible);
      window.clearInterval(refreshTimer);
    };
  }, [isAuthenticated]);

  const sendHeartbeat = useCallback(async (force = false) => {
    if (!isAuthenticated || sessionLockedRef.current) {
      return;
    }

    const now = Date.now();
    if (!force && now - lastHeartbeatAtRef.current < HEARTBEAT_THROTTLE_MS) {
      return;
    }

    if (heartbeatInFlightRef.current) {
      return heartbeatInFlightRef.current;
    }

    const heartbeatPromise = authApi
      .touchSession()
      .catch((error) => {
        if (import.meta.env.DEV) {
          console.error('Heartbeat failed:', error);
        }
      })
      .finally(() => {
        heartbeatInFlightRef.current = null;
        lastHeartbeatAtRef.current = Date.now();
      });

    heartbeatInFlightRef.current = heartbeatPromise;
    return heartbeatPromise;
  }, [isAuthenticated]);

  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(() => {
    try {
      const raw = localStorage.getItem(SECURITY_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const val = Number(parsed?.security?.sessionTimeoutMinutes);
        if (Number.isFinite(val) && val >= 1 && val <= 1440) {
          return val;
        }
      }
    } catch {
      // ignore
    }
    return 30;
  });
  const [sessionTimeoutEnabled, setSessionTimeoutEnabled] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SECURITY_CONFIG_STORAGE_KEY) || '{}')?.security?.sessionTimeoutEnabled !== false; }
    catch { return true; }
  });
  const lastActivityAtRef = useRef(Date.now());
  useEffect(noteAppShown, []);

  useEffect(() => {
    const handleConfigUpdated = () => {
      try {
        const raw = localStorage.getItem(SECURITY_CONFIG_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setSessionTimeoutEnabled(parsed?.security?.sessionTimeoutEnabled !== false);
          const val = Number(parsed?.security?.sessionTimeoutMinutes);
          if (Number.isFinite(val) && val >= 1 && val <= 1440) {
            setSessionTimeoutMinutes(val);
          }
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener("eqms:security-config-updated", handleConfigUpdated);
    return () => window.removeEventListener("eqms:security-config-updated", handleConfigUpdated);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !sessionTimeoutEnabled) {
      return;
    }

    const checkInactivity = setInterval(() => {
      if (sessionLockedRef.current) {
        return;
      }
      const elapsedMinutes = (Date.now() - latestActivity(lastActivityAtRef.current)) / (1000 * 60);
      if (elapsedMinutes >= sessionTimeoutMinutes) {
        sessionLockedRef.current = true;
        window.dispatchEvent(new Event("eqms:session-locked"));
      }
    }, 5000);

    return () => clearInterval(checkInactivity);
  }, [isAuthenticated, sessionTimeoutMinutes, sessionTimeoutEnabled]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    sessionLockedRef.current = false;
    lastActivityAtRef.current = Date.now();
    lastHeartbeatAtRef.current = Date.now();
    void sendHeartbeat(true);

    const handleActivity = () => {
      lastActivityAtRef.current = Date.now();
      shareActivity();
      void sendHeartbeat();
    };
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastActivityAtRef.current = Date.now();
        void sendHeartbeat(true);
      }
    };
    const handleSessionLocked = () => {
      sessionLockedRef.current = true;
    };
    const handleSessionUnlocked = () => {
      sessionLockedRef.current = false;
      lastActivityAtRef.current = Date.now();
      lastHeartbeatAtRef.current = Date.now();
    };

    window.addEventListener('eqms:session-locked', handleSessionLocked as EventListener);
    window.addEventListener('eqms:session-unlocked', handleSessionUnlocked as EventListener);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // capture: scrolling and the wheel of an inner panel (a document being read) do not bubble up to the document
    ACTIVITY_EVENTS.forEach((event) => {
      document.addEventListener(event, handleActivity, { passive: true, capture: true });
    });
    const stopEditorActivity = listenForEditorActivity(handleActivity);

    return () => {
      window.removeEventListener('eqms:session-locked', handleSessionLocked as EventListener);
      window.removeEventListener('eqms:session-unlocked', handleSessionUnlocked as EventListener);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      ACTIVITY_EVENTS.forEach((event) => {
        document.removeEventListener(event, handleActivity, { capture: true });
      });
      stopEditorActivity();
    };
  }, [isAuthenticated, location.pathname, sendHeartbeat]);

  const handleLogout = useCallback(async () => {
    await logout();
    navigate(ROUTES.LOGIN, { replace: true });
  }, [logout, navigate]);

  return (
    <div data-app-shell className="fixed inset-0 flex h-full w-full font-sans text-slate-900 overflow-hidden bg-white">
      <NetworkStatusMonitor />
      <ServiceStatusMonitor />

      <SessionTimeoutModal
        isAuthenticated={isAuthenticated}
        username={user?.username}
        logout={logout}
      />
      <SessionReplacedModal isAuthenticated={isAuthenticated} />

      <Sidebar
        isCollapsed={isSidebarCollapsed}
        activeId={activeId}
        onNavigate={handleNavigate}
        isMobileOpen={isMobileMenuOpen}
        onClose={closeMobileMenu}
        onToggleSidebar={toggleSidebar}
      />

      <div id="main-content-wrapper" className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Header
          onToggleSidebar={toggleSidebar}
          isSidebarCollapsed={isSidebarCollapsed}
          isMobileMenuOpen={isMobileMenuOpen}
          onNavigateToProfile={() => navigate(ROUTES.PROFILE)}
          onLogout={handleLogout}
          headerTitle={headerTitle}
          showHeaderTitle={showHeaderTitle}
          scrollProgress={scrollProgress}
          headerNavigationProgress={headerNavigationProgress}
          pinSystemTitle={isDashboardPath(location.pathname)}
        />

        {/* The page and, when the user has pinned it, the notification list beside it (both under the top bar). */}
        <div className="flex-1 min-h-0 flex">
          <div ref={pageColumnRef} data-testid="page-column" className="flex-1 min-w-0 min-h-0 flex flex-col">
            <div
              id="main-scroll-container"
              tabIndex={-1}
              ref={scrollContainerRef}
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar bg-gray-100/50"
              style={{
                WebkitOverflowScrolling: 'touch',
              }}
            >
              <main className="w-full px-4 pt-2 pb-6 md:px-6 md:pt-3 lg:px-8 lg:pt-4">
                <div className="w-full max-w-[1920px] mx-auto space-y-4 md:space-y-6">
                  <AnnouncementHost />
                  <RouteFade routeKey={location.pathname} disabled={headerNavigationProgress} className="space-y-4 md:space-y-6">
                    {/* a page without a boundary of its own still shows the loading indicator here, inside the layout */}
                    <PageAccessBoundary>
                      <Suspense fallback={<LoadingFallback />}>
                        <Outlet />
                      </Suspense>
                    </PageAccessBoundary>
                  </RouteFade>
                </div>
              </main>
            </div>

            <div style={scrollbarWidth ? { paddingRight: scrollbarWidth } : undefined}>
              <Footer />
            </div>
          </div>

          <NotificationDock />
          <AssistantPanel open={assistantOpen} side={canDock} onClose={closeAssistant} />
        </div>
      </div>

      {/*
        The button positions itself against the window. This holder is a window-sized box that stops at the page column, and a
        transform makes it the box the button is positioned against, so the button sits at the page's right edge instead.
      */}
      <div ref={scrollTopHolderRef} className="pointer-events-none fixed inset-y-0 left-0 z-50" style={{ transform: 'translateZ(0)' }}>
        <ScrollToTop
          scrollContainerRef={scrollContainerRef}
          isMobileMenuOpen={isMobileMenuOpen}
        />
      </div>
    </div>
  );
};

/** Provides the pinned-notifications preference (kept per user) to the top bar, the bell and the dock. */
export const MainLayout: React.FC = () => {
  const { user } = useAuth();
  return (
    <NotificationDockProvider userId={user?.id}>
      <MainLayoutContent />
    </NotificationDockProvider>
  );
};
