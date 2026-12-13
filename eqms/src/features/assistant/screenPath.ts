import { NAV_CONFIG } from "@/config/menu";
import type { NavItem } from "@/types/app";

/** The address of the screen with this name in the menu, or null when the menu has none by that name. */
export const screenPath = (name: string, items: NavItem[] = NAV_CONFIG): string | null => {
  for (const item of items) {
    if (item.label === name && item.path) return item.path;
    const found = item.children ? screenPath(name, item.children) : null;
    if (found) return found;
  }
  return null;
};
