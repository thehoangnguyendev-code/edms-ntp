import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { Menu, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import { Breadcrumb } from '@/components/ui/breadcrumb/Breadcrumb';
import { NotificationsDropdown } from '@/app/layout/header/NotificationsDropdown';
import { GlobalSearchButton } from '@/features/global-search/GlobalSearchButton';
import { AssistantButton } from '@/features/assistant/AssistantButton';
import { useNotificationDock } from '@/app/layout/header/NotificationDockContext';
import { useLanguage, tr } from "@/i18n";
import { EnvironmentBadge } from '@/app/layout/header/EnvironmentBadge';
import { useBreadcrumb } from '@/contexts/BreadcrumbContext';
import { AlertModal } from '@/components/ui/modal/AlertModal';
import { FullPageLoading } from '@/components/ui/loading/Loading';
import { Avatar } from '@/components/ui/avatar';
import { IconLogout, IconUser } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import { ROUTES } from '@/config/routes';
import logoNoBg from '@/assets/images/logo_nobg.png';
import { useBranding } from '@/components/branding/BrandLogo';
import { NavigationProgressBar } from '@/app/routes/navigationProgress';
import { LoginLogoTarget } from '@/components/branding/SidebarLoginLogo';

interface HeaderProps {
  onToggleSidebar: () => void;
  isSidebarCollapsed: boolean;
  isMobileMenuOpen: boolean;
  onNavigateToProfile?: () => void;
  onLogout?: () => void;
  headerTitle?: string;
  showHeaderTitle?: boolean;
  scrollProgress?: number;
  headerNavigationProgress?: boolean;
  /**
   * Desktop only: show the system header title (set in Settings > Configuration > Branding) instead of the breadcrumbs and the
   * scrolled-page title, and keep it there while the page scrolls. Used by the Dashboard.
   */
  pinSystemTitle?: boolean;
}

export const Header: React.FC<HeaderProps> = React.memo(({ onToggleSidebar, isSidebarCollapsed, isMobileMenuOpen, onNavigateToProfile, onLogout, headerTitle, showHeaderTitle, scrollProgress = 0, headerNavigationProgress, pinSystemTitle = false }) => {
  const { user, logout } = useAuth();
  const { t, language } = useLanguage();
  const { showSidebarUserProfile, systemHeaderTitle, systemHeaderTitleVi } = useBranding();
  const { assistantOpen, toggleAssistant } = useNotificationDock();
  const pinnedTitle = pinSystemTitle ? (language === 'vi' ? systemHeaderTitleVi : systemHeaderTitle)?.trim() || null : null;
  const { breadcrumbs } = useBreadcrumb();
  const navigate = useNavigate();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, right: 0 });
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const userMenuRef = useRef<HTMLButtonElement>(null);
  const menuDropdownRef = useRef<HTMLDivElement>(null);

  // Memoized handlers
  const handleToggleUserMenu = useCallback(() => {
    setIsUserMenuOpen(prev => {
      if (!prev && userMenuRef.current) {
        // Calculate position when opening
        const rect = userMenuRef.current.getBoundingClientRect();
        setMenuPosition({
          top: rect.bottom + window.scrollY + 8,
          right: window.innerWidth - rect.right - window.scrollX
        });
      }
      return !prev;
    });
  }, []);

  const handleToggleNotifications = useCallback(() => {
    setIsNotificationsOpen(prev => !prev);
  }, []);

  const handleCloseUserMenu = useCallback(() => {
    setIsUserMenuOpen(false);
  }, []);

  const handleCloseNotifications = useCallback(() => {
    setIsNotificationsOpen(false);
  }, []);

  const handleProfileClick = useCallback(() => {
    setIsUserMenuOpen(false);
    if (onNavigateToProfile) {
      onNavigateToProfile();
    } else {
      navigate(ROUTES.PROFILE);
    }
  }, [onNavigateToProfile, navigate]);

  const handleLogoutClick = useCallback(() => {
    setIsUserMenuOpen(false);
    setIsLogoutModalOpen(true);
  }, []);

  const handleConfirmLogout = useCallback(async () => {
    setIsLoading(true);
    try {
      await logout();
    } finally {
      setIsLoading(false);
      setIsLogoutModalOpen(false);
      navigate(ROUTES.LOGIN);
    }
  }, [logout, navigate]);

  // Close user menu when clicking outside
  useEffect(() => {
    if (!isUserMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        userMenuRef.current && !userMenuRef.current.contains(e.target as Node) &&
        menuDropdownRef.current && !menuDropdownRef.current.contains(e.target as Node)
      ) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isUserMenuOpen]);

  // The profile menu has a single owner. When it moves to the sidebar,
  // close the header menu immediately so no orphaned portal remains visible.
  useEffect(() => {
    if (showSidebarUserProfile) {
      setIsUserMenuOpen(false);
    }
  }, [showSidebarUserProfile]);

  return (
    <>
      {isLoading && <FullPageLoading text="Please wait" />}
      <AlertModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        type="warning"
        title={t("shell.confirmSignOut", "Confirm Sign Out")}
        description={t("shell.signOutWarning", "Are you sure you want to log out? Any unsaved changes will be lost.")}
        confirmText={t("shell.signOut", "Sign Out")}
        cancelText={t("shell.cancel", "Cancel")}
        isLoading={isLoading}
      />
      <header
        className="w-full z-30 border-b border-slate-200 bg-white/80 backdrop-blur-md shrink-0 sticky top-0"
        style={{
          // Safe area for notch and Dynamic Island
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
          // Min height includes safe area
          minHeight: 'calc(3.5rem + env(safe-area-inset-top, 0px))',
        }}
      >

        {/* Shared animations via AnimatePresence handle their own overlays/dropdowns */}

        {/* Header Content Container */}
        <div className="h-full flex items-center justify-between gap-1.5 md:gap-2 lg:gap-3 px-3 md:px-4 lg:px-6">

          {/* LEFT: Sidebar Toggle */}
          <div className="flex items-center shrink-0 md:hidden">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggleSidebar}
              className="text-slate-600 hover:text-slate-900 hover:bg-slate-100 relative overflow-hidden transition-colors"
              title={isMobileMenuOpen ? tr("Close Menu") : (isSidebarCollapsed ? tr("Expand Sidebar") : tr("Collapse Sidebar"))}
              aria-label={isMobileMenuOpen ? tr("Close navigation menu") : (isSidebarCollapsed ? tr("Expand sidebar") : tr("Collapse sidebar"))}
            >
              {/* Mobile: Menu Icon - Show when mobile menu is closed */}
              <Menu className={cn(
                "h-6 w-6 absolute transition-all duration-300 ease-in-out md:hidden",
                isMobileMenuOpen
                  ? "opacity-0 rotate-180 scale-90"
                  : "opacity-100 rotate-0 scale-100"
              )} />
              {/* Mobile: X Icon - Show when mobile menu is open */}
              <X className={cn(
                "h-6 w-6 absolute transition-all duration-300 ease-in-out md:hidden",
                isMobileMenuOpen
                  ? "opacity-100 rotate-0 scale-100"
                  : "opacity-0 -rotate-180 scale-90"
              )} />
            </Button>
          </div>

          {/* CENTER: Page Title and Mobile Logo */}
          <div className="flex-1 flex items-center relative min-w-0">
            {/* Mobile Logo - mobile only */}
            <div className={cn(
              "absolute left-0 lg:left-2 flex items-center transition-all duration-300 ease-out md:hidden",
              !(showHeaderTitle && headerTitle)
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-2 pointer-events-none"
            )}>
              <LoginLogoTarget><img src={logoNoBg} alt="Logo" className="h-7 w-auto object-contain" /></LoginLogoTarget>
            </div>

            {/* Breadcrumbs - Desktop/Tablet only, visible when NOT scrolled */}
            {!pinnedTitle && breadcrumbs && breadcrumbs.length > 0 && (
              <div className={cn(
                "hidden md:flex absolute left-2 right-0 items-center min-w-0 transition-all duration-500 ease-out",
                !showHeaderTitle
                  ? "opacity-100 translate-y-0"
                  : "opacity-0 translate-y-3 pointer-events-none"
              )}>
                <Breadcrumb items={breadcrumbs} className="mt-0" />
              </div>
            )}

            {/* System header title - desktop/tablet only, always visible (it does not give way to the page title on scroll) */}
            {pinnedTitle && (
              <div className="hidden md:flex flex-1 items-center min-w-0 md:pl-2">
                <span
                  data-testid="header-system-title"
                  title={pinnedTitle}
                  className="text-base md:text-lg font-bold text-slate-900 truncate max-w-[28rem] xl:max-w-2xl"
                >
                  {pinnedTitle}
                </span>
              </div>
            )}

            {/* Page Title - visible when scrolled past h1 (on desktop the pinned system title takes its place) */}
            <div className={cn(
              "flex-1 flex items-center min-w-0 transition-all duration-500 ease-out overflow-hidden md:pl-2",
              pinnedTitle && "md:hidden",
              showHeaderTitle && headerTitle
                ? "opacity-100 translate-y-0 blur-0"
                : "opacity-0 -translate-y-4 blur-sm pointer-events-none"
            )}>
              <span className="text-base sm:text-base md:text-lg font-bold text-slate-900 truncate max-w-[200px] sm:max-w-[240px] md:max-w-sm lg:max-w-md">
                {headerTitle}
              </span>
            </div>
          </div>

          {/* RIGHT: Notifications & Profile */}
          <motion.div
            layout="position"
            transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
            className="flex items-center gap-1.5 md:gap-2 lg:gap-3 shrink-0"
          >
            <EnvironmentBadge />


            {/* Search everything the person can open (Ctrl+K) */}
            <motion.div layout="position">
              <GlobalSearchButton />
            </motion.div>

            {/* Ask what is needed to do something (renders nothing without the permission) */}
            <AssistantButton open={assistantOpen} onToggle={toggleAssistant} />

            {/* Notifications */}
            <motion.div layout="position">
              <NotificationsDropdown
                isOpen={isNotificationsOpen}
                onClose={handleCloseNotifications}
                onToggle={handleToggleNotifications}
              />
            </motion.div>

            <AnimatePresence initial={false}>
              {!showSidebarUserProfile && (
                <motion.div
                  key="header-user-profile"
                  layout="position"
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
                  className="flex items-center gap-1.5 md:gap-2 lg:gap-3 overflow-hidden"
                >
                  {/* Divider - Hidden on mobile */}
                  <div className="hidden md:block w-px h-6 bg-slate-200 shrink-0"></div>

                  {/* User Profile Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      ref={userMenuRef}
                      className="flex items-center gap-1.5 md:gap-2 lg:gap-2.5 cursor-pointer min-h-[44px] min-w-[44px] px-1.5 py-1.5 lg:px-2 lg:py-1.5 rounded-lg border border-transparent transition-all select-none group"
                      onClick={handleToggleUserMenu}
                      aria-label={t("shell.userMenu", "User menu")}
                      aria-expanded={isUserMenuOpen}
                      aria-haspopup="true"
                    >
                      <Avatar name={user?.fullName || user?.username || t("shell.user", "User")} src={user?.avatar} tone="brand" className="h-9 w-9 lg:h-10 lg:w-10 transition-colors" />
                      <div className="hidden lg:block text-left pr-1">
                        <p className="text-sm font-semibold text-slate-700 leading-6 group-hover:text-slate-900">{user?.fullName || '-'}</p>
                        <p className="text-xs text-slate-500 leading-tight">{user?.position || '-'}</p>
                      </div>
                    </button>

                    {createPortal(
                      <AnimatePresence>
                        {isUserMenuOpen && (
                          <>
                            <motion.div key="user-menu-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-transparent" onClick={() => setIsUserMenuOpen(false)} aria-hidden="true" />
                            <motion.div key="user-menu-dropdown" ref={menuDropdownRef} initial={{ opacity: 0, scale: 0.95, y: -10, transformOrigin: 'top right' }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -10 }} transition={{ type: 'spring', bounce: 0, duration: 0.25 }} className="fixed w-65 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-xl focus:outline-none z-50 overflow-hidden pointer-events-auto" style={{ top: `${menuPosition.top}px`, right: `${menuPosition.right}px` }}>
                              <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/50">
                                <p className="text-sm font-semibold text-slate-900 truncate">{user?.username || '-'} - {user?.employeeCode || "-"}</p>
                                <p className="text-xs text-slate-500 truncate mt-0.5">{user?.email || ''}</p>
                              </div>
                              <div className="py-0">
                                <button type="button" className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-3 transition-colors" onClick={handleProfileClick}>
                                  <IconUser className="h-4 w-4 shrink-0" />
                                  <span>{t("shell.personalInfo", "Personal Information")}</span>
                                </button>
                              </div>
                              <div className="border-t border-slate-100">
                                <button type="button" className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 transition-colors" onClick={handleLogoutClick}>
                                  <IconLogout className="h-4 w-4 shrink-0" />
                                  <span>{t("shell.signOut", "Sign Out")}</span>
                                </button>
                              </div>
                            </motion.div>
                          </>
                        )}
                      </AnimatePresence>,
                      document.body
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        <div className="absolute bottom-0 left-0 w-full h-0.5 pointer-events-none overflow-hidden">
          {headerNavigationProgress ? <NavigationProgressBar /> : <motion.div
            className="h-full bg-emerald-400"
            initial={{ width: 0 }}
            animate={{ width: `${scrollProgress}%` }}
            transition={{ type: "spring", damping: 20, stiffness: 100 }}
          />}
        </div>
      </header>
    </>
  );
});
