# Backup alert receiver by permission (V924, DEC-BACKUP-2026-12-05-02): isolated run 05/12/2026

Isolated stack (:5100, :3112, scratch clone `eqms_backup_clone`, local mail sink); DEV not used; clone dropped afterwards.
Test user author.test1 (Vietnamese) holds only `backup.alert.receive` + `backup.module.view`, through a test set and profile created on the clone by SQL.

- Receiver: 4 backup alerts (database, files, NAS2 copy, report key), bell and e-mail, in Vietnamese; no rehearsal alert (it goes to Record Restore). Overview opens; settings page refused. Screens 03-06.
- Permission sets: the five backup permissions in one group. Screens 01, 02. Card descriptions were cut off with "..." in this run; shortened afterwards (V925, screens not retaken) and the Vietnamese notice wording aligned with the Overview.
- Holder of record + receive got all 5 alerts in English (`mails.log`). Titles now use the screen's check names (fixed during this run).
- Not tried: assigning the permission through the screen; the notice to the approver (no pending record).
