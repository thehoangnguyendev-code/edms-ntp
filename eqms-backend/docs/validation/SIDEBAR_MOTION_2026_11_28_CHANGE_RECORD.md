# Sidebar motion / low-end performance — 2026-11-28

**Status: Rolled back at user request.** The GSAP sidebar implementation described
below is historical and is no longer present. Sidebar.tsx was restored byte for
byte from the pre-GSAP snapshot (which includes inline menu search). The responsive
hook snapshot calls, motion CSS, helper and helper-only tests were removed. Existing
GSAP usage elsewhere in the project is unchanged. Permission, route and search
behavior remain the pre-GSAP implementation.

Rollback verification: Sidebar byte equality with the pre-GSAP snapshot; motion
CSS and responsive-hook diff are empty. Sidebar regression run: 44 passed and one
assertion was using immediate GSAP hide timing; updated that assertion to await
the restored Framer exit. The full search suite then passed. No assertion or
permission/navigation expectation was removed. Diff whitespace check passed.


## Authorization and impact

User asked for the smoothest practical sidebar collapse/expand behavior on weak
machines and explicitly approved replacing redundant effects with GSAP while
preserving appearance, search, menus, permissions and navigation.

Exact GitNexus upstream checks: Sidebar, renderMenuItem, renderHoverSubItem and
HoverMenuPortal are HIGH, each with one direct caller and three impacted symbols;
Sidebar also links to the Main Layout/AppRoutes flow. Approval preceded edits.
The index did not resolve useResponsiveSidebar or the new sidebarMotion helpers
(UNKNOWN); source tracing shows MainLayoutContent consumes the responsive hook,
and Sidebar/the hook consume the new presentation helpers. UNKNOWN is not claimed
as an indexed LOW assessment.

## Invariants

- The server-authorized/localized navigation tree, fallback policy, IDs, paths,
  counters, favourite scope, labels and permission-refresh behavior remain.
- Inline search and original expansion/favourite state remain. Hidden retained
  branches are inert and refreshed when their authorized children change; every
  reveal uses current content. Revoked children are removed even while collapsed.
- All route/navigation/dirty-screen/Knowledge-new-tab handlers remain. The
  responsive hook only snapshots visible icon positions before its existing state
  toggle; it adds no navigation, deferred state change or network request.
- No lifecycle, document version/checksum, audit, signature, storage, async job,
  backend or configuration API change.

## Change

- Replace sidebar layout projection, shared active-background projection and icon
  bounce with static end-state styling and a scoped GSAP controller.
- Commit actual width once. A decorative background surface, clip and fixed-size
  icon transforms provide the visual transition in 440ms with power2.inOut easing; text/main content do not
  resize every frame. Position reads are batched before writes, not done per frame.
- On shell collapse, up to 28 visible menu rows/labels are copied into small,
  temporary presentation groups. These simultaneously compress vertically, move
  with their parent and fade out over 340ms while root icons/surface travel over
  440ms. Clones are inert, aria-hidden, have no handlers, and strip IDs/ARIA links
  and sidebar markers. Source children stay retained, not animated by height.
- On expansion, existing root branches/labels fade in over 320ms after an 80ms
  overlap. No full-tree clip/height/position animation runs on every frame.
- Moving menu clicks are temporarily intercepted at the navigation container;
  the toggle remains available. Completion, interruption, unmount or a changed
  visible-menu revision removes that interception and every presentation clone.
  The test checks that normal clicks resume after cancellation.
- Surface geometry is declared inline so it survives CSS module production
  extraction; production-frame inspection caught and corrected a missing surface.
- Retain open branch DOM while the shell is collapsed. Hidden subtrees reuse
  rendered content until source children change. Ordinary branch toggles use a
  single 260ms GSAP height transition, not nested simultaneous shell transitions.
- Keep hidden sidebar/language tabs mounted with stable geometry, preventing their
  indicator measurement/initial animations from restarting on every shell reveal.
- Remove blur from the mobile backdrop/flyout, long label max-width/margin
  transitions, repeated active-icon pulse and decorative waiting-dot ping. The
  waiting dot and all actual counts remain.
- Repeated toggles cancel prior tweens; final transforms/clips are reset. Resize
  continues to update the existing width CSS variable directly. Reduced motion
  skips transitions. Mobile retains its native transform-based slide.

## Verification

- Focused sidebar/header search suites: 49 tests passed. Coverage includes prior
  inline-search/navigation/favourite/guard tests, retained child state and permission
  refresh while collapsed. An existing guard test driver was corrected to open a
  closed Configuration branch instead of closing an already-open one and racing
  its exit animation; its business assertions are unchanged.
- TypeScript no-emit and production application build passed; diff whitespace
  check passed. Existing unrelated build chunk warnings were not changed.
- Actual component browser fixture: 1440/768px repeated/rapid toggles, restored
  expansion, inline filtering, toggle alignment and no stale clip; 375px reduced
  motion closes the mobile drawer completely. No JS page errors in these checks.
- Same fixture, full configured menu, production bundles, CPU throttled 6x:
  six-toggle median LayoutCount is 4.5 (original baseline 9), layout work 32.5ms
  (137.5ms baseline), style work 441ms (1124.5ms baseline). The newer, softer
  transition deliberately costs more than the earlier abrupt 240ms variant.
  These are CDP work totals, not hardware FPS claims. Under extreme CPU throttling
  long frames still occur, particularly when revealing a fully expanded tree.
- Mid-transition inspection confirms an inert presentation layer is present;
  it is removed at completion and no stale clip or animation marker remains.

Evidence files under Windows temp: `eqms-sidebar-motion-baseline-production.json`,
`eqms-sidebar-motion-optimized-natural-verified.json`,
`eqms-sidebar-natural-tests-final.json`, `eqms-sidebar-natural-types.log`,
`eqms-sidebar-natural-build.log`, `eqms-sidebar-motion-browser.json`, and
`sidebar-natural-before.png` / `sidebar-natural-mid.png` / `sidebar-natural-after.png`.

## Limits / deployment

The benchmark isolates Sidebar with synthetic navigation/preferences and simple
main content. It is not an end-to-end measurement of every real screen or a promise
of 60 FPS on all hardware. Development React overhead was observed separately;
production measurements avoid conflating that overhead with animation cost.
The production app still includes its existing Tailwind CDN setup; this task does
not change the global CSS/build pipeline. No dependency, Docker or GitHub update.
