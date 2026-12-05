#!/usr/bin/env bash
# Continues prodtest.sh on the same separate stack (never the running DEV EQMS).
#   P6  negative: MinIO loses a bucket, restore --time end with --files keep -> the check FAILS, the application stays stopped
#   P7  restore --time end --files <snapshot>: the latest row (X3, written after every backup) is back, MinIO is replaced
#       (its damaged state kept in a before-restore volume), the check passes, the application runs again
set -uo pipefail
export MSYS_NO_PATHCONV=1
root=/d/edms-project
nasdir="$root/backups/dev/nas1-prodtest-run4"
pg=eqms-prodtest-pg; mn=eqms-prodtest-minio; app=eqms-prodtest-app; mnv=eqms_prodtest_minio
tools=eqms-backup-job:local
psqlp() { docker exec -e PGPASSWORD=eqms "$pg" psql -XAt -U eqms -d eqms-database "$@"; }
say() { printf '\n### %s\n' "$*"; }
snap=2026-12-05_000724

say "setup: files snapshot on the test NAS, row X3 written after every backup"
[ -d "$nasdir/files/$snap" ] || cp -a "$root/backups/dev/nas1/files/$snap" "$nasdir/files/"
echo "snapshot complete marker: $(test -f "$nasdir/files/$snap/.backup-complete" && echo yes || echo NO)"
psqlp -c "insert into zz_restore_probe(tag) values ('X3-latest')" >/dev/null
echo "probe rows now: $(psqlp -c "select string_agg(tag, ',' order by at) from zz_restore_probe")"

say "P6 negative: bucket eqms-gmp-revisions lost in MinIO, restore with --files keep"
docker stop "$mn" >/dev/null
docker run --rm -v "$mnv:/data" "$tools" -c 'rm -rf /data/eqms-gmp-revisions && echo "bucket folder removed"'
docker start "$mn" >/dev/null; sleep 5
BACKUP_ENV="$nasdir/backup.env" bash "$root/scripts/backup/infra/restore.sh" production --time end --files keep --yes > /tmp/p6.out 2>&1
echo "exit=$?"
grep -E 'WAL archived|files:|result:|VERIFICATION|starting the application' /tmp/p6.out
echo "app running=$(docker inspect -f '{{.State.Running}}' "$app")  probe rows: $(psqlp -c "select string_agg(tag, ',' order by at) from zz_restore_probe")"

say "P7 restore --time end --files $snap"
BACKUP_ENV="$nasdir/backup.env" bash "$root/scripts/backup/infra/restore.sh" production --time end --files "$snap" --yes > /tmp/p7.out 2>&1
echo "exit=$?"
grep -E 'mode=|WAL archived|replacing MinIO|files:|result:|starting the application|DONE' /tmp/p7.out
echo "app running=$(docker inspect -f '{{.State.Running}}' "$app")  probe rows: $(psqlp -c "select string_agg(tag, ',' order by at) from zz_restore_probe")  timeline=$(psqlp -c 'select timeline_id from pg_control_checkpoint()')"
echo "MinIO before-restore volumes: $(docker volume ls -q | grep "${mnv}_before_restore" | tr '\n' ' ')"
docker run --rm -v "$(docker volume ls -q | grep "${mnv}_before_restore" | tail -1):/d:ro" "$tools" -c 'echo "damaged copy kept, eqms-gmp-revisions present in it: $(test -d /d/eqms-gmp-revisions && echo yes || echo no)"'
last="$(ls -d "$nasdir"/restores/* | tail -1)"
grep -h 'no recovery target\|recovery stopping\|redo done\|selected new timeline' "$last/postgres.log" | tail -3
cat /tmp/p6.out /tmp/p7.out > /dev/null
