# BUTTON-APPEARANCE-2026-12-12

## Approved request and invariants

Owner approved system-wide Button presentation in General > Appearance on 2026-12-12: radius, visual style and size, effective for every user only after Save. Preserve business actions, authorization, loading, disabled and warning colours. This record covers presentation/configuration only, not a new business rule or compliance assessment.

Actor/object scope remains the existing General Manage permission. Page-level permission checks, persisted configuration and audit remain in the existing update transaction. No lifecycle, parent-child, artefact/checksum, signature, storage or async-job changes. No migration or new endpoint. Defaults remain the original Button classes until an explicit setting is saved. Local className/style layout overrides retain their existing precedence.

## Impact and boundaries

GitNexus upstream checks before implementation: Button in components/ui/button is CRITICAL (327 direct callers, 61 indexed processes); getPublicBranding CRITICAL (7 callers, 54 processes); updateConfiguration overload #2 CRITICAL (2 callers, 54 processes); GeneralTab LOW (0 indexed callers/processes). CRITICAL shared impact was reported and the owner approved it before edits. App lookup was attempted but the current index did not contain that entry symbol; direct source inspection confirms the application entry receives only a presentation provider, outside the existing ToastProvider. No routes or route guards change.

The source-backed system evidence and change-record template paths referenced by AGENTS.md are absent from this checkout. This record documents observed source/tests and the owner's explicit UI contract; it introduces no inferred regulated requirements.

## Source implementation

- `eqms/src/config/button-appearance.ts`: known token sets, safe fallback for invalid public data, compatible text/icon size maps, original semantic palette retained. Destructive styles remain red and cannot become plain links.
- `components/ui/button/ButtonAppearanceContext.tsx`: scoped memoized presentation context, allowing a draft preview without changing published buttons. Existing Button props and handlers are unchanged.
- `components/branding/ButtonBranding.tsx` and `app/App.tsx`: one shared-branding subscription feeds every Button. No per-button polling is introduced.
- `features/settings/configuration/tabs/ButtonAppearanceSection.tsx`: radius presets, edit one existing variant/size token at a time, live preview, native disabled/loading examples and Reset to built-in defaults. GeneralTab owns the draft. `generalTabs.ts` includes it in Appearance dirty/reset tracking.
- `ButtonAppearancePolicy.java`: validate supported tokens on save and allowlist public fields. Reject CSS injection, unknown keys, malformed values and incompatible icon/text size maps.
- `SystemConfigurationService.java` and `PublicBrandingResponse.java`: validate through the existing General save; include only safe presentation in the existing cached Branding response. Existing cache eviction, local refresh and after-commit realtime invalidation remain unchanged.
- Existing `navigation/settings-index.json` gains exactly six Appearance labels from the new editor, with Vietnamese labels, so the existing permission-filtered Global Search can find the controls. No search permission or navigation algorithm changed.

Style-token deviation is intentional and owner-authorized: controls normally use rounded-lg; this feature permits the listed radius presets on Button without altering input/select styles.

## Test evidence

- Backend: 55 tests in ButtonAppearancePolicyTest, SystemConfigurationButtonsTest, SystemConfigurationLoadingTest, SystemConfigurationServiceBrandingTest, SystemConfigurationServicePageAuthorizationTest and SystemConfigurationAuditChangesTest passed (0 failures/errors). Includes malformed payload rejection before save, General permission refusal, audit before/after values, no realtime signal before commit, no broadcast on rollback/audit failure, public sanitization and reset to built-in defaults. These service tests exercise transaction synchronization; they do not claim an end-to-end database rollback test.
- New frontend tests cover unchanged default styles, refs, submit/click, disabled/loading, red danger colours, icon dimensions, explicit class overrides, draft-preview isolation, published context updates, token-specific edits and Appearance dirty/reset tracking.
- Full TypeScript check and Vite production build passed. Build output is in system TEMP, not the repository.
- Chromium component fixture using the real Select, Button and Buttons editor at 1440/768/375px: no horizontal overflow, disabled remains disabled, choosing Pill in the draft keeps an outer published button at 4px radius; no page errors. This is a source fixture with local state, not an authenticated server Save. Screenshots: evidence/buttons-2026-12-12/buttons-{1440,768,375}.png.
- Additional Chromium checks: mapping Standard size to Small rendered the selected preview action at 36px; Soft used emerald-50/emerald-700; Destructive Outline retained red-600 text and border. Reset returned Primary to 8px radius and emerald-600 background. Scoped ESLint passed.
- The first complete frontend run had 2,693 passing tests and one expected settings-index mismatch after the new editor labels were added. Added only the six new resource entries; the global-search index plus Button/editor/General regression selection then passed 22 tests in 5 files. No test expectation was weakened.
- Final complete frontend run: **475 files / 2,694 tests passed**, exit 0, 498.41s. Log in system TEMP: eqms-buttons-full-final-tests.log. Existing jsdom canvas/scrollTo warnings remain non-failing. Final incremental TypeScript and production build passed again after the search-label correction; the build retains the repository's existing i18n circular-chunk/large-chunk warnings. No unrelated bundle refactor was attempted.

## Operational handoff

No Docker deployment, commit or push requested/performed. Existing unrelated workspace changes are preserved. The new backend response/validation must be deployed with the frontend to enable saved settings at runtime.

## Follow-up: labels, select focus and header Reset

Owner requested removing the Buttons-local Use default button and moving its function to the page-title Reset, plus removing the green line under the select. Renamed Size token / Display size to Original size / Display as (including search index and translations). Their machine values and mapping remain unchanged. The five Buttons selects now use neutral borders and a slate keyboard-focus ring via the existing triggerClassName prop; shared Select behavior is untouched.

Header Reset on General > Appearance is available for a configured saved button style even without unsaved changes. Its confirmation offers Restore button defaults (only changes the draft buttonAppearance to null, preserves other edits, still needs Save) and the existing Discard unsaved changes. Other pages retain the original discard behavior. No new server call, permission, audit or save path. Cancel and view-only cases remain unchanged.

GitNexus: ConfigurationPageBody LOW (1 direct caller, 0 processes), handleResetClick/handleResetConfirm LOW (0 indexed callers/processes). The new ButtonAppearanceSection is not yet indexed; source inspection shows its sole caller is GeneralTab. 47 tests across 6 affected suites passed, including header reset from saved settings, preservation of other drafts, explicit Save, original discard, Cancel, no Manage permission, search-index agreement and Button regressions. TypeScript and scoped ESLint passed. Browser source fixture confirmed the new labels, absence of a local reset button, no nonzero green ring, and retained slate keyboard focus. The user's authenticated tab was inspected only and not saved/reloaded; Docker remains unchanged. The full 2,694-test result above predates this scoped follow-up.
