# Restore requeues lost reports: end-to-end test (06/12/2026)

Change: fix of the defect found on 05/12/2026 (`backup_vtest_2026_12_05/BAO_CAO.md` item 4): `restore.sh production` puts the reports the
restored database does not hold back into `reports/pending`.

Where: a separate stack `eqmsvt2` (real PostgreSQL 17, MinIO, Redis and the real EQMS backend image; new database built by Flyway, random keys,
NAS1/NAS2 as folders on this PC). No DEV data and no DEV key were used; DEV was not written. The stack was removed afterwards. Onlyoffice,
ClamAV and the chart renderer were not started; the database holds no documents, so the file check has 0 references.

| File | What it shows | Result |
|---|---|---|
| `1_backups.log`, `3_before_restore.txt` | Real backup-db, backup-files, replicate-nas; EQMS received BKR-2026-00001..3 | pass |
| `2_report_after_T.log`, `3_before_restore.txt` | A marker row and a report (BKR-2026-00004) created after T = 16:43:56 | pass |
| `4_production_restore.log`, `5_after_restore_T.txt` | Production restore with `--time T`: the "after T" row is gone, "before T" kept; the report sent after T is requeued and EQMS has it again with the same number BKR-2026-00004; the RESTORE report is BKR-2026-00005 | pass |
| `6_production_restore_nightly.log`, `7_after_restore_nightly.txt` | Production restore to the nightly backup (no `--time`): the database holds no report, all 5 are requeued, EQMS ends with BKR-2026-00001..5 as before plus the new RESTORE report 00006 | pass |
| `nas_evidence/` | restore.json, verify.json, the list of known reports and restore.log of both restores | |

Not tested: a refused send (wrong key after the restore: the reports then wait in `pending` by design, not run), a restore with documents and files
(done on 05/12/2026), the real server and NAS. There are no screenshots in this run; the evidence is the logs.
