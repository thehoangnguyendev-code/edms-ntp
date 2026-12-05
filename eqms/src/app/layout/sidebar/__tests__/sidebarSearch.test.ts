import { describe, expect, it } from "vitest";
import type { NavItem } from "@/types/app";
import { filterSidebarTree, firstSidebarDestination } from "@/app/layout/sidebar/sidebarSearch";

const tree: NavItem[] = [
  { id: "documents", label: "Document Control", children: [
    { id: "all", label: "All Documents", path: "/documents/all", count: 42 },
    { id: "review", label: "My Reviews", path: "/documents/reviews" },
    { id: "revisions", label: "All Revisions", path: "/documents/revisions/all" },
  ] },
  { id: "training", label: "Quản lý Đào tạo", children: [{ id: "activities", label: "Hoạt động Đào tạo", path: "/training/activities" }] },
];

describe("inline sidebar tree search", () => {
  it("keeps the matching leaf with its ancestors, including partial words", () => {
    expect(filterSidebarTree(tree, " All  docu ")).toEqual([
      { ...tree[0], children: [tree[0].children![0]] },
    ]);
    expect(filterSidebarTree(tree, "all d")[0].children).toHaveLength(1);
  });
  it("supports Vietnamese without accents and case-insensitive menu labels", () => {
    expect(filterSidebarTree(tree, "QUAN LY dao TAO")).toEqual([tree[1]]);
    expect(filterSidebarTree(tree, "my reviews")).toEqual([{ ...tree[0], children: [tree[0].children![1]] }]);
    // Do not combine 'All' from a child with 'Document' from an ancestor: that
    // would incorrectly include All Revisions when typing 'All docu'.
    expect(filterSidebarTree(tree, "all docu")[0].children).toEqual([tree[0].children![0]]);
  });
  it("keeps a matching group's authorized descendants and all navigation metadata", () => {
    expect(filterSidebarTree(tree, "document control")).toEqual([tree[0]]);
    expect(firstSidebarDestination(filterSidebarTree(tree, "all doc"))).toEqual(tree[0].children![0]);
  });
  it("does not add absent nodes, mutate the source or fall back to the full tree for no matches", () => {
    const original = structuredClone(tree);
    expect(filterSidebarTree(tree, "forbidden")).toEqual([]);
    expect(firstSidebarDestination([])).toBeUndefined();
    filterSidebarTree(tree, "all");
    expect(tree).toEqual(original);
    expect(filterSidebarTree(tree, "  ")).toBe(tree);
  });
});
