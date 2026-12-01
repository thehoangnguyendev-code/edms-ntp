# Settings radio-card selection motion

Date: 2026-11-29

Owner requested the card-selection animation used inside VisibilityBox for Notifications inbox layout and Audit Trail view/timeline-look choices. Source-confirmed: the moving selection frame belongs to VisibilityOptions, not VisibilityBox itself.

## Scope and invariants

Reuses VisibilityOptions directly, preserving the existing GSAP frame movement code and its timing/eases/overshoot. Added optional settings presentation and accessible group name; compact default remains the same for Access Profile visibility and Table Export. Kept the existing settings two-column desktop/tablet and stacked mobile layout, thumbnail rows, text, native radio controls, option strings, onChange keys/values and persistence behavior. No API, permission/object scope, workflow/lifecycle, audit/e-signature, storage or async behavior changes. This is a cosmetic presentation extension only.

GitNexus upstream checks before changes: NotificationInboxLayoutSection LOW (1 direct caller, 0 processes); AuditTabViewSection LOW (1 caller, 0 processes); shared VisibilityOptions HIGH (3 callers, 4 indexed processes, 2 modules); shared warning reported. The optional presentation does not change selection/disabled logic. Existing useLanguage label mapping is preserved for the settings presentation and accessible group names. No new animation engine, duplicated animation loop or dependencies.

## Verification

28 tests in 6 files passed: VisibilityOptions, NotificationInboxLayoutSection, AuditTabViewSection, DocumentControlVisibilityPicker, RecordVisibilityInExplorer and TableExportModal. Covers original compact frame/disabled behavior, configuration machine values, group labels, four timeline options, settings two-column grid and one frame per group, plus existing permission/export regression cases.

Real Chromium source fixture at 1440px: first Notifications frame moved from x24 to x726 (120ms sample x631.43), finished exactly on the selected card at x726/y109/690x112. Rapid timeline-card clicks ended aligned with the final checked card. Resize to 768 and 375 px: selected frame stayed aligned and no page horizontal overflow. A scaled ancestor at 0.9 also aligned correctly. Reduced motion placed the frame immediately; zero page errors. Screenshots: evidence/beui-shared-overlays-2026-11-29/settings-radio-motion-{1440,768,375}.png. Fixture uses synthetic local config only and does not save server settings.

Full TypeScript check and Vite production build passed (exit 0); diff whitespace check passed. No Docker rebuild, commit or push.
