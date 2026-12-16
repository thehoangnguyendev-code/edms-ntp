import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ROUTES } from '@/config/routes';
import { subscribeNotificationsChanged } from '@/lib/realtime/notificationEvents';
import { useNotificationDock } from '@/app/layout/header/NotificationDockContext';
import { FEED_MAX_ITEMS, FEED_PAGE_SIZE, NotificationPanel, NotificationShowMore, countForTab, useNotificationFeed } from '@/app/layout/header/NotificationsDropdown';
import { tr } from "@/i18n";

export const DOCK_WIDTH = 380;
/** The sidebar's own easing and length (Sidebar.tsx), so the two edges of the page move alike. */
const EDGE_EASE = [0.22, 1, 0.36, 1] as const;
const EDGE_DURATION = 0.56;
/** How many notifications the dock asks for first, and how many more each "Show more" adds. */
export const DOCK_PAGE_SIZE = FEED_PAGE_SIZE;
/** The server does not cap the page size, so the screen does: past this the Notification Center is the place to read. */
export const DOCK_MAX_ITEMS = FEED_MAX_ITEMS;

/**
 * The notification list pinned to the right of the layout, under the top bar. It shows more at once than the dropdown, keeps
 * itself up to date from the same change events, and gives way to the dropdown again when the user unpins it.
 */
export const NotificationDock: React.FC = () => {
  const { docked, unpin, collapsed: folded, focusRequest, assistantOpen } = useNotificationDock();
  // the assistant uses the same place: the list slides away while it is open
  const collapsed = folded || assistantOpen;
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [limit, setLimit] = useState(DOCK_PAGE_SIZE);
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => subscribeNotificationsChanged(() => setRefreshSignal((value) => value + 1)), []);

  // Pressing the bell while the list is already at the side moves attention to it.
  useEffect(() => {
    if (focusRequest > 0 && docked) headingRef.current?.focus({ preventScroll: true });
  }, [focusRequest, docked]);

  const { notifications, counts, loaded, retry, markAllAsRead, tab, setTab } = useNotificationFeed(docked, limit, refreshSignal);
  const total = countForTab(counts, tab);
  // The width slides like the sidebar's; the fade is quicker, so the edge shadow of a closing list is gone before it has shrunk away.
  const edgeTransition = reduceMotion
    ? { duration: 0 }
    : { width: { duration: EDGE_DURATION, ease: EDGE_EASE }, opacity: { duration: 0.32, ease: 'easeOut' as const } };
  const hasMore = loaded && notifications.length < total && limit < DOCK_MAX_ITEMS;

  return (
    <AnimatePresence initial={false}>
      {docked && (
        <motion.div
          key="notification-dock"
          initial={reduceMotion ? false : { width: 0, opacity: 0 }}
          animate={{ width: collapsed ? 0 : DOCK_WIDTH, opacity: collapsed ? 0 : 1 }}
          exit={reduceMotion ? { opacity: 0 } : { width: 0, opacity: 0 }}
          transition={edgeTransition}
          className="relative z-10 h-full shrink-0 shadow-[-12px_0_32px_-12px_rgba(15,23,42,0.3)]"
        >
          <aside
            aria-label={tr("Pinned notifications")}
            data-testid="notification-dock"
            data-collapsed={collapsed ? 'true' : 'false'}
            className="relative h-full w-full overflow-hidden border-l border-slate-300 bg-white"
          >
            {/* The inner box keeps its width while the aside grows, so nothing re-wraps during the slide. */}
            <div className="h-full" style={{ width: DOCK_WIDTH }} aria-hidden={collapsed || undefined} inert={collapsed}>
              <NotificationPanel
                variant="dock"
                notifications={notifications}
                counts={counts}
                loaded={loaded}
                retry={retry}
                tab={tab}
                onTabChange={setTab}
                onItemOpened={() => undefined}
                onViewAll={() => navigate(ROUTES.NOTIFICATIONS)}
                onOpenSettings={() => navigate(ROUTES.SETTINGS.CONFIGURATION_NOTIFICATIONS)}
                onMarkAllRead={() => void markAllAsRead()}
                pin={{ pinned: true, onToggle: unpin }}
                headingRef={headingRef}
                listFooter={hasMore ? <NotificationShowMore shown={notifications.length} total={total} onClick={() => setLimit((value) => Math.min(value + DOCK_PAGE_SIZE, DOCK_MAX_ITEMS))} /> : undefined}
              />
            </div>
          </aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
