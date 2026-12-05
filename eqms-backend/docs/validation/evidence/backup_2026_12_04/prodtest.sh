#!/usr/bin/env bash
# Test of restore.sh "production" on a separate stack (DEC-BACKUP-2026-12-04-01). Never touches the running DEV EQMS:
# its own network, database and MinIO volumes, its own NAS folder (backups/dev/nas1-prodtest-run4) and a stand-in application.
#   P1  build the stack from the nightly backup; it archives its WAL to its own NAS like production
#   P2  nightly backup of that stack (backup-db.sh), then work: row X1, time T, row X2, then a "wrong delete"
#   P3  restore.sh production --time T --yes  -> X1 present, X2 absent, deleted rows back, app restarted,
#       before-restore volume holds the damaged state, new WAL on timeline 2 reaches the NAS
#   P4  a second production restore to an earlier time -> PostgreSQL picks timeline 3 (history read back from the NAS)
set -euo pipefail
export MSYS_NO_PATHCONV=1
root=/d/edms-project
nas=D:/edms-project/backups/dev/nas1-prodtest-run4
net=eqms-prodtest-net; pg=eqms-prodtest-pg; mn=eqms-prodtest-minio; app=eqms-prodtest-app
pgv=eqms_prodtest_pg; mnv=eqms_prodtest_minio
tools=eqms-backup-job:local
psqlp() { docker exec -e PGPASSWORD=eqms "$pg" psql -XAt -U eqms -d eqms-database "$@"; }
say() { printf '\n### %s\n' "$*"; }

