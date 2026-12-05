import { describe, expect, it } from "vitest";
import { keepSectionDividers } from "@/app/layout/sidebar/Sidebar";
import type { NavItem } from "@/types/app";

const item = (id: string, divider = false) => ({ id, label: id, showDividerAfter: divider || undefined }) as unknown as NavItem;
const config = [item("self", true), item("documents"), item("audit"), item("backup", true), item("security"), item("settings")];
const dividersOf = (items: NavItem[]) => items.filter((i) => i.showDividerAfter).map((i) => i.id);

describe("keepSectionDividers", () => {
  it("keeps the divider on the item that carries it when it is shown", () => {
    expect(dividersOf(keepSectionDividers(config, config))).toEqual(["self", "backup"]);
  });

  it("moves the divider to the last shown item of the section when that item is hidden (no Backup & Restore)", () => {
    const shown = config.filter((i) => i.id !== "backup");
    expect(dividersOf(keepSectionDividers(config, shown))).toEqual(["self", "audit"]);
  });
});
