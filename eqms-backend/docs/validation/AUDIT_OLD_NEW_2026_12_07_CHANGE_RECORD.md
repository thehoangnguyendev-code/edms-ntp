# AUDIT-OLD-NEW-2026-12-07 — Audit Trail records the old and the new value

## Request
Owner, 2026-12-07: every change is written to the Audit Trail with both the old and the new value.

## Change
- `AuditChanges.diff(before, after)`: one entry per field that differs, taken from what the screen shows. A creation has new values only, a deletion old values only. Identifiers, technical stamps and secrets are never written. For a list, only what left and what came is written.
- `AuditTrailService.persistChanges`: a real status transition is written as "Status: old → new" also beside a reason or a note (before, such a list lost it). Corrected the same day: the first version also added it beside real old/new lines, which showed a role or a date under "Status".
- Old and new values added to: Business Unit, Department, Position, Storage Location, Retention Policy, Document Type and Sub-Type, Degree Level, School; Report Name Format, Report Properties, Report Appearance, Report Template (save, revision save, enable, delete), Report Type, report configuration and fields, Report Schedule (edit, owner); System Announcement on/off; Time-Limited Grant; Training Settings, approver hand-over, vendor, job assignment, assessment, annual requirement, personnel review; Access Profile, Lifecycle State Policy, SoD constraint, uncontrolled-copy eligibility rule (create/delete); user, education and certification; Controlled Copy placeholder field; Document Component and Name Format (create).
- Second scan (wrapper calls and field-by-field comparison): training activity edit, participation result, session assessment removal; all Publishing Template settings; education and home page of a user; the person's own notification and MFA settings; retry of a failed e-mail; recorded SoD scan.
- Two entries that wrote user UUIDs as status (schedule owner, training approver) now write names.
- Lost entries found and fixed: the sign-in filter wrote `SESSION_LOCKED_IDLE_TIMEOUT` and `ACCESS_DENIED_INACTIVE_ACCOUNT` before the person was set on the request, so the entry was dropped (DEV: 337 locked sessions, 0 entries). The filter now names the person. `logSafely` writes a system entry when nobody is signed in. Entries already lost cannot be recreated.
- Background jobs: planned month and due date moved automatically; personnel alerts closed automatically; controlled copy batch status discrepancy found, changed or resolved.
- Screen: the labels "Set", "Changed", "Cleared" and the field count are translated. Field names made from code keep acronyms in capitals (QR, PDF, URL, MFA).
- Screen (owner, same day): a list value on the Audit Trail detail page is shown one item per line, with the removed and added items marked and first. Display only; the stored values are unchanged. Impact `ValueChip`: LOW.
- Second round (owner: "do items 1-6, test thoroughly"): an alert the personnel scan raises is recorded; a new report schedule records all its settings; creation and deletion of a draft assessment record its content; a personnel review line records the status before; removal of an activity's assessment records which one; dates written through `AuditChanges.of` are dd/MM/yyyy and the planned month MM/yyyy; the history tab (timeline) shows added and removed items of a list one per line; lists written with ";" are read as lists.
- Defect introduced by the first round and fixed: removing the assessment of one session failed (HTTP 500, rolled back) because the query read a column that does not exist.

## Risk (GitNexus upstream impact)
- `persistChanges`: CRITICAL (every audit entry passes it). The change only adds a line.
- `SystemAnnouncementService.setEnabled`: HIGH. Audit content only, no behaviour change.
- `TrainingJobAssignmentService.update`, `TrainingVendorService.update`: MEDIUM. Other checked methods: LOW.
- `logSafely`: CRITICAL (11 callers). `persistWithoutAccount`: HIGH. `doFilterInternal`, `auditRequirement`, `scheduledScan`, `AuditTrailDetailView`: LOW.
- Gap in process: impact was not run before the create/delete group, the second scan, the discrepancy scanner and the automatic alert closing. `linesMovedToNextMonth` and the helpers of `AuditChanges` are not in the index.

## Limits
- Entries written before this change are not rewritten; the Audit Trail is not altered after the fact.
- Not covered: personal screen preferences (table columns, language), previews and connection tests (no record changes), supplied notification translations loaded by the system at start.
- The upload of a sign-in video has no entry of its own: it takes effect only when the configuration is saved, which is audited. A save of an online record file while it is being edited is not an entry of its own; the changes are recorded at submission.
- E-mail verification was already audited.
- Reminder, notification, e-mail and clean-up jobs have no entry of their own.
- `AuditChanges.of`: CRITICAL (69 direct callers); only the writing of date values changed.
- The scan is static. It finds audit calls without values and writing endpoints with no audit call; it does not prove that every older change list is complete field by field.

## Verification
- Backend suite on a fresh copy of the DEV database after all changes: 3480 tests, 0 failures, 64 skipped. Frontend suite: 450 files, 2547 tests, 0 failures.
- Background jobs run for real on a copy (planned month and due date moved; personnel alert raised, handled, dismissed; batch mismatch detected, changed, resolved; unchanged state writes nothing). The jobs were called directly; the clock trigger was not waited for.
- Through the API on a copy, rows read from the database: inactive account refused and recorded; dictionaries, document naming, access profiles, SoD, state policy, copy policies, report settings, templates and schedules, users, time-limited grants, MFA setting, e-mail retry, training activity, approver, participation, assessments, job assignment, personnel review, annual requirement.
- Screens looked at (Vietnamese): detail pages and the history tab; the tab's timeline view was switched on in the test browser only.
- Not verified: every field of every function.

## Found while testing, then decided by the owner (2026-12-07)
- Verified after both changes: backend 3479 tests, 0 failures, 64 skipped; frontend 2547 tests pass (one test failed in a first run made while the backend suite ran and did not fail again; its name was not captured). On a copy, 11 of 11 API checks (no delete operation, suspend still works, refused value answers 409 and leaves the signature unused, second use answers 401) and the permission list and user action menu looked at. V941 applied on DEV.
- Deleting a user account always failed (HTTP 500). Decision DEC-SEC-2026-12-07-01: the function is removed (endpoint, service method, USER action DELETE, permission `settings.user.delete`, V941). Impact of `deleteUser`: LOW.
- A database rule broken during a signed action was reported as "This electronic signature has already been used". Decision DEC-SIG-2026-12-07-01: the pending changes are flushed before the token is inserted. Impact of `requireAndConsume`: CRITICAL (7 direct callers, 98 symbols, 6 flows).