say "P1 build the stack"
mkdir -p "$root/backups/dev/nas1-prodtest-run4/wal" "$root/backups/dev/nas1-prodtest-run4/db" "$root/backups/dev/nas1-prodtest-run4/files"
cp -r "$root/backups/dev/nas1/db/2026-12-04_235732" "$root/backups/dev/nas1-prodtest-run4/db/"
cp "$root"/backups/dev/nas1/wal/*.gz "$root/backups/dev/nas1-prodtest-run4/wal/"
docker network create "$net" >/dev/null
docker volume create "$pgv" >/dev/null; docker volume create "$mnv" >/dev/null
docker run --rm -v "$nas:/nas1:ro" -v "$pgv:/pgdata" "$tools" -c '
  set -e; tar -xzf /nas1/db/2026-12-04_235732/base.tar.gz -C /pgdata; rm -f /pgdata/postmaster.pid
  printf "%s\n" "restore_command = '"'"'test -f /backup-nas1/wal/%f.gz && gzip -dc /backup-nas1/wal/%f.gz > %p'"'"'" "recovery_target = '"'"'immediate'"'"'" "recovery_target_action = '"'"'promote'"'"'" >> /pgdata/postgresql.auto.conf
  touch /pgdata/recovery.signal; chown -R 70:70 /pgdata; chmod 700 /pgdata'
docker run -d --name "$pg" --hostname "$pg" --network "$net" -v "$pgv:/var/lib/postgresql/data" -v "$nas:/backup-nas1" \
  -v "D:/edms-project/scripts/backup/infra/wal-archive.sh:/backup-scripts/wal-archive.sh:ro" \
  -e POSTGRES_USER=eqms -e POSTGRES_PASSWORD=eqms -e POSTGRES_DB=eqms-database postgres:17-alpine postgres -c shared_buffers=256MB -c shared_preload_libraries=pg_stat_statements >/dev/null
for i in $(seq 1 60); do [ "$(psqlp -c 'select pg_is_in_recovery()' 2>/dev/null)" = f ] && break; sleep 3; done
psqlp -c "show archive_command" -c "select timeline_id from pg_control_checkpoint()"
# server setup step (as on DEV, BACKUP_P3 slice 2): replication for the eqms role from the backup job's network only
subnet="$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$net")"
docker exec "$pg" sh -c "echo 'host replication eqms $subnet scram-sha-256' >> /var/lib/postgresql/data/pg_hba.conf"
psqlp -c "select pg_reload_conf()" >/dev/null; echo "pg_hba replication rule added for $subnet"
docker run --rm -v "D:/edms-project/backups/dev/nas1:/nas1:ro" -v "$mnv:/data" "$tools" -c 'cp -a /nas1/files/2026-12-05_000724/. /data/ && rm -f /data/.backup-*'
docker run -d --name "$mn" --hostname "$mn" --network "$net" -v "$mnv:/data" -e MINIO_ROOT_USER=eqms-minio -e MINIO_ROOT_PASSWORD=eqms-minio-secret \
  minio/minio:RELEASE.2025-04-22T22-12-26Z server /data >/dev/null
docker run -d --name "$app" --network "$net" alpine sleep 1d >/dev/null
sleep 5

say "P2 nightly backup of the stack, then work and a wrong delete"
docker run --rm --network "$net" -v "$nas:/nas1" -v "$nas:/nas2" -v "D:/edms-project/scripts/backup/infra:/scripts:ro" \
  -e PGHOST="$pg" -e PGUSER=eqms -e PGPASSWORD=eqms -e PGDATABASE=eqms-database -e BACKUP_HOST_LABEL=prodtest "$tools" /scripts/backup-db.sh 2>&1 | tail -2
psqlp -c "create table if not exists zz_restore_probe (tag text primary key, at timestamptz not null default clock_timestamp())" \
      -c "delete from zz_restore_probe" -c "insert into zz_restore_probe(tag) values ('X1-before-T')" >/dev/null
sleep 3
T="$(psqlp -c "select to_char(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS')")"
sleep 3
psqlp -c "insert into zz_restore_probe(tag) values ('X2-after-T')" >/dev/null
before_docs="$(psqlp -c 'select count(*) from documents')"
before_audit="$(psqlp -c 'select count(*) from audit_logs')"
# the wrong delete: audit trail rows of the last 30 days and the probe table emptied
psqlp -c "alter table audit_logs disable trigger user" -c "delete from audit_logs where created_at > now() - interval '30 days'" -c "alter table audit_logs enable trigger user" -c "delete from zz_restore_probe" >/dev/null 2>&1 || true
psqlp -c "select pg_switch_wal()" >/dev/null; sleep 5
echo "T=$T  documents=$before_docs  audit_logs before the delete=$before_audit  after=$(psqlp -c 'select count(*) from audit_logs')  probe rows after=$(psqlp -c 'select count(*) from zz_restore_probe')"

say "P3 production restore to T"
cat > "$root/backups/dev/nas1-prodtest-run4/backup.env" <<EOF
BACKUP_NAS1_HOST_DIR=$nas
PG_CONTAINER=$pg
PG_VOLUME=$pgv
MINIO_CONTAINER=$mn
MINIO_VOLUME=$mnv
APP_CONTAINERS="$app"
PG_WAL_MOUNT=/backup-nas1/wal
PG_SERVICE_HOST=$pg
MINIO_SERVICE_HOST=$mn
POSTGRES_USER=eqms
POSTGRES_PASSWORD=eqms
POSTGRES_DB=eqms-database
MINIO_ROOT_USER=eqms-minio
MINIO_ROOT_PASSWORD=eqms-minio-secret
TOOLS_IMAGE=$tools
ACCEPTED_MISSING_FILE=D:/edms-project/scripts/backup/infra/accepted-missing.dev.txt
EOF
BACKUP_ENV="$root/backups/dev/nas1-prodtest-run4/backup.env" bash "$root/scripts/backup/infra/restore.sh" production --time "$T" --yes 2>&1 | tail -8
echo "probe rows: $(psqlp -c "select string_agg(tag, ',' order by at) from zz_restore_probe")"
echo "audit_logs after restore=$(psqlp -c 'select count(*) from audit_logs') (expected $before_audit)  documents=$(psqlp -c 'select count(*) from documents')"
echo "timeline=$(psqlp -c 'select timeline_id from pg_control_checkpoint()')  app running=$(docker inspect -f '{{.State.Running}}' "$app")"
echo "before-restore volumes: $(docker volume ls -q | grep "${pgv}_before_restore" | tr '\n' ' ')"
psqlp -c "select pg_walfile_name(pg_switch_wal())" >/dev/null; sleep 6
echo "timeline-2 files on the NAS: $(ls "$root/backups/dev/nas1-prodtest-run4/wal" | grep -c '^00000002')  archiver failures: $(psqlp -c 'select failed_count from pg_stat_archiver')"

say "P4 a second production restore, to a time before T -> timeline 3"
T0="$(date -d "$T 2 seconds ago" '+%Y-%m-%d %H:%M:%S')"
BACKUP_ENV="$root/backups/dev/nas1-prodtest-run4/backup.env" bash "$root/scripts/backup/infra/restore.sh" production --time "$T0" --yes 2>&1 | tail -3
echo "probe rows: $(psqlp -c "select coalesce(string_agg(tag, ',' order by at), '(none)') from zz_restore_probe")  timeline=$(psqlp -c 'select timeline_id from pg_control_checkpoint()')"
grep -h "selected new timeline" "$root"/backups/dev/nas1-prodtest-run4/restores/*/postgres.log | tail -2
