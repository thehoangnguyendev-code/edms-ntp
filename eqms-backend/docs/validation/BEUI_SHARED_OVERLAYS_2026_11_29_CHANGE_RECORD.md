# Be UI shared color picker and informational popover

Date: 2026-11-29

## Scope and authorization

ColorPickerInput: owner approved replacing UI with Be UI, preserving six-digit opaque HEX values, disabled behavior, data and business rules. GitNexus: CRITICAL, 14 direct callers, 3 processes, 6 modules. Internal handlers also assessed before changes; selectColor is CRITICAL through the approved shared component.

Popover: requested Be UI Gooey and click-only opening. Exact GitNexus Function target: CRITICAL, 10 direct callers, 6 affected processes, 5 modules. Owner explicitly approved the shared change and remaining informational-popover migrations on 2026-11-29. DocumentPropertiesView Details already used the shared Popover (source-confirmed), now with a visible Details trigger. Additional owner steering: convert its FormSections to the existing Tabs component. DocumentPropertiesView exact impact LOW, zero indexed callers/processes. VisibilityBox LOW (2 callers, zero processes), Details LOW (1 caller, zero processes), ComplianceGapsTab LOW (1 caller, zero processes). New isolated vendor symbols are absent from the existing index; reviewed manually through the adapter and tested.

## Invariants

Only presentation and local interaction change. Existing actor, authorization/object scope, policy values, lifecycle, parent/child effects, artifact version/checksum, electronic signatures, audit transactions and async generation remain untouched. No backend code, endpoint or persistence schema changes. Existing preset and custom-color selection remain available. No alpha value is emitted to existing callers.

## Implementation

Official MIT Be UI source is isolated under eqms/src/components/ui/beui, with license and registry provenance. Existing project Motion dependency is reused. No global theme, i18n helper or overlay utility is overwritten. The adapter retains its public props and existing palette/custom-color capabilities, adds Be UI area/hue/HEX/RGB/HSL/eyedropper controls, and normalizes callbacks to uppercase #RRGGBB.

## Evidence

- Shared adapter tests: 5/5 passed (click versus hover, disabled, opaque uppercase HEX, invalid input, preset selection, Escape propagation/focus, external reset, disable while open and RGB conversion).
- Consumer regression: PageBackgroundEditor, InAppDesignView, listsAndDesign and NotificationEventView: 87/87 passed.
- Vite production build passed. Existing circular i18n chunk/large bundle warnings remain outside scope.
- Chromium isolated real-component fixture: 1440, 768, 375 px widths; no page errors, opaque HEX editing succeeded, no horizontal clipping. At 375x667, panel bounds x24/y39/280x620 fit the viewport with internal scrolling. No authenticated server settings were saved in this fixture.
- Full TypeScript check (`tsc --noEmit`) passed after adapting upstream React/Motion prop assertion compatibility; no runtime behavior changed by those assertions.

## Limitations and handoff

Popover replacement and informational Details migrations implemented. Inventory below records the scope and intentional exclusions. Docker has not been rebuilt for these UI changes. No commit or push requested. The referenced 08_ONE_CHANGE_RECORD_TEMPLATE.md is absent from the current workspace; this record follows the available scope/invariant/evidence structure.

## Popover and tab implementation / inventory

- Shared Popover adapter uses official Be UI Gooey primitives with click mode fixed (no hover/focus opening), keeping the existing props. Uses existing Motion, MIT attribution and local slate/emerald styles. The prior manual transition timer is removed. Portalled content has an accessible dialog label, Escape ownership, focus restoration, outside-pointer dismissal and reduced-motion fallback.
- All existing direct consumers automatically receive the new primitive: Document Properties Details, document create/detail/revision General Information, MultiSelect overflow names, Scheduled Reports recipient names, publishing templates, TrainingDetailLayout, PersonTitlePicker and TrainingActivityFilesTab. Source search also catches consumers beyond the existing index.
- Migrated VisibilityBox Details used by DocumentControlVisibilityPicker and ModuleVisibilityPicker (Document Control, Training, Reports Access Profile visibility): same explanatory children and same edit controls; explanation now uses shared Popover instead of local GSAP disclosure.
- Migrated ComplianceGapsTab explanatory New employee / No Work Position disclosure; explanatory paragraphs and badges preserved, filters/server parameters/actions untouched.
- DocumentPropertiesView: five FormSections become five accessible tabpanels under existing TabNav (Visibility, Numbering & Effective Date, Review & Approval Workflow, Document Review, Storage & Knowledge Base). Hidden panels remain mounted; draft state, parent policy object, guarded navigation, Save confirmation, API payload and management permission checks unchanged.
- Inventory searched Popover/createPortal, role dialog/tooltip, custom info/help states, native details/summary, hover-only informational controls and Details helpers across src. Date/time pickers, Select/dropdown menus, notifications panel, file/photo previews, drawers and editing/confirmation dialogs have specialized interactions and remain unchanged. Chart tooltips remain chart interactions. ErrorBoundary diagnostics and Backup Storage technical-information accordion are persistent inline disclosures, not standalone popovers; their behavior remains unchanged. No remaining custom standalone informational popup was identified in this search.

