import { tr as __ariaTr, getCatalogLanguage } from "@/i18n";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { NavItem } from "@/types/app";
import { NAV_CONFIG, QUALITY_NAV_CONFIG, findNodeByPath, ICON_MAP } from "@/config/menu";
import { isTransactionalRoute, ROUTES } from "@/config/routes";
import { hasUnsavedScreen } from "@/hooks/useReportUnsavedChanges";
import { NavCountBadge } from "@/app/layout/sidebar/NavCountBadge";
import { PaneShift, PaneTitle, SidebarRail } from "@/app/layout/sidebar/SidebarRail";
import { FavouriteStar } from "@/app/layout/sidebar/FavouriteStar";
import { navigationApi } from "@/api/navigation";
import { invalidateNavigationCache } from "@/api/navigation";
import { cn } from "@/components/ui/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage, LANGUAGE_OPTIONS, tr } from "@/i18n";
import { LANGUAGE_FLAG_ICONS } from "@/components/ui/flags/flags";
import type { ApplicationLanguage } from "@/i18n";
import { localizeNavItems } from "@/i18n/navigation";
import { SearchInput } from "@/components/ui/form/SearchInput";
import { filterSidebarTree, firstSidebarDestination } from "@/app/layout/sidebar/sidebarSearch";
import { NavigationGuardModal } from "@/components/ui/modal/NavigationGuardModal";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useBranding } from "@/components/branding/BrandLogo";
import { SidebarLoginLogo } from "@/components/branding/SidebarLoginLogo";
import { KNOWLEDGE_BASE_NAV_ID, openKnowledgeExplorer } from "@/features/knowledge/explorer/openExplorer";
import { Avatar } from "@/components/ui/avatar";
import { TabNav, type TabItem } from "@/components/ui/tabs";
import { useSidebarFavorites } from "@/app/layout/sidebar/useSidebarFavorites";
import { APP_SIDEBAR_COLLAPSED_WIDTH, MOBILE_SIDEBAR_WIDTH } from "@/config/sidebarWidths";
import { useSidebarWidth } from "@/hooks/useSidebarWidth";
import { SidebarResizeHandle } from "@/app/layout/sidebar/SidebarResizeHandle";
import "@/app/layout/sidebar/Sidebar.module.css";
import { resolvePermissionAliasCodes } from "@/config/permissions";
import { notificationApi } from "@/api/notifications";
import { subscribeNotificationsChanged } from "@/lib/realtime/notificationEvents";
import { IconLogout, IconPointFilled, IconUser } from "@tabler/icons-react";
import { navBadge, useNavTaskCounts, useNavTaskCountsSync } from "@/lib/navTaskCounts";
import { useMediaQuery } from "@/hooks/useMediaQuery";

// Constants
const BASE_PADDING = 12;
/** Space between a nested item's guide rail and the left edge of its highlight. */
const NESTED_RAIL_GAP = 2;
const NESTED_PADDING = 6;
/** Indent of a child list (`pl-2`), side margin of a first-level row (`mx-2`) and half the box of the icon or dot (`w-5`), in pixels. */
const LIST_INDENT = 8;
const ROW_MARGIN = 8;
const HALF_MARKER = 10;

/**
 * A menu name that does not fit is cut with "…", and the full name appears as a tooltip only then
 * (a name that fits needs no tooltip).
 */
const TruncatedLabel: React.FC<{ label: string; wrap?: boolean }> = ({ label, wrap }) => {
  const [cut, setCut] = useState(false);
  const check = (element: HTMLSpanElement) => setCut(element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1);
  return (
    <span
      className={wrap ? "min-w-0 line-clamp-2 break-words" : "truncate"}
      title={cut ? label : undefined}
      onMouseEnter={(event) => check(event.currentTarget)}
      onFocus={(event) => check(event.currentTarget)}
    >
      {label}
    </span>
  );
};
const MENU_WIDTH = 300;
const MENU_GAP = 8;
const SAFE_PADDING = 8;
const MAX_MENU_HEIGHT = 400;
// The server is the primary navigation authority. This local fallback deliberately
// evaluates permission codes only: an Access Profile's display name can change
// without changing which navigation nodes a user can see.
const filterNavByPermissions = (items: NavItem[], userPermissions: string[] = []): NavItem[] => {
  const normalizedPermissions = new Set(
    userPermissions
      .filter((value): value is string => Boolean(value))
      .map((value) => value.trim().toUpperCase())
  );

  return items
    .filter(
      (item) =>
        (!item.allowedPermissions ||
          item.allowedPermissions.some((permission) =>
            resolvePermissionAliasCodes(permission).some((code) => normalizedPermissions.has(code.trim().toUpperCase()))
          )),
    )
    .map((item) => {
      if (item.children) {
        return { ...item, children: filterNavByPermissions(item.children, userPermissions) };
      }
      return item;
    });
};

// The server is the authority for which navigation nodes are exposed. The local
// configuration supplies presentation details (icons, workspace actions and routes)
// only; it must never re-introduce a node the server did not return.
const filterNavByServerDecision = (items: NavItem[], allowedIds: Set<string>): NavItem[] =>
  items.flatMap((item) => {
    const children = item.children ? filterNavByServerDecision(item.children, allowedIds) : undefined;
    if (!allowedIds.has(item.id) && (!children || children.length === 0)) return [];
    return [{ ...item, ...(children ? { children } : {}) }];
  });

/**
 * A divider closes a section of the menu (for example the modules before the administration menus). It is set on the last item of the section in the configuration; when that item is not shown
 * to the person, the divider moves to the last item of the section that is shown, so the section stays separated whatever the person may see.
 */
export const keepSectionDividers = (config: NavItem[], shown: NavItem[]): NavItem[] => {
  const shownIds = new Set(shown.map((item) => item.id));
  const dividerAfter = new Set<string>();
  let lastShown: string | null = null;
  for (const item of config) {
    if (shownIds.has(item.id)) lastShown = item.id;
    if (item.showDividerAfter && lastShown) dividerAfter.add(lastShown);
  }
  return shown.map((item) => (dividerAfter.has(item.id) && !item.showDividerAfter ? { ...item, showDividerAfter: true } : item));
};

const flattenNavigationIds = (items: NavItem[]): Set<string> => {
  const ids = new Set<string>();
  const visit = (nodes: NavItem[]) => nodes.forEach((node) => {
    ids.add(node.id);
    if (node.children) visit(node.children);
  });
  visit(items);
  return ids;
};

const indexNavigation = (items: NavItem[], index = new Map<string, NavItem>()): Map<string, NavItem> => {
  items.forEach((item) => {
    index.set(item.id, item);
    if (item.children) indexNavigation(item.children, index);
  });
  return index;
};

/** True when the item, or anything beneath it, is the screen the user is on. */
const containsCurrent = (item: NavItem, activeId: string, pathname: string): boolean =>
  item.id === activeId ||
  (Boolean(item.path) && item.path === pathname) ||
  Boolean(item.children?.some((child) => containsCurrent(child, activeId, pathname)));

/**
 * The module a page without a menu entry (a record, a form) belongs to: the one whose addresses share the most leading parts with it,
 * and of those the one with the most such entries (a single entry elsewhere under /documents does not claim every document).
 */
const moduleOfAddress = (items: NavItem[], pathname: string): NavItem | undefined => {
  const page = pathname.split("/");
  const shared = (item: NavItem): number[] => {
    const own = item.path?.split("/") ?? [];
    let parts = 0;
    while (parts + 1 < own.length && own[parts + 1] === page[parts + 1]) parts++;
    return [parts, ...(item.children ?? []).flatMap(shared)];
  };
  let best: { item?: NavItem; depth: number; count: number } = { depth: 0, count: 0 };
  for (const item of items) {
    const depths = shared(item);
    const depth = Math.max(...depths);
    const count = depths.filter((value) => value === depth).length;
    if (depth > 0 && (depth > best.depth || (depth === best.depth && count > best.count))) best = { item, depth, count };
  }
  return best.item;
};

/** The entry's own id followed by the ids of everything beneath it. */
const branchIds = (item: NavItem): string[] => [item.id, ...(item.children ?? []).flatMap(branchIds)];

/** The entries that are starred, with the entries above them that lead to them, in menu order. */
const favoriteTree = (items: NavItem[], starred: ReadonlySet<string>): NavItem[] =>
  items.flatMap((item) => {
    const children = item.children ? favoriteTree(item.children, starred) : undefined;
    if (!starred.has(item.id) && (!children || children.length === 0)) return [];
    return [{ ...item, ...(children ? { children } : {}) }];
  });

/**
 * The ids of every entry above the active one, from the top of the menu down to its direct parent: all of them are opened, so a screen three levels deep shows where it is after a reload.
 * (An earlier version returned only the top-level parent, so a group inside a module stayed folded.)
 */
export const findParentIds = (
  items: NavItem[],
  targetId: string,
  path: string[] = [],
): string[] => {
  for (const item of items) {
    if (item.id === targetId) return path;
    if (item.children) {
      const result = findParentIds(item.children, targetId, [...path, item.id]);
      if (result.length > 0) return result;
    }
  }
  return [];
};

