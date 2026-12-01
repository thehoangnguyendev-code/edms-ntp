# Sidebar inline menu search — 2026-11-28

## Request and authorization

User requested immediate suggestions in the sidebar menu tree, hiding unrelated
items rather than rendering a dropdown. User explicitly approved the HIGH impact
Sidebar change while preserving permissions/navigation and regression testing.

GitNexus exact upstream checks: Sidebar has one direct caller, three impacted
symbols and an AppRoutes execution-flow relationship; risk HIGH. Its nested
renderMenuItem has one direct caller, three impacted symbols; risk HIGH. The new
sidebarSearch helper is not indexed (UNKNOWN); source consumers are Sidebar and
the focused tests, so that response is not claimed as an indexed LOW result.

## Invariants / boundary

- Filter only the existing authorized, server-labeled and localized tree. Do not
  search NAV_CONFIG directly or re-introduce server-hidden menu IDs.
- Preserve the existing initial-outage permission fallback and periodic server
  refresh. Filtering is a display operation, never authorization.
- Preserve IDs, paths, counters, icon/configuration metadata and route/API checks.
- Navigation uses the existing handleItemClick, including dirty-screen guard,
  Knowledge new-tab behavior and mobile close behavior. Enter uses that handler.
- Favourite actions continue to operate on the full branch in the current
  authorized All/Favourite source, not a pruned search result.
- Preserve ordinary expansion state. Search has a separate temporary collapsed
  state, reset on each query; clear/Escape restores the normal tree.
- No lifecycle, document version/checksum, audit, signature, storage, worker,
  email or backend API implementation changes.

## Implementation

Sidebar replaces its SearchDropdown with the existing SearchInput. Each keystroke
filters the already-loaded menu synchronously in memory, with no API debounce or
per-query API request. Header/global SearchDropdown is unchanged.

The pure helper matches query tokens within an individual menu label, ignoring
case and Vietnamese diacritics; it retains ancestors, and a matching group keeps
its authorized descendants. Tokens are not combined across different ancestors:
`All docu` matches All Documents without also matching All Revisions just because
both are under Document Control. Empty results display the existing translated
message. Search expansion does not run the ordinary submenu entrance animation.

## Verification

Focused suites cover partial input, accents, no mutation, no matches, ancestor
retention, authorized descendants, inline rendering, no dropdown/search API call,
server-hidden nodes (even for a wildcard user), refreshed authorization, custom
server labels, favourites, clear/temporary collapse restoration, Enter/unsaved
guard, mobile Escape, existing Knowledge navigation and header SearchDropdown.

Actual Sidebar component browser fixture checks 1440/768/375px: inline results,
nested match expansion and clear; no page overflow, JS errors or search API calls.
The fixture supplies synthetic navigation and preferences, not live user data.
Test/build/type results use `eqms-sidebar-inline-*` files in the Windows temp folder.
No Docker deployment or GitHub push is included.

Final results: 46/46 focused tests passed (`eqms-sidebar-inline-verified.json`),
TypeScript no-emit passed (`eqms-sidebar-inline-types-final.exit` = 0), production
build passed (`eqms-sidebar-inline-build-final.exit` = 0), and `git diff --check`
passed. Browser fixture also explicitly checks that All Revisions is absent for
`All d`. Existing unrelated shared-UI/header changes in the working tree were
preserved; this task does not modify the global SearchDropdown implementation.
