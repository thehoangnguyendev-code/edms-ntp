#!/usr/bin/env bash
# Nightly database backup (DEC-BACKUP-2026-12-04-01, 00:00). Runs inside the eqms-backup-job container.
#   1. physical base backup (pg_basebackup, WAL streamed in), checked with pg_verifybackup, kept as base.tar.gz
#      together with its backup_manifest: with the WAL archive it restores to any minute after it (BR-21)
#   2. logical export (pg_dump -Fc), checked by reading its table of contents: restores on another PostgreSQL version
#   3. SHA256SUMS of everything, then the folder takes its final name (a .partial folder is never a backup)
# Nothing is deleted (BR-22). A failed run leaves <stamp>.failed for diagnosis and reports FAILED.
source /scripts/common.sh

started="$(now_iso)"
stamp="$(date +%Y-%m-%d_%H%M%S)"
final="$NAS1/db/$stamp"
work="$final.partial"

fail() {
  local msg="$1"
  log "FAILED: $msg"
  [ -d "$work" ] && mv "$work" "$final.failed" || true
  write_report DB FAILED "$started" "db/$stamp.failed" 0 0 "" "$msg" '{}'
  exit 1
}
trap 'fail "unexpected error at line $LINENO"' ERR

mkdir -p "$NAS1/db"
[ ! -e "$final" ] || fail "db/$stamp already exists"
mkdir "$work"

log "base backup -> $work/base"
pg_basebackup -D "$work/base" -Fp -X stream -c fast -l "eqms-$stamp" -w || fail "pg_basebackup failed"
pg_verifybackup -q "$work/base" || fail "pg_verifybackup found a damaged base backup"
cp "$work/base/backup_manifest" "$work/backup_manifest"
cp "$work/base/backup_label" "$work/backup_label"
tar -C "$work/base" -czf "$work/base.tar.gz" . || fail "packing the base backup failed"
rm -rf "$work/base"
# read the archive back completely: a truncated archive fails here, not at restore time
tar -tzf "$work/base.tar.gz" > /dev/null || fail "base.tar.gz cannot be read back"

log "logical export -> $work/eqms.dump"
pg_dump -Fc -w -f "$work/eqms.dump" || fail "pg_dump failed"
pg_restore -l "$work/eqms.dump" > "$work/eqms.dump.toc" || fail "eqms.dump cannot be read back"

# facts kept with the backup and shown in EQMS
server_version="$(psql -XAtw -c 'show server_version')"
db_size="$(psql -XAtw -c 'select pg_database_size(current_database())')"
start_wal="$(sed -n 's/^START WAL LOCATION: .* (file \([0-9A-F]\{24\}\)).*/\1/p' "$work/backup_label")"
tables="$(grep -c ' TABLE DATA ' "$work/eqms.dump.toc" || true)"

(cd "$work" && sha256sum base.tar.gz backup_manifest backup_label eqms.dump eqms.dump.toc > SHA256SUMS)
sync
mv "$work" "$final"
trap - ERR

size="$(du -sb "$final" | cut -f1)"
sums="$(sha256sum "$final/SHA256SUMS" | cut -d' ' -f1)"
details="$(jq -n --arg serverVersion "$server_version" --argjson databaseBytes "${db_size:-0}" --arg startWal "$start_wal" \
  --argjson tablesWithData "${tables:-0}" --argjson baseBytes "$(stat -c %s "$final/base.tar.gz")" \
  --argjson dumpBytes "$(stat -c %s "$final/eqms.dump")" \
  '{serverVersion:$serverVersion, databaseBytes:$databaseBytes, startWal:$startWal, tablesWithData:$tablesWithData, baseBytes:$baseBytes, dumpBytes:$dumpBytes}')"
write_report DB SUCCESS "$started" "db/$stamp" "$size" 5 "$sums" "base backup and export checked" "$details"
log "done: $final"
