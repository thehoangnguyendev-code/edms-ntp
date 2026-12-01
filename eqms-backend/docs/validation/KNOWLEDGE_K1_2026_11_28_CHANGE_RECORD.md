# Knowledge K1 presentation change — 2026-11-28

## Disposition — reverted at user request

The user requested restoration of the entire original Knowledge interface after
rejecting K1 and Taste. All 14 tracked Knowledge changes were restored to baseline
`4ac78344a0c26208eebe1b09f2a576f66825fc19`. The six newly introduced Knowledge
design/helper/style files were archived outside the repository and removed from
the feature. Git diff for the Knowledge directory is empty after restoration.
Unrelated modified files were checksum-verified unchanged during the restore.
The implementation sections below are historical evidence of the reverted work,
not the current deployed or intended behavior. The Taste plugin stays installed;
restoring the UI does not require uninstalling it.

No API, backend, lifecycle, authorization, audit, signature or storage changes were
made as part of this restoration. Restored focused suites passed 94/94 tests
(`eqms-knowledge-restored-tests.json` in the Windows temp folder). All 31 tracked
Knowledge files were hash-compared to HEAD with zero content differences. Git
diff and staged diff for Knowledge are empty; `git diff --check` passes.

## Taste revision

User subsequently rejected the previews and requested Taste Skill installation and
a fresh desktop-to-mobile UI. Plugin 2.5.1 was installed and read directly. The
revision changes local presentation in Items, Toolbar, Sidebar, Widgets and the
workspace layout animation, plus a new decorative metadata cover. Exact UID
upstream checks for these existing symbols returned LOW (zero or one indexed
direct caller, no affected indexed execution flow). The new cover is not indexed;
its two source consumers are Items and Widgets. UNKNOWN for a new symbol was not
treated as a successful indexed risk assessment.

All invariants below remain in force. In particular the decorative paper cover
uses already-disclosed metadata, not file bytes, and does not add an API or async
generation. Featured uses the existing collection/callback. Search/sort placement
and delayed inspector grid resizing change presentation only. A wide-screen browser
check reproduced and then verified the double-click/layout-shift correction.

## Authorization and boundary

User selected K1 Workspace Gallery and authorized responsive Knowledge UI with
GSAP, explicitly preserving all functions, business logic and permissions, including
Knowledge Categories Hierarchies and Knowledge Category Components.

The referenced `08_ONE_CHANGE_RECORD_TEMPLATE.md` and system evidence convention
files are absent in this checkout. This record documents source/test evidence; it
does not assert regulatory compliance or introduce a business rule.

## Invariants

- Actor, permission and object scope: existing permission/capability checks and
  server enforcement remain; no new endpoint, grant or visibility rule.
- Hierarchy and parent/child: configured hierarchy IDs, determinator keys, ordered
  levels, component options and folder mappings remain server-driven.
- Lifecycle/version/checksum: no status transition, document selection rule,
  version identity, file content or checksum change.
- Audit/e-signature: no signature, audit-event or email behavior change.
- Async/storage: no worker, generation, storage or thumbnail pipeline change.
- UI tab state: Share content remains mounted when switching tabs.

## Source scope and impact

Only Knowledge presentation components, local GSAP helpers/styles and focused
frontend tests are changed. Backend implementation and Knowledge API service files
are untouched by this task. Existing unrelated working-tree changes are preserved.

GitNexus upstream checks using exact symbol UIDs reported LOW risk: ExplorerItems,
toolbar, sidebar, share dialog, sheets, widgets and group helpers have one indexed
direct caller; inspector has two; route components have no indexed direct caller.
No indexed execution flows were returned. New helpers are not in the old index.

## Evidence

- Focused frontend suites: 95 passed, 0 failed.
- New custom DOCUMENT_TYPE hierarchy test verifies selected hierarchy ID, browse
  keys, configured child folder display and subscription determinator/key.
- Existing suites cover search, pagination, hierarchy navigation, sharing/delegates,
  denied access and read-only preview behavior.
- TypeScript check and production build passed; existing i18n chunk warnings remain.
- Actual component browser fixtures: 375/768/1024/1280/1440px gallery checks;
  375/1920px action/detail and reduced-motion checks. No page overflow or JS errors.

See `eqms/src/features/self-service/knowledge/DESIGN.md` for layout/motion contract.
Temporary QA results use prefix `eqms-knowledge-k1-` under the Windows temp folder.

## Limits / deployment

No backend behavior changed, so backend tests were not rerun for this UI-only task.
Browser checks use isolated fixtures, not a live user authorization acceptance run.
No Docker deployment, commit or push is included in this task.
