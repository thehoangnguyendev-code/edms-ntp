# Backup monitoring, phase B: test evidence (05/12/2026)

Change: DEC-BACKUP-2026-12-04-01, phase B (EQMS monitoring only: V920, intake API, Backup Overview / Backup History / Restore Records /
Backup Monitoring Settings, alerts, restore record with e-signature). Plan: `docs/plans/THIET_KE_BACKUP_RESTORE_DON_GIAN_V2_2026_12_04.md`.

Where the tests ran: the UI and API tests ran on an isolated backend (:5100) and Vite (:3112) against a scratch copy of the DEV database
(`eqms_backup_clone`). The copy got a throwaway password for admin, quality.lead1 and dco.test1. It was dropped after the run. The DEV
database was not written to by these tests. The real `restore.sh` rehearsal and the real report queue ran against that same isolated backend.

| File | What it shows | Result |
|---|---|---|
| `B_access.log` | No backup permission → 403 on every endpoint; QA lead sees the overview but not the settings; no session → refused | 8/8 |
| `B_settings.log` | Reason required, old version 409, bad sender, warning ≥ critical, deadline > 12:00, interval 0, withdraw with no key, key shown once (hint only afterwards) | 13/13 |
| `B_intake.log` | No key / wrong key 401, bad kind / status / id / RESTORE without mode / details > 20000 / not JSON / finished before started 400, valid 201, duplicate 200 with the same number | 12/12 |
| `B_queue.log` | `send_pending_reports`: a wrong key or a sender that is not allowed keeps reports pending; with the right key the good one is sent and the bad one goes to `reports/rejected` with the answer beside it | 4/4 |
| `B_rehearsal_restore_sh.log`, `rehearsal_20261205-082833/` | Real `restore.sh rehearsal`: PASSED_WITH_EXCEPTIONS (0 missing, 641 accepted, 0 different); its RESTORE report reached EQMS as BKR-2026-00011 | pass |
| `B_records.log` | Record and decide through the API: reason required, unknown report 404, no record permission 403, recorded twice 409, comment required for reject, unknown decision 400, old version 409, approve with signature, second decision 409 | 15/17, see below |
| `B_sod.log` | One person holding both record and approve (granted on the copy only) records, then tries to decide: refused `RESTORE_RECORD_SELF_DECISION`, record stays Pending Approval | 4/4 |
| `B_r16.log` | An approved FAILED rehearsal is not counted: the last good rehearsal stays RSR-2026-0001, the next one is due 05/06/2027 | 1/1 |
| `B_db_triggers_reports.log` | `backup_reports` UPDATE/DELETE/TRUNCATE refused; a second settings row refused; the key is stored only as a hash | pass |
| `B_db_triggers_records*.log` | Database: decider = recorder refused (check constraint); a decided record cannot be changed or re-opened; the facts (result, report) cannot be changed; no delete | pass |
| `B_audit_and_signatures.log` | Audit Trail rows for every settings change, key, record and decision; signatures ESIG-2026-011993/011994 carry the meaning `BACKUP_RESTORE_RECORD_APPROVE` and the reason typed | pass |
| `B_ui_admin.log`, `B_ui_approve.log`, `B_ui_vi.log`, `screens/` | Edge walkthrough: overview, history, report details, record restore (reason required), own record cannot be decided, settings (reason required), global search; QA lead approves with e-signature; Vietnamese screens | 32/32 |

The two FAIL lines in `B_records.log` come from wrong expectations in the test, not from wrong behaviour:
- R11 expected 401 for a false signature token. The system answers 403 "Electronic signature is invalid or expired", the same as every
  other signed action. The test was changed to expect that answer.
- R16 expected the approved record RSR-2026-0002 to count as the last rehearsal. That rehearsal had FAILED, so it must not count. `B_r16.log`
  checks the right thing and passes.

Defects found and fixed during these tests:
1. The refusals of the module came back as `RESOURCE_NOT_FOUND` with the code inside the message. A local handler in the two backup
   controllers now answers with the code itself.
2. The signing reason typed in the e-signature dialog was thrown away, and the person also had to type a separate comment. Now the signing
   reason is the decision comment: it is typed once and kept on both the signature and the record.
3. Times written by the scripts (last Audit Trail entry, target time) were shown as `yyyy-MM-dd`. They are now shown as `dd/MM/yyyy HH:mm:ss`.
4. A refusal for one's own record would have shown the raw code. `errorOf` now finds the code wherever the answer carries it.
5. The global search still asked the old backup agent. It now searches backup reports and restore records.

Scripts in this folder: `b_api_tests.py` (parts access, settings, intake, records, sod), `b_queue_tests.sh`, `b_ui_screens.py`
(parts admin, approve, vi). The password is passed only through an environment variable and is not stored.