## Additional test and browser evidence

- Focused regression: 11 files, 44 tests passed (Popover, color adapter, Select/search/truncation, Access Profile visibility/explorer, Compliance layout/follow-ups, Document Properties and TabNav motion).
- Document Properties three tests passed after adding actual save-confirmation/payload verification: 5 tabs, retain edited serial digits across tabs, save same policy fields, no background save/reload on tab change, click-only Details with guarded navigation action, no edit/Save without management permission.
- Chromium fixture runs actual DocumentPropertiesView/Popover/TabNav with fixture-only service/hooks/page-header stubs; no authenticated data or server writes. At 1440x900, 768x1024 and 375x667: no horizontal overflow, contextual panel fits all viewport edges, large text scrolls internally, tabs navigate, hover does not open, reduced-motion opens correctly, zero page errors. Left/right edge examples also fit each viewport. Temporary fixture source and server were removed/stopped after checks.
- Final source: whole-frontend suite passed, 432 test files / 2544 tests, zero failures (`vitest run --maxWorkers 6`, 255.41 s). Final full TypeScript (`tsc --noEmit`) and Vite production build both passed.
- Browser screenshots: evidence/beui-shared-overlays-2026-11-29/ (synthetic fixture data).
- GitNexus detect_changes compare main completed: current shared worktree contains 129 changed files / 391 symbols / 48 affected processes, CRITICAL overall. This includes substantial pre-existing backend/Training changes, not all authored by this UI task. No commit or unrelated rollback performed. Shared Popover CRITICAL scope was explicitly approved; new isolated vendor symbols require reindex for graph coverage, so their scope was additionally reviewed by source and actual consumer tests.

## Regression correction during full-suite run

The initial full frontend run found PersonTitlePicker's existing expectation that overflow names are absent before the first open. Upstream Be UI mounts hidden content eagerly. The shared adapter now creates content only after the first explicit click, keeping subsequent exit/reopen morphs and preserving the prior initial DOM behavior. No PersonTitlePicker business source or its expectation was changed. Focused rerun: 4 files / 20 tests passed, including all 6 PersonTitlePicker cases. The initial full run was stopped and a fresh complete frontend run started on the final source.

Final-source Chromium rerun confirmed zero popup portals before the first click, correct panel bounds on 1440/768/375 widths, and successful close/reopen at each width. Final build and TypeScript reruns passed after this correction.

## Final handoff

All requested UI source changes and regression checks are complete. 432 frontend test files / 2544 tests passed on the final source. TypeScript and production build passed. Existing jsdom canvas/scrollTo and build circular-i18n/large-chunk warnings are not test failures and were not changed by this UI task. No backend business source, API contract, lifecycle, permission or audit mechanism was changed. Docker was not rebuilt and no commit/push was requested.

## Follow-up: Document Properties header actions (2026-11-29)

Owner requested Save and Reset in the page header, Save confirmation, and moving Add Reminder to that header only in Document Review, default variant with an icon. Exact upstream impact for DocumentPropertiesView was rechecked before editing: LOW, zero indexed direct callers/processes. No shared Button/PageHeader/TabNav code changed.

