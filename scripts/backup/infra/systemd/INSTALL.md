# Installing the EQMS backup timers (Linux server)

DEC-BACKUP-2026-12-04-01. Run as root on the EQMS server. The EQMS folder is `/opt/eqms`; change `WorkingDirectory` in
`eqms-backup@.service` if it is elsewhere.

1. Build the tools image: `docker compose -f docker-compose.yml -f docker-compose.backup-job.yml --profile backup-job build backup-job`
2. Mount NAS1 and NAS2 on the server and set `BACKUP_NAS1_DIR` and `BACKUP_NAS2_DIR` in `/opt/eqms/.env`.
3. PostgreSQL setup, once (first create the folder `wal` on NAS1, writable by the postgres user of the container; without it every archive attempt fails):
   - `pg_hba.conf`: `host replication eqms <subnet of the EQMS docker network> scram-sha-256`, then `select pg_reload_conf()`.
     Without it the nightly backup fails with "no pg_hba.conf entry for replication connection".
     Fix the subnet in `docker-compose.yml` (networks > ipam) so the rule stays right when the network is created again.
   - `ALTER SYSTEM SET archive_mode = on; ALTER SYSTEM SET archive_timeout = 300;`
     `ALTER SYSTEM SET archive_command = '/backup-scripts/wal-archive.sh %p %f /backup-nas1/wal';` then restart PostgreSQL.
   - Check: `select last_archived_wal, failed_count from pg_stat_archiver;` shows a segment and 0 failures within 5 minutes.
4. Copy the units and start the timers:
   ```
   cp scripts/backup/infra/systemd/eqms-backup@.service scripts/backup/infra/systemd/eqms-backup-*.timer /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now eqms-backup-db.timer eqms-backup-files.timer eqms-backup-replicate.timer
   systemctl list-timers 'eqms-backup*'
   ```
5. First run by hand, in this order, and check each report in EQMS (Backup & Restore):
   `systemctl start eqms-backup@backup-db.service`, then `eqms-backup@backup-files.service`, then `eqms-backup@replicate-nas.service`.
   Logs: `journalctl -u 'eqms-backup@*' --since today`.
6. Copy `scripts/backup/infra/backup.env.example` to `backup.env` (not in git) for `restore.sh`, and run a first rehearsal:
   `scripts/backup/infra/restore.sh rehearsal`.

Nothing here deletes a backup (BR-22). The old `pg-maintenance` service must not run on the same server: it deletes base
backups older than 14 days.
