import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSettingsIndex, FUNCTIONS, SCREENS } from "./settingsIndexSource";

// The server searches this file. Build it again after changing a settings screen:
//   $env:UPDATE_SETTINGS_INDEX="1"; npx vitest run settingsIndex
const SRC = path.resolve(__dirname, "../../..");
const FILE = path.resolve(SRC, "../../eqms-backend/src/main/resources/navigation/settings-index.json");
const MENU = path.resolve(SRC, "../../eqms-backend/src/main/resources/navigation/menu-names.json");

describe("settings index of the global search", () => {
  const built = buildSettingsIndex(SRC);
  const json = "[\n" + built.map((entry) => "  " + JSON.stringify(entry)).join(",\n") + "\n]\n";

  it("matches the screens", () => {
    if (process.env.UPDATE_SETTINGS_INDEX) writeFileSync(FILE, json, "utf8");
    expect(readFileSync(FILE, "utf8").replace(/\r\n/g, "\n"), "a settings screen changed: build the index again (see the top of this file)").toBe(json);
  });

  it("names only pages of the menu, and every tabbed screen has entries", () => {
    const menu = JSON.parse(readFileSync(MENU, "utf8"));
    const unknown = [...SCREENS.map((s) => s.page), ...FUNCTIONS.map(([page]) => page)].filter((page) => !menu[page]);
    expect([...new Set(unknown)]).toEqual([]);
    for (const screen of SCREENS) expect(built.some((entry) => entry.page === screen.page), screen.page).toBe(true);
  });

  it("finds the settings people ask for, in their tab", () => {
    const has = (page: string, tab: string, label: string) => built.some((e) => e.page === page && e.tab === tab && e.label === label);
    expect(has("config-security", "sessions-accounts", "Enable Session Timeout")).toBe(true);
    expect(has("config-security", "sessions-accounts", "Session Timeout (Minutes)")).toBe(true);
    expect(has("doc-admin-properties", "numbering", "Default Revision Number Format")).toBe(true);
    expect(has("training-admin-properties", "assessment", "Pass Mark")).toBe(true);
  });
});
