import { useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { NAV_CONFIG, findNodeAndBreadcrumbs, findNodeByPath } from "@/config/menu";
import { BreadcrumbItem, NavItem } from "@/types/app";

/**
 * Helper function to find nav item by ID
 * Extracted outside hook for performance (no recreation on each render)
 */
const findItemById = (items: NavItem[], targetId: string): NavItem | null => {
  for (const item of items) {
    if (item.id === targetId) return item;
    if (item.children) {
      const found = findItemById(item.children, targetId);
      if (found) return found;
    }
  }
  return null;
};

/**
 * The menu entry of an address that is not in the menu, such as the page of one record: among the
 * entries sharing the most leading parts of the address, the one the person was on before, else the
 * list of everything ("/all"), else the first.
 */
const nearestEntry = (items: NavItem[], pathname: string, previousId: string): NavItem | undefined => {
  const parts = pathname.split('/');
  let shared = 1; // the empty part before the first "/"
  let nearest: NavItem[] = [];
  const visit = (item: NavItem) => {
    if (item.children?.length) return item.children.forEach(visit);
    if (!item.path) return;
    const own = item.path.split('/');
    let same = 0;
    while (same < own.length && own[same] === parts[same]) same += 1;
    if (same > shared) [shared, nearest] = [same, [item]];
    else if (same === shared && same > 1) nearest.push(item);
  };
  items.forEach(visit);
  const isEverything = (item: NavItem) => item.path!.endsWith('/all');
  return (
    nearest.find((item) => item.id === previousId) ??
    nearest
      .filter(isEverything)
      .sort((a, b) => a.path!.split('/').length - b.path!.split('/').length)[0] ??
    nearest[0]
  );
};

/**
 * Custom hook to manage navigation state and actions
 * Optimized with extracted helper for better performance
 */
export const useNavigation = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // Find nav item by path
  const activeItem = useMemo(() => findNodeByPath(NAV_CONFIG, location.pathname), [location.pathname]);
  const entryId = activeItem?.id || '';

  // The entry the sidebar highlights: a record page keeps the list it was opened from.
  const previousId = useRef('');
  const activeId = useMemo(
    () => entryId || nearestEntry(NAV_CONFIG, location.pathname, previousId.current)?.id || '',
    [entryId, location.pathname],
  );
  previousId.current = activeId;

  // Breadcrumbs follow the address itself; a record page publishes its own.
  // (memoized so publishing them does not loop the layout)
  const breadcrumbs: BreadcrumbItem[] = useMemo(
    () => findNodeAndBreadcrumbs(NAV_CONFIG, entryId) || [{ label: 'Dashboard', id: 'dashboard' }],
    [entryId],
  );

  const handleNavigate = (id: string) => {
    const item = findItemById(NAV_CONFIG, id);
    if (item?.path) {
      // Always navigate with absolute path
      const targetPath = item.path.startsWith('/') ? item.path : `/${item.path}`;
      navigate(targetPath);
    }
  };

  return {
    activeId,
    breadcrumbs,
    handleNavigate,
  };
};