- Header offers icon-bearing Add Reminder (only Review, management permission, below existing maximum 10), Reset (outline), Save (default). The existing PageHeader responsive action container is reused. The inline Add Reminder was removed from the tab.
- Reset deep-clones the last loaded/successfully saved snapshot back into local draft state across all tabs; it does not reset server defaults, reload, save or change the active tab. Reset/Save are disabled without unsaved edits or while saving. Add Reminder is disabled while saving.
- Save retains the existing confirmation modal and existing API/audit flow. Cancel does not write; the existing management permission stays unchanged.
- Targeted regression after header change: 3 files / 14 tests passed (5 Document Properties cases plus shared Popover/TabNav); covers snapshot reset across tabs, confirmation/cancel, exact reminder visibility/header placement, maximum 10 reminders, absent actions without management permission and unchanged save policy payload. Prior whole-frontend 2544-test pass predates this follow-up; no claim of a repeated full suite for this small header change.
- Final production build passed (36.63 s). Follow-up full TypeScript check passed (`tsc --noEmit`, exit 0).
- Chromium uses the actual PageHeader and actual DocumentPropertiesView with fixture-only context/services: 1440x900, 768x1024, 375x667, zero page errors and no horizontal page overflow. Add Reminder, Reset, confirmation/Cancel and tab-only visibility exercised. Actions stay on the title row on desktop/tablet and wrap together below the title on mobile.
- Docker remains unchanged; no commit/push requested.

## Follow-up: per-tab unsaved indicator (2026-11-29)

Owner requested amber unsaved-change dots as in Configuration. Rechecked DocumentPropertiesView upstream impact: LOW, zero callers/processes. Reused existing TabNav `dot` / `dotLabel` (Configuration uses `Not saved yet`); no shared TabNav change. Explicit field groups cover every current editable field in the five tab bodies, comparing each field to the same saved policy snapshot used by the existing dirty-state mechanism. No event-based sticky flags, new API calls or permission/save/reset changes.

Post-change regression: 2 files / 12 tests passed. Interaction tests cover all five groups, multiple dirty tabs, retained indicators across tab switches, reverting a saved value, Reset clearing every dot, failure retaining indicators, and successful confirmed save clearing indicators. Existing tests continue to cover management permission and save/cancel. Vite production build passed (33.05 s); diff whitespace check passed. Browser mobile fixture confirmed Review shows one amber dot after Add Reminder and none after Reset; screenshot: evidence/beui-shared-overlays-2026-11-29/document-properties-dirty-tab-375.png. Docker not rebuilt for this follow-up.

## Follow-up: compact Info trigger and visible shadow (2026-11-29)

Owner requested replacing Document Properties Details text with an Info icon, without border/background/inflated spacing, and a visible popover shadow. Details exact impact rechecked LOW (1 caller / 0 indexed processes). Newly vendored PopoverContent is not yet in the existing index (impact UNKNOWN/not found); its actual wrapper/source was reviewed within the previously owner-approved shared Gooey presentation scope.

The Details helper now renders Lucide Info at 16x16, explicit zero border/padding, transparent background and compact inline alignment; accessible More details label and keyboard focus indicator remain. Click-only behavior/content/guarded navigation are unchanged. Gooey's inner clip masked the previous box shadow, so a static outer drop-shadow now surrounds the rendered shape without being clipped. No props/API/policy/permission/save behavior changes.

