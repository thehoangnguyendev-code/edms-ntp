# System radio-card selection motion

Date: 2026-11-29

## Request and invariant

Owner requested the existing VisibilityBox selection animation on all radio cards, preserving layout, functionality, business rules and permissions. Source-confirmed: the original animation is implemented by VisibilityOptions. This is a presentation change only. Native inputs/button selection, machine values (including numeric values), disabled guards, callbacks, save/confirm boundaries and existing permission/allowed-option filtering remain unchanged. No changes to actor/object scope, lifecycle, parent-child effects, artefact versions/checksums, audit/e-signatures, APIs or asynchronous generation.

## Impact and implementation

Upstream GitNexus checks before edits: Radio CRITICAL (5 direct callers, 7 processes, 2 modules); RadioGroup CRITICAL (15 direct callers, 5 processes, 2 modules); VisibilityOptions HIGH (3 direct callers, 4 processes, 2 modules); original boxOf LOW (2 callers, 0 processes); original place HIGH (2 callers, 4 processes); ReportTemplateRun LOW (1 caller, 0 processes); StorageProviderCards LOW (1 caller, 0 processes); DestructionTypeSelectionModal LOW (2 callers, 1 process); ReportTypeOption LOW (1 caller, 1 process). Shared blast radius was reported; owner explicitly authorized the system-wide card-radio presentation change.

- Extracted the original GSAP frame movement to useRadioCardFrame: 0.34s power3.out travel with 3–6.6px overshoot, then 0.36s power2.inOut settle. No new dependency.
- RadioCardGroup owns one decorative, noninteractive frame; native controls continue to own selection. Card dimensions/radius and local offset coordinates preserve the original layout and scaled-dialog alignment. Resize/font settling follows layout; reduced motion places the frame immediately; unmount cancels frame tweens.
- VisibilityOptions uses the same hook, retaining compact/settings presentations and its existing consumers (Access Profile visibility, Table Export, Notification/Audit configuration).
- RadioGroup card variant automatically receives the frame, including Controlled Copy purpose and Training Job work-position choices. Standalone ReportTemplateRun scope cards, StorageProviderCards and Lost/Damaged report-type cards are grouped explicitly without adding layout wrappers. Lost/Damaged retain their red/amber cues and allowed-option scope.
- Plain row radios, segmented controls, sort/filter menu choices and suspension-form radios are not cards and retain their existing presentation.

## Verification

Test-confirmed on final source: **436 frontend test files / 2,562 tests passed**, Vitest exit 0 (325.77s). Log: local TEMP eqms-all-radio-final-tests.log. Includes existing visibility, permission/export, configuration and training regressions.

Added 8 tests across RadioCardGroup.test.tsx, StorageProviderCards.motion.test.tsx and DestructionTypeSelectionModal.motion.test.tsx: numeric values stay numeric, plain-radio layout stays outside animation, disabled input/group cannot change selection, nested frame ownership, provider callbacks/values, Lost-only scope, evidence hints, selection does not confirm, Continue confirms the exact chosen type and Cancel does not confirm. Production modal callers pass explicit allowedTypes arrays; tests preserve that call contract without changing existing initialization behavior.

Full TypeScript check and Vite production build passed; scoped git diff --check passed. Existing jsdom canvas/scrollTo limitations were emitted as warnings; there were no failed tests.

Runtime-confirmed in a real Chromium source fixture using the actual components, at 1440/768/375px: no horizontal overflow; final selection-frame alignment error 0/0.5/0px respectively. Lost selection remained selected in the real FormModal. Native keyboard ArrowRight selected the next numeric option and skipped disabled choices. With a 0.9 scaled ancestor, alignment error was 0px; reduced-motion placement error was 0px. No page errors in the keyboard/scaled/reduced-motion probe. Fixture uses local synthetic state and makes no server saves.

Screenshots: evidence/beui-shared-overlays-2026-11-29/all-radio-motion-{1440,768,375}.png and all-radio-motion-modal.png. These checks cover responsive component geometry, not an authenticated end-to-end replay of every business workflow.

## Handoff

No backend source changes, backend test rerun, Docker rebuild, commit or push in this change. Existing unrelated workspace changes were preserved. No business-rule decisions introduced and no compliance conclusion claimed.