/** The count of an entry: a red pill with white figures. `inline-flex` so that the bump of a rising count can scale it. 11px with pt-px keeps the digits centred at 100%, 125% and 150% zoom wherever the row lands. */
const COUNT_BADGE =
  "ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center whitespace-nowrap rounded-full bg-red-600 px-1.5 pt-px align-middle text-[11px] font-semibold leading-none tabular-nums text-white";

interface SidebarProps {
  isCollapsed: boolean;
  activeId: string;
  onNavigate: (id: string) => void;
  isMobileOpen: boolean;
  onClose: () => void;
  onToggleSidebar: () => void; // Add toggle function
}

interface HoverMenuState {
  isOpen: boolean;
  item: NavItem | null;
  position: { top: number; left: number; showAbove: boolean };
  expandedSubItems: string[];
}

interface TooltipState {
  isVisible: boolean;
  label: string;
  position: { top: number; left: number };
}

export const Sidebar: React.FC<SidebarProps> = React.memo(
  ({
    isCollapsed: sidebarCollapsed,
    activeId,
    onNavigate: onNavigateToItem,
    isMobileOpen,
    onClose,
    onToggleSidebar,
  }) => {
    const shouldReduceMotion = useReducedMotion();
    const springConfig = React.useMemo(
      () =>
        shouldReduceMotion
          ? { duration: 0 }
          : { type: "spring" as const, stiffness: 65, damping: 18, mass: 0.9 },
      [shouldReduceMotion],
    );

    const sidebarExpandTransition = React.useMemo(
      () =>
        shouldReduceMotion
          ? { duration: 0 }
          : { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const },
      [shouldReduceMotion],
    );

    const [expandedItems, setExpandedItems] = useState<string[]>([]);
    const [sidebarTab, setSidebarTab] = useState<"all" | "favorites">("all");
    const [menuSearch, setMenuSearch] = useState("");
    const [searchCollapsedItems, setSearchCollapsedItems] = useState<string[]>([]);
    // Two levels: every group of the open module starts opened, so what is kept is what the person closed.
    const [paneClosedItems, setPaneClosedItems] = useState<string[]>([]);

    // Empty until the real fetches below resolve -- a fabricated starting number (e.g. a fake
    // "12" for notifications) would be indistinguishable from real regulated-workflow counts.
    const [navCounts, setNavCounts] = useState<Record<string, number>>({});
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const { user, logout } = useAuth();
    const { language, setLanguage, t, tLabel } = useLanguage();
    const favorites = useSidebarFavorites(user?.id);
    const { showSidebarUserProfile, knowledgeOpenInNewTab, sidebarLayout } = useBranding();
    const [isWideScreen, setIsWideScreen] = useState(() => typeof window === "undefined" || window.matchMedia?.("(min-width: 768px)").matches !== false);
    useEffect(() => {
      if (typeof window === "undefined" || !window.matchMedia) return;
      const query = window.matchMedia("(min-width: 768px)");
      const update = () => setIsWideScreen(query.matches);
      update();
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }, []);
    // Two levels: the modules as icons, the entries of one of them beside. The phone menu stays as it is.
    const twoLevel = sidebarLayout === "DOUBLE" && isWideScreen;
    // Collapsed with two levels only the icon column stays. The list beside it is still drawn as when open and is clipped away, so nothing is rebuilt while the width eases.
    const isCollapsed = sidebarCollapsed && !twoLevel;
    const railOnly = twoLevel && sidebarCollapsed;
    // the administrator chooses (Configuration > General): a new tab (also when nothing was set) or the current one
    const knowledgeInNewTab = knowledgeOpenInNewTab !== false;
    // Knowledge Base opens the Explorer in a new tab: the current page is not left,
    // so the unsaved-changes guard does not apply and the router is not involved.
    // Opened in the current tab it is a navigation like any other (and the guard applies).
    const opensInNewTab = useCallback((item: NavItem) => item.id === KNOWLEDGE_BASE_NAV_ID && knowledgeInNewTab, [knowledgeInNewTab]);
    const onNavigate = useCallback(
      (id: string) => {
        if (id === KNOWLEDGE_BASE_NAV_ID && knowledgeInNewTab) {
          openKnowledgeExplorer();
          return;
        }
        onNavigateToItem(id);
      },
      [knowledgeInNewTab, onNavigateToItem],
    );
    const [authorizedNavigationIds, setAuthorizedNavigationIds] = useState<Set<string> | null>(null);
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
      let cancelled = false;
      const loadNavigation = () => void navigationApi.getNavigation()
        .then((items) => {
          if (!cancelled) {
            setAuthorizedNavigationIds(flattenNavigationIds(items));
          }
        })
        .catch(() => {
          // Keep the previous server decision if one exists. On an initial temporary
          // outage, local filtering keeps navigation usable; every route/API remains
          // server-authorized and the next mount retries this read-only request.
          if (!cancelled) setAuthorizedNavigationIds(null);
        });
      loadNavigation();
      const refreshInterval = window.setInterval(() => {
        if (!document.hidden) loadNavigation();
      }, 30_000);
      const handleVisibility = () => {
        if (!document.hidden) loadNavigation();
      };
      const handleBrandingUpdated = () => {
        invalidateNavigationCache();
        loadNavigation();
      };
      window.addEventListener('eqms:branding-updated', handleBrandingUpdated);
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        cancelled = true;
        window.clearInterval(refreshInterval);
        window.removeEventListener('eqms:branding-updated', handleBrandingUpdated);
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, [user?.id]);

    // What waits for the person, per menu entry; the numbers of the notifications stay with their own source below.
    useNavTaskCountsSync(user?.id, location.pathname);
    const taskCounts = useNavTaskCounts();
    const badgeOf = useCallback(
      (item: NavItem, isOpen: boolean) => {
        const own = item.count ?? navCounts[item.id];
        if (own !== undefined) return own;
        // an open group leaves the numbers to the entries under it
        return item.children && isOpen ? undefined : navBadge(item, taskCounts);
      },
      [navCounts, taskCounts],
    );

    useEffect(() => {
      let cancelled = false;
      const loadNotificationSummary = async () => {
        try {
          const summary = await notificationApi.getSummary();
          if (cancelled) return;
          setNavCounts((prev) => ({
            ...prev,
            notifications: summary.unread,
          }));
        } catch (error) {
          console.error("Failed to fetch notification summary:", error);
        }
      };

      void loadNotificationSummary();
      const unsubscribe = subscribeNotificationsChanged(() => {
        void loadNotificationSummary();
      });
      const interval = window.setInterval(() => {
        if (!document.hidden) void loadNotificationSummary();
      }, 30000);
      const handleVisibility = () => {
        if (!document.hidden) void loadNotificationSummary();
      };
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        cancelled = true;
        unsubscribe();
        window.clearInterval(interval);
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, []);

    const [showLeaveModal, setShowLeaveModal] = useState(false);
    const [pendingNavId, setPendingNavId] = useState<string | null>(null);
    const [pendingNavLabel, setPendingNavLabel] = useState<string>("");
    const [pendingPageTitle, setPendingPageTitle] = useState<string>("");
    const [isSidebarUserMenuOpen, setIsSidebarUserMenuOpen] = useState(false);
    const [isSidebarLogoutModalOpen, setIsSidebarLogoutModalOpen] = useState(false);
    const [isSidebarLogoutLoading, setIsSidebarLogoutLoading] = useState(false);

    // Backend navigation is the visibility authority; local RBAC is only a temporary
    // availability fallback while its read-only navigation request is unavailable.
    const qualityNav = useMemo(
      () => {
        const shown = authorizedNavigationIds
          ? filterNavByServerDecision(QUALITY_NAV_CONFIG, authorizedNavigationIds)
          : filterNavByPermissions(QUALITY_NAV_CONFIG, user?.permissions ?? []);
        return keepSectionDividers(QUALITY_NAV_CONFIG, shown);
      },
      [user?.permissions, authorizedNavigationIds, getCatalogLanguage()],
    );

    // Only the labels change with the language: ids, paths and permissions stay exactly as the server decided.
    const localizedQualityNav = useMemo(() => localizeNavItems(qualityNav, tLabel), [qualityNav, tLabel]);

    // Starred entries still open to this user, in the order they were starred; one the user lost access to is left out.
    const favoriteItems = useMemo(() => favoriteTree(localizedQualityNav, new Set(favorites.ids)), [localizedQualityNav, favorites.ids]);
    const isSidebarSearching = !isCollapsed && Boolean(menuSearch.trim());
    const menuSource = isCollapsed || sidebarTab === "all" ? localizedQualityNav : favoriteItems;
    const menuSourceIndex = useMemo(() => indexNavigation(menuSource), [menuSource]);
    const visibleMenuItems = useMemo(
      () => isSidebarSearching ? filterSidebarTree(menuSource, menuSearch) : menuSource,
      [menuSource, menuSearch, isSidebarSearching],
    );
    useEffect(() => {
      if (isSidebarSearching && scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }, [menuSearch, sidebarTab, isSidebarSearching]);
    const favoriteCount = useMemo(() => {
      const index = indexNavigation(localizedQualityNav);
      return favorites.ids.filter((id) => index.has(id)).length;
    }, [localizedQualityNav, favorites.ids]);
    const sidebarTabs = useMemo<readonly TabItem[]>(
      () => [
        { id: "all", label: t("shell.allItems", "All Items") },
        { id: "favorites", label: t("shell.favourites", "Favourite"), count: favoriteCount },
      ],
      [favoriteCount, t],
    );
    const languageTabs = useMemo<readonly TabItem[]>(
      () => LANGUAGE_OPTIONS.map((option) => ({ id: option.value, label: option.label, icon: LANGUAGE_FLAG_ICONS[option.value] })),
      [],
    );

    const [hoverMenu, setHoverMenu] = useState<HoverMenuState>({
      isOpen: false,
      item: null,
      position: { top: 0, left: 0, showAbove: false },
      expandedSubItems: [],
    });
    // The flyout's real height changes when a sub-group is expanded inside it, so its position is re-fitted to the
    // viewport from the measured height (not from an estimate) every time its size or the window changes.
    const hoverMenuRef = useRef<HTMLDivElement | null>(null);
    const [hoverMenuTop, setHoverMenuTop] = useState<number | null>(null);
    useLayoutEffect(() => {
      if (!hoverMenu.isOpen) {
        setHoverMenuTop(null);
        return;
      }
      const element = hoverMenuRef.current;
      if (!element) return;
      const fit = () => {
        const height = element.offsetHeight;
        const wanted = (hoverMenu.position.showAbove
          ? hoverMenu.position.top - height
          : hoverMenu.position.top) - window.scrollY;
        const top = Math.max(
          SAFE_PADDING,
          Math.min(wanted, window.innerHeight - height - SAFE_PADDING),
        );
        setHoverMenuTop((previous) => (previous === top ? previous : top));
      };
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(element);
      window.addEventListener("resize", fit);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", fit);
      };
    }, [hoverMenu.isOpen, hoverMenu.item?.id, hoverMenu.position.top, hoverMenu.position.showAbove]);
    const [tooltip, setTooltip] = useState<TooltipState>({
      isVisible: false,
      label: "",
      position: { top: 0, left: 0 },
    });

    // Width the user chose by dragging the edge (desktop and tablet only; the phone menu has a fixed width).
    const { width: chosenWidth, commit: commitChosenWidth, reset: resetChosenWidth } = useSidebarWidth();
    const asideRef = useRef<HTMLElement | null>(null);
    const [isResizing, setIsResizing] = useState(false);
    const expandedWidth = isWideScreen ? chosenWidth : MOBILE_SIDEBAR_WIDTH;
    /** Live width while dragging: written straight to the element, no React render per pointer move. */
    const applyLiveWidth = useCallback((value: number) => {
      asideRef.current?.style.setProperty("--sidebar-w", `${value}px`);
    }, []);

    // The module whose icon was pressed; until then, and again after every move, the one of the current screen.
    const [pressedModuleId, setPressedModuleId] = useState<string | null>(null);
    useEffect(() => setPressedModuleId(null), [activeId, location.pathname]);
    const railModule = useMemo(
      () => localizedQualityNav.find((item) => item.id === pressedModuleId)
        ?? localizedQualityNav.find((item) => containsCurrent(item, activeId, location.pathname))
        ?? moduleOfAddress(localizedQualityNav, location.pathname)
        // a page of no section: the module of the Dashboard
        ?? localizedQualityNav.find((item) => containsCurrent(item, "dashboard", ""))
        ?? localizedQualityNav[0],
      [localizedQualityNav, pressedModuleId, activeId, location.pathname],
    );

    // Which way the list moves in: by the order of the icons, the favourites being the first of them.
    const [paneShift, setPaneShift] = useState(0);
    const showPane = (to: number) => {
      const from = sidebarTab === "favorites" ? -1 : localizedQualityNav.findIndex((item) => item.id === railModule?.id);
      setPaneShift(Math.sign(to - from));
      scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: "instant" });
    };

    const currentScreenLabel = useMemo(() => {
      const item = findNodeByPath(NAV_CONFIG, location.pathname);
      return item?.label || "";
    }, [location.pathname]);

    /** Lấy title hiện tại của trang: ưu tiên h1 trong main, rồi document.title, cuối cùng nav label. */
    const getCurrentPageTitle = useCallback(() => {
      const h1 = document.querySelector("main h1");
      const fromH1 = h1?.textContent?.trim();
      const fromDoc =
        typeof document !== "undefined" ? document.title?.trim() : "";
      return fromH1 || fromDoc || currentScreenLabel || "";
    }, [currentScreenLabel]);

    useEffect(() => {
      if (!showSidebarUserProfile) {
        setIsSidebarUserMenuOpen(false);
      }
    }, [showSidebarUserProfile]);

    const handleSidebarProfileClick = useCallback(() => {
      setIsSidebarUserMenuOpen(false);
      navigate(ROUTES.PROFILE);
      onClose();
    }, [navigate, onClose]);

    const handleSidebarConfirmLogout = useCallback(async () => {
      setIsSidebarLogoutLoading(true);
      try {
        await logout();
      } finally {
        setIsSidebarLogoutLoading(false);
        setIsSidebarLogoutModalOpen(false);
        setIsSidebarUserMenuOpen(false);
        navigate(ROUTES.LOGIN);
        onClose();
      }
    }, [logout, navigate, onClose]);

    // Auto-expand parent items when activeId changes, then keep the active row visible.
    useEffect(() => {
      const parentIds = findParentIds(NAV_CONFIG, activeId);
      if (parentIds.length > 0) {
        setPaneClosedItems((prev) => prev.filter((id) => !parentIds.includes(id)));
        setExpandedItems((prev) =>
          Array.from(new Set([...prev, ...parentIds])),
        );
      }
      const frame = requestAnimationFrame(() => {
        const activeRow = scrollContainerRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
        if (typeof activeRow?.scrollIntoView === "function") activeRow.scrollIntoView({ block: 'nearest' });
      });
      return () => cancelAnimationFrame(frame);
    }, [activeId]);

    const isMobileViewport = useMediaQuery("(max-width: 767px)");
    const mobileFocusReturnRef = useRef<HTMLElement | null>(null);
    const mobileWasOpenRef = useRef(false);

    // A closed off-canvas menu is not there for the keyboard or a screen reader either.
    useEffect(() => {
      const aside = asideRef.current;
      if (!aside) return;
      (aside as HTMLElement & { inert: boolean }).inert = isMobileViewport && !isMobileOpen;
    }, [isMobileViewport, isMobileOpen]);

    useEffect(() => {
      if (!isMobileViewport) return;
      if (isMobileOpen && !mobileWasOpenRef.current) {
        mobileFocusReturnRef.current = document.activeElement as HTMLElement | null;
        requestAnimationFrame(() => {
          asideRef.current?.querySelector<HTMLElement>('[data-sidebar-close]')?.focus();
        });
      } else if (!isMobileOpen && mobileWasOpenRef.current) {
        mobileFocusReturnRef.current?.focus();
      }
      mobileWasOpenRef.current = isMobileOpen;
    }, [isMobileViewport, isMobileOpen]);

    useEffect(() => {
      if (!isMobileOpen || !isMobileViewport) return;
      const handleEscape = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      };
      document.addEventListener("keydown", handleEscape);
      return () => document.removeEventListener("keydown", handleEscape);
    }, [isMobileViewport, isMobileOpen, onClose]);

    // Lock body scroll when mobile sidebar is open
    useEffect(() => {
      if (isMobileOpen) {
        // Save current scroll position
        const scrollY = window.scrollY;
        document.body.style.position = "fixed";
        document.body.style.top = `-${scrollY}px`;
        document.body.style.width = "100%";
        document.body.style.overflow = "hidden";
      } else {
        // Restore scroll position
        const scrollY = document.body.style.top;
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        if (scrollY) {
          window.scrollTo({ top: parseInt(scrollY || "0") * -1, behavior: "instant" });
        }
      }

      // Cleanup on unmount
      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
      };
    }, [isMobileOpen]);

    // Calculate menu position to prevent viewport overflow
    const calculateMenuPosition = useCallback((rect: DOMRect) => {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      // Menu dimensions
      const menuWidth = MENU_WIDTH;
      const menuMaxHeight = MAX_MENU_HEIGHT;
      const safeMargin = SAFE_PADDING;

      // Check available space around the button
      const spaceBelow = viewportHeight - rect.bottom;
      const spaceAbove = rect.top;
      const spaceRight = viewportWidth - rect.right;
      const spaceLeft = rect.left;

      // Determine if menu should show above based on available space
      const shouldShowAbove =
        spaceBelow < menuMaxHeight && spaceAbove > spaceBelow;

      // Horizontal positioning - always to the right of sidebar with gap
      let left: number;
      if (spaceRight >= menuWidth + MENU_GAP) {
        // Show on right side (default)
        left = rect.right + MENU_GAP + window.scrollX;
      } else if (spaceLeft >= menuWidth + MENU_GAP) {
        // Show on left side if no space on right
        left = rect.left - menuWidth - MENU_GAP + window.scrollX;
      } else {
        // Center in viewport if no space on either side
        left = Math.max(
          safeMargin + window.scrollX,
          (viewportWidth - menuWidth) / 2 + window.scrollX,
        );
      }

      // Ensure menu doesn't overflow horizontally
      if (left + menuWidth > viewportWidth + window.scrollX - safeMargin) {
        left = viewportWidth - menuWidth - safeMargin + window.scrollX;
      }
      if (left < safeMargin + window.scrollX) {
        left = safeMargin + window.scrollX;
      }

      // Vertical positioning - align with button center, adjust if needed
      let top: number;

      if (shouldShowAbove) {
        // When showing above, position so bottom of menu aligns near bottom of button
        top = rect.bottom + window.scrollY + safeMargin;
      } else {
        // When showing below, align menu top with button top
        top = rect.top + window.scrollY;
      }

      // Ensure menu stays within viewport bounds
      const menuEstimatedHeight = Math.min(
        menuMaxHeight,
        viewportHeight - 2 * safeMargin,
      );

      if (shouldShowAbove) {
        // For showAbove mode, ensure there's enough space above
        const menuBottom = top;
        const menuTop = menuBottom - menuEstimatedHeight;

        if (menuTop < window.scrollY + safeMargin) {
          // Not enough space above, adjust to fit
          top = window.scrollY + safeMargin + menuEstimatedHeight;
        }
      } else {
        // For normal mode, ensure menu doesn't overflow bottom
        const menuBottom = top + menuEstimatedHeight;

        if (menuBottom > viewportHeight + window.scrollY - safeMargin) {
          // Adjust to fit within viewport
          top = Math.max(
            window.scrollY + safeMargin,
            viewportHeight + window.scrollY - menuEstimatedHeight - safeMargin,
          );
        }
      }

      return { top, left, showAbove: shouldShowAbove };
    }, []);

    // Handle click on menu item (collapsed mode)
    const handleMenuItemClick = useCallback(
      (item: NavItem, event: React.MouseEvent<HTMLButtonElement>) => {
        if (!sidebarCollapsed || !item.children?.length) return;

        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        const position = calculateMenuPosition(rect);

        setHoverMenu((prev) => {
          // Toggle: close if same item, open if different
          if (prev.isOpen && prev.item?.id === item.id) {
            return { ...prev, isOpen: false };
          }
          return {
            isOpen: true,
            item,
            position,
            expandedSubItems: [],
          };
        });
      },
      [sidebarCollapsed, calculateMenuPosition],
    );

    // Memoized item click handler
    const handleItemClick = useCallback(
      (item: NavItem) => {
        if (item.children && !isCollapsed) {
          (twoLevel ? setPaneClosedItems : setExpandedItems)((prev) =>
            prev.includes(item.id)
              ? prev.filter((i) => i !== item.id)
              : [...prev, item.id],
          );
          return;
        }

        const currentPath = location.pathname;
        const targetPath = item.path
          ? item.path.startsWith("/")
            ? item.path
            : `/${item.path}`
          : null;

        // If no path or same path, just navigate normally
        if (!targetPath || targetPath === currentPath || opensInNewTab(item)) {
          onNavigate(item.id);
          onClose();
          return;
        }

        // Heuristic: warn when leaving transactional screens (review/new/edit/approval/etc.)
        const shouldWarn = isTransactionalRoute(currentPath) || hasUnsavedScreen();

        if (shouldWarn) {
          setPendingNavId(item.id);
          setPendingNavLabel(item.label);
          setPendingPageTitle(getCurrentPageTitle());
          setShowLeaveModal(true);
          return;
        }

        onNavigate(item.id);
        onClose();
      },
      [isCollapsed, twoLevel, location.pathname, onNavigate, opensInNewTab, onClose, getCurrentPageTitle, setPendingNavId, setPendingNavLabel, setPendingPageTitle, setShowLeaveModal],
    );

    // Handle tooltip show
    const handleTooltipShow = useCallback(
      (label: string, event: React.MouseEvent<HTMLButtonElement>) => {
        if (!isCollapsed) return;

        const rect = event.currentTarget.getBoundingClientRect();
        setTooltip({
          isVisible: true,
          label,
          position: {
            top: rect.top + rect.height / 2,
            left: rect.right + 8,
          },
        });
      },
      [isCollapsed],
    );

    // Handle tooltip hide
    const handleTooltipHide = useCallback(() => {
      setTooltip((prev) => ({ ...prev, isVisible: false }));
    }, []);

    // Memoized menu item renderer
    const renderMenuItem = useCallback(
      // `flat`: the entries listed beside the icon column, which have no parent above them to hang from.
      // `parentCentre`: where the centre of the parent's icon or dot lies, measured in the parent's row; the guide line hangs from it.
      (item: NavItem, level: number = 0, index: number = 0, flat: boolean = false, parentCentre: number = 0) => {
        const hasChildren = Boolean(item.children?.length);
        const starred = favorites.isFavorite(item.id);
        // Collapsed, only the icon is left: the top-level entry that holds the current screen gets a filled tile.
        const collapsedCurrent = isCollapsed && level === 0 && containsCurrent(item, activeId, location.pathname);
        const isExpanded = isSidebarSearching ? !searchCollapsedItems.includes(item.id)
          : twoLevel ? !paneClosedItems.includes(item.id) : expandedItems.includes(item.id);
        const isActive = activeId === item.id || item.path === location.pathname;
        const badge = badgeOf(item, isExpanded);
        const rawIcon = item.icon;
        const Icon = typeof rawIcon === "string" ? ICON_MAP[rawIcon] : rawIcon;
        const submenuId = `sidebar-submenu-${item.id}`;
        // Nested items sit beside the guide rail: the highlight starts just right of it, stops short of the
        // sidebar edge and has its own padding, so it reads as a pill rather than a full-width bar.
        const railCentre = parentCentre - LIST_INDENT;
        const nestedMarginLeft = flat ? ROW_MARGIN : railCentre + NESTED_RAIL_GAP;
        const paddingLeft = isCollapsed
          ? 0
          : level === 0
            ? BASE_PADDING
            : NESTED_PADDING;
        const markerCentre = (level === 0 ? ROW_MARGIN : nestedMarginLeft) + paddingLeft + HALF_MARKER;

        return (
          <React.Fragment key={item.id}>
            {/* Divider before item if specified */}
            {level === 0 && item.showDividerBefore && (
              <div className={cn("my-0.5 border-t border-slate-200 md:my-1", isCollapsed ? "mx-3" : "mx-3 md:mx-4")} />
            )}
            <div key={item.id} className="w-full relative group/navitem">
              {!isCollapsed && !flat && level > 0 && (
                <div
                  className="absolute top-0 bottom-0 border-l border-slate-200 w-px z-0"
                  style={{ left: `${railCentre - 0.5}px` }}
                />
              )}
              <div className="relative group/row">
              <button
                type="button"
                onClick={(e) => {
                  if (isSidebarSearching && hasChildren) {
                    setSearchCollapsedItems((previous) => previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id]);
                  } else if (isCollapsed && hasChildren) {
                    handleMenuItemClick(item, e);
                  } else {
                    handleItemClick(item);
                  }
                }}
                onMouseEnter={(e) =>
                  level === 0 && handleTooltipShow(item.label, e)
                }
                onMouseLeave={handleTooltipHide}
                aria-expanded={hasChildren ? isExpanded : undefined}
                aria-controls={hasChildren && !isCollapsed ? submenuId : undefined}
                aria-current={!hasChildren && isActive ? "page" : undefined}
                aria-haspopup={isCollapsed && hasChildren ? "menu" : undefined}
                className={cn(
                  "w-full flex items-center group relative overflow-visible z-10 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/20",
                  isCollapsed ? (level === 0 ? "h-11 md:h-11" : "h-10") : level === 0 ? "min-h-11 py-1" : "min-h-10 py-1 mr-2",
                  // Right padding: touch screens keep a 40px slot for the always-visible star; with a
                  // mouse the star only appears on hover (over the end of the name), so the name gets the room.
                  isCollapsed ? "justify-center px-0" : "justify-start pr-10 [@media(hover:hover)]:pr-3.5",
                  isActive
                    ? "text-emerald-700"
                    : "text-slate-600 hover:text-slate-900 active:bg-slate-100",
                  !isCollapsed && level === 0 && "mx-2",
                )}
                style={{
                  paddingLeft: isCollapsed ? 0 : `${paddingLeft}px`,
                  ...(!isCollapsed && level > 0 ? { marginLeft: `${nestedMarginLeft}px`, width: `calc(100% - ${nestedMarginLeft + 8}px)` } : null),
                }}
              >
                {/* Sliding active background indicator */}
                {collapsedCurrent && (
                  <motion.div
                    layoutId="activeNavCollapsedTile"
                    data-testid="collapsed-active-tile"
                    aria-hidden="true"
                    className="absolute inset-0 z-0 m-auto h-10 w-10 rounded-xl bg-emerald-100"
                    transition={{ type: "tween", duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
                {isActive && !isCollapsed && (
                  <motion.div
                    layoutId="activeNavIndicator"
                    className={cn(
                      "absolute inset-0 z-0",
                      level === 0 ? "rounded-lg" : "rounded-xl",
                      level === 0
                        ? "bg-emerald-50/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_1px_2px_rgba(16,185,129,0.05),0_0_12px_rgba(16,185,129,0.08)]"
                        : "bg-emerald-50",
                    )}
                    transition={{ type: "tween", duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}

                {/* Active left border indicator (root items only) */}
                {level === 0 && isActive && !isCollapsed && (
                  <motion.div
                    layoutId="activeNavBorder"
                    className="absolute left-0 top-0 bottom-0 w-0.5 bg-emerald-600 rounded-r-full z-10"
                    transition={{ type: "tween", duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}

                {/* Icon or inherited bullet */}
                <div
                  className={cn(
                    "flex items-center justify-center relative z-10 shrink-0",
                    isCollapsed ? "w-full" : "w-5",
                  )}
                >
                  {isCollapsed && level === 0 && (badgeOf(item, false) ?? 0) > 0 && (
                    <span data-testid={`waiting-dot-${item.id}`} className="pointer-events-none absolute left-1/2 top-0 z-10 ml-1.5 -mt-1 flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75 motion-reduce:hidden" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white" />
                      <span className="sr-only">{tr("Work is waiting")}</span>
                    </span>
                  )}
                  {Icon && (
                    <motion.div
                      animate={isActive ? { scale: [1, 1.12, 1] } : {}}
                      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <Icon
                        className={cn(
                          "h-5 w-5 transition-colors duration-200",
                          collapsedCurrent
                            ? "text-emerald-700"
                            : isActive
                            ? "text-emerald-700"
                            : item.iconColor
                              ? `${item.iconColor} group-hover:opacity-80`
                              : "text-slate-500 group-hover:text-slate-900",
                        )}
                      />
                    </motion.div>
                  )}
                  {!Icon && level > 0 && !isCollapsed && (
                    <IconPointFilled
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 transition-colors duration-200",
                        isActive ? "text-emerald-600" : "text-slate-300 group-hover:text-slate-900",
                      )}
                    />
                  )}
                </div>

                {/* Label */}
                <div
                  className={cn(
                    "overflow-hidden flex-1 relative z-10",
                    isCollapsed
                      ? "max-w-0 opacity-0 ml-0 transition-all duration-300 ease-in"
                      : "opacity-100 ml-2 transition-all duration-500 ease-out delay-150",
                  )}
                  style={{
                    willChange: isCollapsed ? "auto" : "opacity, max-width",
                  }}
                >
                  <span
                    className={cn(
                      "flex items-center w-full text-left leading-tight",
                      isCollapsed && "whitespace-nowrap",
                      // the name stops before the column of the counts
                      !isCollapsed && !twoLevel && (badge ?? 0) > 0 && ((level === 0 ? (hasChildren ? "pr-[92px]" : "pr-[116px]") : hasChildren ? "pr-[76px]" : "pr-[100px]")),
                      "overflow-hidden",
                      "text-sm",
                      isActive
                        ? "font-semibold text-emerald-700"
                        : level >= 2
                          ? "font-normal text-slate-500 group-hover:text-slate-800"
                          : "font-medium",
                    )}
                  >
                    {/* the panel of two levels is too narrow for a column of counts: the whole name, then the number */}
                    {twoLevel ? (
                      <span className="min-w-0 break-words">{item.label}<NavCountBadge value={badge} className={COUNT_BADGE} /></span>
                    ) : <TruncatedLabel label={item.label} wrap={!isCollapsed} />}
                  </span>
                </div>

                {/* The counts of every entry stand in one column, left-aligned, just left of the favourite star: every row ends at the same right edge, whatever its level.
                    It stays while the row is hovered: the star has its own place beside it. */}
                {!isCollapsed && !twoLevel && (
                  <span data-testid={`nav-count-${item.id}`} className={cn("pointer-events-none absolute top-1/2 z-10 flex w-[34px] -translate-y-1/2 justify-start",
                    // a top row is pushed out by its own margin, so it takes that much more from the right
                    level === 0 ? "right-[86px]" : "right-[70px]")}>
                    <NavCountBadge value={badge} className={cn(COUNT_BADGE, "ml-0")} />
                  </span>
                )}

                {/* Chevron or Star icon */}
                {hasChildren && !isCollapsed && (
                  <div
                    className="ml-auto rounded-lg flex items-center justify-center h-6 w-6 relative z-10 pointer-events-none"
                    aria-hidden="true"
                  >
                    <motion.div
                      animate={{ rotate: isExpanded ? 90 : 0 }}
                      transition={sidebarExpandTransition}
                      style={{ display: "flex", originX: "50%", originY: "50%" }}
                    >
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </motion.div>
                  </div>
                )}

              </button>

              {!isCollapsed && (
                <FavouriteStar
                  starred={starred}
                  onToggle={() => favorites.toggle(branchIds(menuSourceIndex.get(item.id) ?? item))}
                  ariaLabel={starred
                    ? language === "vi" ? `Bỏ ${item.label} khỏi yêu thích` : `Remove ${item.label} from favourites`
                    : language === "vi" ? `Thêm ${item.label} vào yêu thích` : `Add ${item.label} to favourites`}
                  title={hasChildren ? (starred ? t("shell.removeWithChildren", "Remove with everything beneath it") : t("shell.addWithChildren", "Add with everything beneath it")) : starred ? t("shell.removeFavourite", "Remove from favourites") : t("shell.addFavourite", "Add to favourites")}
                  className={cn(
                    "absolute top-1/2 z-20 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md transition-[color,opacity]",
                    "outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                    starred ? "text-amber-500" : "text-slate-300 hover:text-amber-500",
                    level === 0 ? "right-2.5" : "right-2",
                    // Mouse: the bare star appears when the row is hovered or focused (a starred row keeps its
                    // star). On a parent row it sits just left of the chevron. Touch screens always show it.
                    !starred && "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100",
                    hasChildren && (level === 0 ? "[@media(hover:hover)]:right-12" : "[@media(hover:hover)]:right-[46px]"),
                  )}
                />
              )}
              </div>

              {/* Expanded children (only in expanded sidebar) */}
              <AnimatePresence initial={false}>
                {hasChildren && !isCollapsed && isExpanded && (
                  <motion.div
                    id={submenuId}
                    key={`submenu-${item.id}`}
                    initial={isSidebarSearching ? false : { height: 0, opacity: 0, y: -4 }}
                    animate={{ height: "auto", opacity: 1, y: 0 }}
                    exit={{ height: 0, opacity: 0, y: -4 }}
                    transition={{
                      height: isSidebarSearching ? { duration: 0 } : sidebarExpandTransition,
                      opacity: { duration: shouldReduceMotion || isSidebarSearching ? 0 : 0.24 },
                      y: isSidebarSearching ? { duration: 0 } : sidebarExpandTransition,
                    }}
                    className="overflow-hidden will-change-[height,opacity,transform]"
                  >
                    <div className="pl-2 py-1">
                      {item.children?.map((child, childIndex) =>
                        renderMenuItem(child, level + 1, childIndex, false, markerCentre),
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Divider after item if specified */}
            {level === 0 && item.showDividerAfter && (
              <div className={cn("my-0.5 border-t border-slate-200 md:my-1", isCollapsed ? "mx-3" : "mx-3 md:mx-4")} />
            )}
          </React.Fragment>
        );
      },
      [
        expandedItems,
        paneClosedItems,
        isSidebarSearching,
        searchCollapsedItems,
        menuSourceIndex,
        activeId,
        isCollapsed,
        handleItemClick,
        handleMenuItemClick,
        handleTooltipShow,
        handleTooltipHide,
        hoverMenu.isOpen,
        hoverMenu.item,
        setHoverMenu,
        onNavigate,
        onClose,
        badgeOf,
        favorites,
        location.pathname,
        twoLevel,
      ],
    );

    // Close collapsed flyout with Escape for keyboard users
    useEffect(() => {
      if (!hoverMenu.isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setHoverMenu((prev) => ({ ...prev, isOpen: false }));
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => document.removeEventListener("keydown", onKeyDown);
    }, [hoverMenu.isOpen]);

    // Tooltip portal component
    const TooltipPortal = () => {
      if (!tooltip.isVisible || !isCollapsed) return null;

      return createPortal(
        <div
          className="fixed z-[60] px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg whitespace-nowrap pointer-events-none shadow-lg"
          style={{
            top: `${tooltip.position.top}px`,
            left: `${tooltip.position.left}px`,
            transform: "translateY(-50%)",
          }}
        >
          {tooltip.label}
          <div className="absolute right-full top-1/2 -translate-y-1/2 border-[6px] border-transparent border-r-slate-900" />
        </div>,
        document.body,
      );
    };

    // Handle hover menu sub-item click
    const handleSubItemClick = useCallback(
      (item: NavItem, hasChildren: boolean) => {
        if (hasChildren) {
          setHoverMenu((prev) => ({
            ...prev,
            expandedSubItems: prev.expandedSubItems.includes(item.id)
              ? prev.expandedSubItems.filter((id) => id !== item.id)
              : [...prev.expandedSubItems, item.id],
          }));
          return;
        }

        const currentPath = location.pathname;
        const targetPath = item.path
          ? item.path.startsWith("/")
            ? item.path
            : `/${item.path}`
          : null;

        if (!targetPath || targetPath === currentPath || opensInNewTab(item)) {
          onNavigate(item.id);
          setHoverMenu((prev) => ({ ...prev, isOpen: false }));
          onClose();
          return;
        }

        if (isTransactionalRoute(currentPath) || hasUnsavedScreen()) {
          setPendingNavId(item.id);
          setPendingNavLabel(item.label);
          setPendingPageTitle(getCurrentPageTitle());
          setShowLeaveModal(true);
          setHoverMenu((prev) => ({ ...prev, isOpen: false }));
          return;
        }

        onNavigate(item.id);
        setHoverMenu((prev) => ({ ...prev, isOpen: false }));
        onClose();
      },
      [onNavigate, opensInNewTab, onClose, location.pathname, getCurrentPageTitle, isCollapsed, setPendingNavId, setPendingNavLabel, setPendingPageTitle, setShowLeaveModal],
    );

    // Render hover menu sub-item
    const renderHoverSubItem = useCallback(
      (item: NavItem, level: number = 1) => {
        const hasChildren = Boolean(item.children?.length);
        const starred = favorites.isFavorite(item.id);
        const isExpanded = hoverMenu.expandedSubItems.includes(item.id);
        const isActive = activeId === item.id;

        return (
          <div key={item.id} className="w-full">
            <div className="relative">
            <button
              type="button"
              onClick={() => handleSubItemClick(item, hasChildren)}
              aria-expanded={hasChildren ? isExpanded : undefined}
              aria-current={!hasChildren && isActive ? "page" : undefined}
              className={cn(
                "w-full flex items-center gap-2 pl-4 pr-11 py-2.5 text-sm transition-colors group",
                isActive
                  ? "text-emerald-700 bg-emerald-50 font-semibold"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
              )}
            >
              {level >= 2 && (
                <IconPointFilled
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 transition-colors duration-200",
                    isActive
                      ? "text-emerald-600"
                      : "text-slate-300 group-hover:text-slate-900",
                  )}
                />
              )}
              <span
                className={cn(
                  "flex min-w-0 items-center gap-1.5 flex-1 text-left break-words leading-tight",
                  level >= 2 ? "ml-0" : "ml-3",
                )}
              >
                <span className="min-w-0 break-words">
                  {item.label}
                  <NavCountBadge value={badgeOf(item, isExpanded)} className={COUNT_BADGE} />
                </span>
              </span>
              {hasChildren && (
                <div className="rounded-lg flex items-center justify-center h-6 w-6 shrink-0">
                  <motion.div
                    animate={{ rotate: isExpanded ? 90 : 0 }}
                    transition={springConfig}
                    style={{ display: "flex", originX: "50%", originY: "50%" }}
                  >
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </motion.div>
                </div>
              )}
            </button>
            <FavouriteStar
              starred={starred}
              onToggle={() => favorites.toggle(branchIds(item))}
              ariaLabel={starred
          ? language === "vi" ? `Bỏ ${item.label} khỏi yêu thích` : `Remove ${item.label} from favourites`
          : language === "vi" ? `Thêm ${item.label} vào yêu thích` : `Add ${item.label} to favourites`}
              title={hasChildren ? (starred ? t("shell.removeWithChildren", "Remove with everything beneath it") : t("shell.addWithChildren", "Add with everything beneath it")) : starred ? t("shell.removeFavourite", "Remove from favourites") : t("shell.addFavourite", "Add to favourites")}
              className={cn(
                "absolute right-2 top-1/2 z-20 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md transition-colors",
                "outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                starred ? "text-amber-500" : "text-slate-300 hover:text-amber-500",
              )}
            />
            </div>

            <AnimatePresence initial={false}>
              {hasChildren && isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0, y: -4 }}
                  animate={{ height: "auto", opacity: 1, y: 0 }}
                  exit={{ height: 0, opacity: 0, y: -4 }}
                  transition={{
                    height: sidebarExpandTransition,
                    opacity: { duration: shouldReduceMotion ? 0 : 0.24 },
                    y: sidebarExpandTransition,
                  }}
                  className="overflow-hidden bg-slate-50/50 will-change-[height,opacity,transform]"
                >
                  <div className="pl-3 py-1">
                    {item.children?.map((child) =>
                      renderHoverSubItem(child, level + 1),
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      },
      [hoverMenu.expandedSubItems, activeId, handleSubItemClick, badgeOf, shouldReduceMotion, sidebarExpandTransition, favorites, springConfig],
    );

    // Hover menu portal component
    const HoverMenuPortal = () => {
      if (!sidebarCollapsed) return null;

      return createPortal(
        <>
          {/* Invisible backdrop to detect outside clicks */}
          {hoverMenu.isOpen && hoverMenu.item && (
            <div
              className="fixed inset-0 z-40"
              onClick={() => setHoverMenu((prev) => ({ ...prev, isOpen: false }))}
              aria-hidden="true"
            />
          )}

          {/* Animated menu */}
          <AnimatePresence>
            {hoverMenu.isOpen && hoverMenu.item && (
              <div
                key="hover-menu"
                ref={hoverMenuRef}
                className="fixed z-50"
                style={{
                  top: `${hoverMenuTop ?? hoverMenu.position.top}px`,
                  left: `${hoverMenu.position.left}px`,
                  // Until the measured position is known, keep the old "open upwards" behaviour; afterwards the top
                  // already accounts for the real height.
                  transform: hoverMenuTop === null && hoverMenu.position.showAbove ? "translateY(-100%)" : undefined,
                }}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, x: -6 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.95, x: -6 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="min-w-[260px] max-w-[320px] bg-white/90 backdrop-blur-md rounded-xl border border-slate-200 shadow-2xl"
                  style={{
                    transformOrigin: hoverMenu.position.showAbove ? "left bottom" : "left top",
                    maxHeight: "calc(100vh - 32px)",
                    overflow: "hidden",
                  }}
                >
                  {/* Menu header */}
                  <div className="px-4 py-3 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-3">
                      {(() => {
                        const rawIcon = hoverMenu.item.icon;
                        const Icon = typeof rawIcon === "string" ? ICON_MAP[rawIcon] : rawIcon;
                        if (!Icon) return null;
                        return (
                          <Icon
                            className={cn(
                              "h-5 w-5",
                              hoverMenu.item.iconColor || "text-slate-600",
                            )}
                          />
                        );
                      })()}
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {hoverMenu.item.label}
                      </span>
                      <NavCountBadge
                        value={badgeOf(hoverMenu.item, false)}
                        className={cn(COUNT_BADGE, "ml-0 shrink-0")}
                      />
                    </div>
                  </div>

                  {/* Menu items */}
                  <div
                    className="py-1 overflow-y-auto"
                    style={{ maxHeight: "calc(100vh - 120px)", scrollbarWidth: "none" }}
                  >
                    {hoverMenu.item.children?.map((child) =>
                      renderHoverSubItem(child),
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </>,
        document.body,
      );
    };

    // Desktop collapse toggle aligned on the right vertical divider. With two levels it hangs on the sidebar itself, so it glides with the edge while the list is clipped.
    const collapseToggle = (
            <div className="hidden md:block absolute inset-y-0 right-0 pointer-events-none">
              <div className="absolute inset-y-0 right-0 bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={onToggleSidebar}
                className={cn(
                  "absolute top-1/2 right-0 z-10 -translate-y-1/2 translate-x-1/2 pointer-events-auto",
                  "relative flex h-6 w-6 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white",
                  "text-slate-600 hover:text-slate-900 hover:border-slate-400 hover:bg-slate-50",
                  "transition-colors duration-200",
                )}
                aria-label={sidebarCollapsed ? tr("Expand sidebar") : tr("Collapse sidebar")}
                title={sidebarCollapsed ? tr("Expand sidebar") : tr("Collapse sidebar")}
              >
                <motion.div
                  className="absolute will-change-transform"
                  animate={{
                    opacity: sidebarCollapsed ? 1 : 0,
                    rotate: sidebarCollapsed ? 0 : -90,
                    scale: sidebarCollapsed ? 1 : 0.86,
                  }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.52, ease: [0.22, 1, 0.36, 1] }
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </motion.div>
                <motion.div
                  className="absolute will-change-transform"
                  animate={{
                    opacity: sidebarCollapsed ? 0 : 1,
                    rotate: sidebarCollapsed ? 90 : 0,
                    scale: sidebarCollapsed ? 0.86 : 1,
                  }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.52, ease: [0.22, 1, 0.36, 1] }
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </motion.div>
              </button>
            </div>
    );

    /** The language and the signed-in person, at the foot of the list or, with only the icon column left, at its foot. */
    const renderFooter = (compact: boolean) => (
      <>
          {/* The interface language is part of the shell, so it sits in the sidebar on every screen. */}
          <div className={cn("shrink-0 border-t border-slate-200 bg-white", compact ? "px-2 py-2" : "px-3 py-2")}>
            {compact ? (
              <button
                type="button"
                onClick={() => void setLanguage(language === "vi" ? "en" : "vi")}
                title={t("shell.language", "Language")}
                aria-label={`${t("shell.language", "Language")}: ${language === "vi" ? "Tiếng Việt" : "English"}`}
                className={cn(
                  "flex h-9 w-full items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                )}
              >
                {(() => {
                  const Flag = LANGUAGE_FLAG_ICONS[language];
                  return Flag ? <Flag className="h-4" /> : (language === "vi" ? "VI" : "EN");
                })()}
              </button>
            ) : (
              <TabNav
                tabs={languageTabs}
                activeTab={language}
                onChange={(id) => void setLanguage(id as ApplicationLanguage)}
                variant="pill"
                fullWidth
                collapseLabels
                ariaLabel={t("shell.language", "Language")}
                tabIdPrefix="sidebar-language"
              />
            )}
          </div>

          {showSidebarUserProfile && user && (
            <div
              className={cn(
                "relative shrink-0 border-t border-slate-200 bg-white p-2 md:p-3",
                compact && "p-2",
              )}
              style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))" }}
            >
              <AnimatePresence initial={false}>
                {isSidebarUserMenuOpen && compact === sidebarCollapsed && (
                  <motion.div
                    key="sidebar-user-menu"
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 8 }}
                    transition={shouldReduceMotion ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.24 }}
                    className={cn(
                      "absolute z-50 overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xl backdrop-blur-md",
                      compact ? "bottom-2 left-full ml-2 w-64" : "bottom-full inset-x-2 mb-2",
                    )}
                  >
                    <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-2.5">
                      <p className="truncate text-sm font-semibold text-slate-900">{user.username || "-"} - {user.employeeCode || "-"}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">{user.email || ""}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSidebarProfileClick}
                      className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      <IconUser className="h-4 w-4 shrink-0" />
                      <span>{t("shell.personalInfo", "Personal Information")}</span>
                    </button>
                    <div className="border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSidebarUserMenuOpen(false);
                          setIsSidebarLogoutModalOpen(true);
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-red-600 transition-colors hover:bg-red-50"
                      >
                        <IconLogout className="h-4 w-4 shrink-0" />
                        <span>{t("shell.signOut", "Sign Out")}</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => setIsSidebarUserMenuOpen((previous) => !previous)}
                className={cn(
                  "flex w-full items-center rounded-lg text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                  compact ? "justify-center p-1.5" : "gap-2.5 p-2",
                )}
                title={compact ? t("shell.personalInfo", "Personal Information") : undefined}
                aria-label={t("shell.openUserMenu", "Open user menu")}
                aria-expanded={isSidebarUserMenuOpen}
                aria-haspopup="menu"
              >
                <Avatar
                  name={user.fullName || user.username || t("shell.user", "User")}
                  src={user.avatar}
                  tone="brand"
                  className="h-9 w-9"
                />
                {!compact && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-700">{user.fullName || user.username || t("shell.user", "User")}</span>
                    <span className="block truncate text-xs text-slate-500">{user.position || "—"}</span>
                  </span>
                )}
              </button>
            </div>
          )}
      </>
    );

    return (
      <>
        {/* Tooltip Portal */}
        {TooltipPortal()}

        {/* Hover Menu Portal */}
        {HoverMenuPortal()}

        {/* Mobile Overlay Backdrop - Only show on mobile (<768px) */}
        <AnimatePresence>
          {isMobileOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-md z-40 md:hidden"
              onClick={onClose}
              aria-hidden="true"
              style={{
                WebkitTapHighlightColor: "transparent",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
              }}
            />
          )}
        </AnimatePresence>

        {/* Keep the user-menu backdrop in the layout's stacking context. A body
            portal would sit above the entire fixed layout, including the menu. */}
        {showSidebarUserProfile && user && isSidebarUserMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-transparent"
            onClick={() => setIsSidebarUserMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <motion.aside
          ref={asideRef}
          role={isMobileOpen && isMobileViewport ? "dialog" : undefined}
          aria-modal={isMobileOpen && isMobileViewport ? true : undefined}
          aria-label={isMobileOpen && isMobileViewport ? tr("Main menu") : undefined}
          aria-hidden={isMobileViewport && !isMobileOpen ? true : undefined}
          className={cn(
            "bg-white border-r border-slate-200 flex sidebar-mobile",
            twoLevel ? "flex-row" : "flex-col",
            "fixed top-0 left-0 bottom-0 z-50",
            "md:sticky md:top-0 md:z-50 md:h-screen",

            sidebarCollapsed
              ? "w-16 md:w-20"
              : "w-[320px] max-w-[92vw]",

            "md:translate-x-0",
            isMobileOpen
              ? "translate-x-0"
              : "-translate-x-full md:translate-x-0",
            // While the edge is dragged nothing inside may react to the pointer (hover chips, tooltips) or get selected.
            isResizing && "select-none [&>*:not([role=separator])]:pointer-events-none",
          )}
          style={{
            // The width comes from a CSS variable, so dragging the edge can change it without re-rendering
            // the menu on every pointer move. It eases only when collapsing/expanding, never while dragging.
            "--sidebar-w": `${expandedWidth}px`,
            width: sidebarCollapsed ? APP_SIDEBAR_COLLAPSED_WIDTH : "var(--sidebar-w)",
            // Mobile and narrow screens use the translate-x classes above. Keep
            // their off-canvas motion aligned with the desktop width animation.
            transition: shouldReduceMotion || isResizing ? "none" : "transform 560ms cubic-bezier(0.22, 1, 0.36, 1), width 560ms cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform, width",
            // Safe area for notch/Dynamic Island (top) and landscape edges
            // Bottom is NOT set here - handled by nav container padding for proper scroll
            paddingTop: "env(safe-area-inset-top, 0px)",
            paddingLeft: "env(safe-area-inset-left, 0px)",
            // Use dvh for iOS Safari
            height: "100dvh",
            minHeight: "100vh",
          } as React.CSSProperties}
        >
          {twoLevel && (
            <SidebarRail
              items={localizedQualityNav}
              logo={<SidebarLoginLogo className="h-full w-full object-contain" variant="collapsedSidebar" />}
              icons={ICON_MAP}
              selectedId={sidebarTab === "all" || railOnly ? railModule?.id ?? null : null}
              favouritesLabel={t("shell.favourites", "Favourite")}
              favouritesOpen={sidebarTab === "favorites" && !railOnly}
              collapsed={railOnly}
              footer={railOnly ? renderFooter(true) : null}
              onFavourites={() => { if (railOnly) onToggleSidebar(); showPane(-1); setSidebarTab("favorites"); setMenuSearch(""); }}
              onSelect={(item, event) => {
                // only the icons are left: a module opens its entries beside its icon, as in the one-level collapsed sidebar
                if (railOnly) {
                  if (item.children?.length) handleMenuItemClick(item, event);
                  else handleItemClick(item);
                  return;
                }
                showPane(localizedQualityNav.findIndex((entry) => entry.id === item.id));
                setSidebarTab("all");
                setMenuSearch("");
                setPressedModuleId(item.id);
                if (!item.children?.length) handleItemClick(item);
              }}
              isWaiting={(item) => (badgeOf(item, false) ?? 0) > 0}
            />
          )}
          {/* One level: this wrapper does not exist for the layout. */}
          <div className={twoLevel ? "min-h-0 min-w-0 flex-1 overflow-hidden" : "contents"} inert={railOnly || undefined}>
            <div
              className={twoLevel ? "flex h-full flex-col" : "contents"}
              // its own width, so the names do not wrap again while the sidebar narrows over them
              style={twoLevel ? {
                width: "calc(var(--sidebar-w) - 65px)",
                opacity: railOnly ? 0 : 1,
                transition: shouldReduceMotion ? "none" : "opacity 560ms cubic-bezier(0.22, 1, 0.36, 1)",
              } : undefined}
            >
          {/* Header / Logo Area */}
          <div
            className={cn(
              "flex items-center border-b border-slate-100 bg-white relative shrink-0",
              "transition-all duration-500 ease-in-out",
              // Mobile: Higher header with close button
              "h-14 md:h-14",
              isCollapsed ? "justify-center px-0" : "justify-between px-5",
            )}
          >
            {twoLevel ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 pr-3">
                <PaneTitle direction={paneShift} text={sidebarTab === "favorites" ? t("shell.favourites", "Favourite") : railModule?.label ?? ""} />
                {sidebarTab === "all" && railModule && (
                  <FavouriteStar
                    starred={favorites.isFavorite(railModule.id)}
                    onToggle={() => favorites.toggle(branchIds(menuSourceIndex.get(railModule.id) ?? railModule))}
                    ariaLabel={favorites.isFavorite(railModule.id)
                      ? language === "vi" ? `Bỏ ${railModule.label} khỏi yêu thích` : `Remove ${railModule.label} from favourites`
                      : language === "vi" ? `Thêm ${railModule.label} vào yêu thích` : `Add ${railModule.label} to favourites`}
                    title={favorites.isFavorite(railModule.id) ? t("shell.removeWithChildren", "Remove with everything beneath it") : t("shell.addWithChildren", "Add with everything beneath it")}
                    className={cn(
                      "ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                      favorites.isFavorite(railModule.id) ? "text-amber-500" : "text-slate-300 hover:text-amber-500",
                    )}
                  />
                )}
              </div>
            ) : (
            <div
              className={cn(
                "flex items-center justify-center overflow-hidden",
                isCollapsed
                  ? "w-full transition-all duration-350 ease-in"
                  : "flex-1 transition-all duration-500 ease-out",
              )}
            >
              <div
                className={cn(
                  "flex items-center justify-center shrink-0",
                  isCollapsed ? "h-10 w-10" : "h-9 w-auto",
                )}
              >
                <SidebarLoginLogo
                  className="h-full w-full object-contain"
                  variant={isCollapsed ? "collapsedSidebar" : "default"}
                />
              </div>
            </div>
            )}

            {/* Close button for mobile */}
            {!isCollapsed && (
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  "md:hidden flex items-center justify-center h-10 w-10 rounded-lg",
                  "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
                  "transition-colors duration-200 active:scale-95",
                  "-mr-2",
                )}
                aria-label={tr("Close sidebar")}
                data-sidebar-close
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {!twoLevel && collapseToggle}
          </div>

          {/* Filter this already-authorized menu in place; header/global search stays separate. */}
          {!isCollapsed && (
            <div className="block px-3 py-3 border-b border-slate-100 shrink-0">
              <SearchInput
                value={menuSearch}
                className="[&_input]:h-11 md:[&_input]:h-9 [&_button]:w-10 [&_button]:justify-center [&_button]:pr-0"
                onChange={(value) => { setMenuSearch(value); setSearchCollapsedItems([]); }}
                placeholder={tr("Search...")}
                ariaLabel={tr("Search...")}
                inputProps={{
                  // a filter of the menu, never a sign-in field: the browser must not fill a saved user name into it
                  autoComplete: "off",
                  name: "sidebar-menu-filter",
                  "aria-controls": sidebarTab === "all" ? "sidebar-panel-all" : "sidebar-panel-favorites",
                  onKeyDown: (event) => {
                    if (event.key === "Escape" && menuSearch) {
                      event.preventDefault();
                      event.stopPropagation();
                      setMenuSearch("");
                      setSearchCollapsedItems([]);
                    } else if (event.key === "Enter" && isSidebarSearching) {
                      const first = firstSidebarDestination(visibleMenuItems);
                      if (first) { event.preventDefault(); handleItemClick(first); }
                    }
                  },
                }}
              />
            </div>
          )}

          {!isCollapsed && !twoLevel && (
            <motion.div
              className="shrink-0 overflow-hidden px-3 pt-3"
              initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* Keep tab geometry stable while the sidebar width animates. */}
              <div style={{ width: "min(calc(var(--sidebar-w) - 25px), calc(92vw - 25px))" }}>
              <TabNav
                tabs={sidebarTabs}
                activeTab={sidebarTab}
                onChange={(tab) => setSidebarTab(tab === "favorites" ? "favorites" : "all")}
                variant="pill"
                fullWidth
                ariaLabel={__ariaTr("Sidebar menu")}
                tabIdPrefix="sidebar-tab"
                panelIdPrefix="sidebar-panel"
              />
              </div>
            </motion.div>
          )}

          {/* Navigation Menu */}
          <motion.div
            layoutScroll
            ref={scrollContainerRef}
            className={cn(
              "sidebar-navigation-scroll flex-1 overflow-y-auto overflow-x-hidden scroll-smooth",
              // Mobile: More padding for easier scrolling
              "pt-1 md:pt-3 md:pb-3",
              isCollapsed && "flex min-h-0 flex-col",
            )}
            style={{
              // Smooth scrolling on mobile with momentum
              WebkitOverflowScrolling: "touch",
              // Thin and light scrollbar
              scrollbarWidth: "thin",
              scrollbarColor: "#e2e8f0 transparent",
              // Ensure scroll works properly
              overscrollBehavior: "contain",
              // GPU acceleration for smoother scrolling
              willChange: "scroll-position",
              transform: "translateZ(0)",
              // Safe area padding bottom for iPad/iPhone
              paddingBottom: isCollapsed ? 12 : "calc(env(safe-area-inset-bottom, 0px) + 80px)",
            }}
          >
            <motion.nav
              layout={shouldReduceMotion || twoLevel ? false : "position"}
              transition={{
                layout: shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.56, ease: [0.22, 1, 0.36, 1] },
              }}
              aria-label={tr("Sidebar navigation")}
              className={cn(
                // Mobile: Larger spacing between items
                "-space-y-px md:space-y-0.5",
                // Auto margins center short menus and become zero when scrolling is needed.
                isCollapsed && "my-auto w-full shrink-0",
              )}
            >
              <AnimatePresence initial={false}>
                <motion.div
                  key="sidebar-navigation"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                >
                  {isCollapsed || sidebarTab === "all" ? (
                    <div role={isCollapsed || twoLevel ? undefined : "tabpanel"} id="sidebar-panel-all" aria-labelledby={isCollapsed || twoLevel ? undefined : "sidebar-tab-all"}>
                      {visibleMenuItems.length === 0 && isSidebarSearching ? (
                        <p role="status" className="px-4 py-3 text-sm text-slate-500">{tr("No results found")}</p>
                      ) : twoLevel && !isSidebarSearching ? (
                        <PaneShift key={railModule?.id} direction={paneShift}>
                          {(railModule?.children ?? (railModule ? [railModule] : [])).map((item, index) => renderMenuItem(item, 1, index, true))}
                        </PaneShift>
                      ) : visibleMenuItems.map((item, index) => renderMenuItem(item, 0, index))}
                    </div>
                  ) : (
                    <div role={twoLevel ? undefined : "tabpanel"} id="sidebar-panel-favorites" aria-labelledby={twoLevel ? undefined : "sidebar-tab-favorites"}>
                      {favoriteItems.length === 0 ? (
                        <p className="mx-4 mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-xs text-slate-500">
                          {twoLevel ? tr("No favourites yet. Press the star next to any menu to keep it here.") : t("shell.noFavourites", "No favourites yet. Press the star next to any menu in All Items to keep it here.")}
                        </p>
                      ) : visibleMenuItems.length === 0 && isSidebarSearching ? (
                        <p role="status" className="px-4 py-3 text-sm text-slate-500">{tr("No results found")}</p>
                      ) : twoLevel && !isSidebarSearching ? (
                        <PaneShift direction={paneShift}>
                          {visibleMenuItems.map((item, index) => renderMenuItem(item, 0, index))}
                        </PaneShift>
                      ) : (
                        visibleMenuItems.map((item, index) => (
                          <React.Fragment key={item.id}>{renderMenuItem(item, 0, index)}</React.Fragment>
                        ))
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.nav>

            {/* Extra spacer at bottom for mobile/tablet to ensure last items are accessible */}
            <div
              className="md:hidden shrink-0"
              style={{
                height: "calc(env(safe-area-inset-bottom, 0px) + 40px)",
                minHeight: "40px",
              }}
              aria-hidden="true"
            />
          </motion.div>

          {renderFooter(isCollapsed)}
            </div>
          </div>

          {twoLevel && <div className="pointer-events-none absolute inset-x-0 z-20 h-14" style={{ top: "env(safe-area-inset-top, 0px)" }}>{collapseToggle}</div>}

          {!sidebarCollapsed && (
            <SidebarResizeHandle
              width={chosenWidth}
              getLeft={() => asideRef.current?.getBoundingClientRect().left ?? 0}
              onResize={applyLiveWidth}
              onCommit={commitChosenWidth}
              onReset={resetChosenWidth}
              onDraggingChange={setIsResizing}
            />
          )}

        </motion.aside>

        <AlertModal
          isOpen={isSidebarLogoutModalOpen}
          onClose={() => setIsSidebarLogoutModalOpen(false)}
          onConfirm={handleSidebarConfirmLogout}
          type="warning"
          title={t("shell.confirmSignOut", "Confirm Sign Out")}
          description={t("shell.signOutWarning", "Are you sure you want to log out? Any unsaved changes will be lost.")}
          confirmText={t("shell.signOut", "Sign Out")}
          cancelText={t("shell.cancel", "Cancel")}
          isLoading={isSidebarLogoutLoading}
        />

        <NavigationGuardModal
          isOpen={showLeaveModal}
          onClose={() => {
            setShowLeaveModal(false);
            setPendingNavId(null);
            setPendingNavLabel("");
            setPendingPageTitle("");
          }}
          onConfirm={() => {
            if (pendingNavId) {
              onNavigate(pendingNavId);
              onClose();
            }
            setShowLeaveModal(false);
            setPendingNavId(null);
            setPendingNavLabel("");
            setPendingPageTitle("");
          }}
          currentPageTitle={pendingPageTitle || currentScreenLabel || t("shell.thisScreen", "this screen")}
          destinationLabel={pendingNavLabel || t("shell.anotherPage", "another page")}
        />
      </>
    );
  },
);
