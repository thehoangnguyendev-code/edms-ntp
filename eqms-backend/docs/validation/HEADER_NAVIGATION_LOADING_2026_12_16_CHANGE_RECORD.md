# Header navigation progress — 2026-12-16

## Request and scope

The owner chose an administrator-controlled setting in General → Appearance, effective for everyone after Save. Existing configurations use the default page loader. Selecting the header bar disables scroll tracking for that bar only. Initial startup, in-page data loading, button indicators and independent loading overlays retain their existing roles.

## Invariants and implementation

- General configuration management permissions, validation, save, audit and branding refresh remain on the existing path. No migration is required. SystemConfigurationService validates the optional boolean general.appearance.headerNavigationProgress. PublicBrandingResponse adds only the resulting boolean for this feature.
- GeneralTab.tsx edits the draft. generalTabs.ts tracks and reverts Appearance separately. MainLayout.tsx and Header.tsx consume the saved branding and select one progress indicator.
- index.tsx and app/routes/navigationProgress.tsx use the data router loader after navigation blockers. AppRoutes and the five domain route files supply the matched page module. Only code is preloaded. Mounting and data queries remain behind the original guards. A new navigation aborts the previous animation. Query-only changes do not trigger it.
- No changes to actor or record scope, lifecycle, parent or child effects, file versions, checksums, signatures, audit requirements or background jobs. Roll back the presentation by selecting the default animation and saving.

## Automated evidence

- Maven offline tests for NavigationProgressTest, *SystemConfiguration*Test, *Branding*Test and *Appearance*Test passed 81/81. Coverage includes missing, true, false and malformed values.
- Vitest for app, configuration, navigation, branding and loading passed 527/528 with three workers. SearchDropdown.enter.test.tsx timed out on Enter in parallel. The isolated single-worker rerun of that file plus navigationProgress.test.tsx passed 6/6. SearchDropdown uses its own MemoryRouter. The parallel failure remains unresolved.
- GeneralTab.tabs.test.tsx covers draft selection, dirty tabs and reset. navigationProgress.test.tsx checks module and animation completion, query changes, superseded requests, reduced motion and the ordinary fallback.
- Browser acceptance with two authenticated sessions and live branding propagation remains unverified. Check a slow page, a second click during loading, Back, an unsaved form, and restoration of scroll tracking after switching back.

## Follow-up — outgoing page flash

An isolated Chrome test using the router, explicit Routes location, AnimatePresence, RouteFade and a delayed detail module reproduced a repeated location effect on the outgoing list and zero initial opacity on the destination. The RouterProvider subscription now skips only intermediate loading-only updates in header mode. The bar remains full until the location commits and RouteFade stays opaque in this mode. The underlying router still handles blockers, history, permissions and errors.

With immediate and delayed imports the Chrome fixture kept the list at full opacity, ran no extra list location effect and committed the details at full opacity. This was a local test fixture, not a live authenticated session. TypeScript passed. The focused route, layout, guard and navigation suite passed 128 tests in 23 files, including the new draft blocker and Back scenario.