25 regression tests passed across shared Popover, Document Properties, PersonTitlePicker and Access Profile visibility/explorer. Real Chromium at 1440 and 375 px verified 16x16 trigger bounds, computed 0px border/padding and transparent background, and actual visible shadow (screenshots: document-properties-info-shadow-1440.png / -375.png in this record's evidence directory). Production build passed (exit 0). Docker unchanged.

## Follow-up: remove Configuration unsaved banner (2026-11-29)

Owner requested removing the amber "This tab has changes that are not saved yet" banner shown in General. ConfigTabs exact upstream impact rechecked before editing: MEDIUM, 6 direct callers, zero indexed processes (General, Security, Notifications, Integrations, Preview File and Image Watermark). Removed the whole banner including its embedded per-tab Discard action. Retained `onReset` prop compatibility for existing callers; the page-header Reset remains the reset UI. Dirty/invalid dots, panel contents, Save confirmation/persistence, top-level Reset and navigation guards are untouched. No backend changes.

Updated assertions for the intentionally removed banner/action; kept helper revert tests and verified no reset/change callback fires just by displaying a dirty tab. Scoped regression passed: 8 files / 81 tests (ConfigTabs, General tabs, page tabs, Configuration pages/network save/storage save, Security tabs and Preview File). Diff whitespace check passed. No Docker rebuild or push.

## Follow-up: Be UI-only color picker (2026-11-29)

Owner explicitly requested removing all legacy color-picker controls after observing both versions together. This supersedes the earlier decision to retain theme/custom palettes. Rechecked shared ColorPickerInput impact: CRITICAL, 14 callers / 3 processes / 6 modules, within the already approved replacement scope. Internal selectColor (CRITICAL), handleAddColor (LOW), handleNativeChange (LOW) and computePosition (LOW) were assessed before removal/change.

Removed THEME_COLORS/DEFAULT_MY_COLORS, custom-color state and Add handler, preset selector, native color input and Edit handler, and all Theme color/My color/legacy palette UI. The body now contains only Be UI area, hue, eyedropper and HEX/RGB/HSL controls. Retained EQMS public props, opaque uppercase six-digit HEX normalization, disabled state and portal dismissal/positioning. Reduced panel height estimate from 620 to 360 for the smaller body. No caller API, storage, authorization or business workflow change.

95 tests / 7 files passed, covering shared color controls, PageBackgroundEditor, LoadingSettings, GeneralTab loading draft, InAppDesignView, listsAndDesign and NotificationEventView. Two legacy-palette clicking tests now edit the same HEX value through Be UI, preserving their original callback/draft assertions. Acceptance checks assert old labels/actions/native input are absent. Final production build and full TypeScript check passed (exit 0). Chromium at 1440x900, 768x1024 and 375x667: single 280x314 panel fits viewport, zero legacy sections/native inputs, uppercase HEX editing works, zero page errors. Evidence: color-picker-beui-only-{1440,768,375}.png. No Docker rebuild or push.

## Follow-up: full official Be UI composition and unclipped native surface (2026-11-29)

Owner reiterated the exact official component and subsequently reported rectangular framing/scrollbars. Rechecked official https://beui.dev/components/motion/color-picker and its published usage. ColorPickerInput now uses the original ColorPickerTrigger and ColorPickerContent, in addition to Be UI's Area/Hue/EyeDropper/HexInput/Channels/Swatch/Presets/Preset. Uses the official animated HEX/RGB/HSL format cycler and eight preset values; no custom trigger, popup header or custom popup shell remains. Original chip-to-area morph and content entrance/exit motion are active. Opaque six-digit HEX remains the agreed adapter contract.

The official panel is portalled to body to support EQMS overflow-hidden forms/drawers. Positioning reuses the existing raf-batched overlay measurement helper. Removed local maxHeight, overflow and border-radius overrides that created a rectangular scroll box. Natural panel height is clamped into viewport coordinates even when neither side of the trigger has enough room, rather than shrinking into a scroller. Be UI's own rounded surface and shadow remain. Capture-phase Escape uses the existing layer ownership hook; exiting content has aria-hidden/inert; ResizeObserver has a non-layout-environment fallback. Shared adapter risk remains within the previously approved CRITICAL scope; imported vendor symbols are not yet indexed and were source-reviewed plus consumer-tested.

Browser verified actual complete primitives at 1440/768/375 widths (including a 60px overflow-hidden ancestor and a vertically tight middle-screen anchor): panel 288x320, all bounds within viewport, computed overflowX/Y visible, no added inline radius/max-height and zero page errors. Official Blue preset emitted #3478F6, RGB edit emitted #C878F6, all format transitions and Escape worked. Screenshots: color-picker-full-beui-*.png and color-picker-no-scroll-frame-*.png. The prior 95-test color consumer rerun passed; final combined UI regression and final checks are recorded below when complete.

Final combined verification after native Be UI frame correction and ScrollToTop work: 11 test files / 109 tests passed (56.36 s). Full TypeScript check passed (exit 0; incremental metadata stored only in TEMP), final Vite production build passed (34.14 s), diff whitespace check passed. Additional no-frame/no-scroll assertions passed in the 5 shared color tests. No Docker rebuild or push.
