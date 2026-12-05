import type { NavItem } from "@/types/app";

const normalize = (value: string): string => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/đ/g, "d")
  .replace(/\s+/g, " ")
  .trim();

/** Presentation filter only: callers must pass their already-authorized navigation tree. */
export function filterSidebarTree(items: NavItem[], query: string): NavItem[] {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return items;
  const visit = (nodes: NavItem[], parentMatches: boolean): NavItem[] => nodes.flatMap((item) => {
    const label = normalize(item.label);
    const matches = parentMatches || terms.every((term) => label.includes(term));
    const children = item.children ? visit(item.children, matches) : undefined;
    if (!matches && !children?.length) return [];
    return [{ ...item, ...(children ? { children } : {}) }];
  });
  return visit(items, false);
}

/** Enter uses the same leaf-menu click handler as the tree, including its navigation guard. */
export function firstSidebarDestination(items: NavItem[]): NavItem | undefined {
  for (const item of items) {
    if (item.children?.length) {
      const child = firstSidebarDestination(item.children);
      if (child) return child;
    } else if (item.path) return item;
  }
  return undefined;
}
