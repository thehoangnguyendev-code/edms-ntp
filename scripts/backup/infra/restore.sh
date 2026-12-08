#!/usr/bin/env bash
# Restore of EQMS from the NAS (DEC-BACKUP-2026-12-04-01). Run by IT on the server, never from the EQMS screens.
#
#   restore.sh rehearsal  [--db STAMP|latest] [--time "YYYY-MM-DD HH:MM:SS"] [--files STAMP|latest] [--keep]
#   restore.sh production [--db STAMP|latest] [--time "YYYY-MM-DD HH:MM:SS"|end] [--files STAMP|latest|keep] [--yes]
#
# --time is in UTC+7 and restores the database to that second (base backup + WAL, BR-21); "--time end" replays every WAL
# segment on the NAS (the latest state the NAS holds: the usual choice after losing the server); without --time the
# database is the chosen nightly backup as it was when the backup ended. --files: the MinIO snapshot; "keep" (production default) leaves the running MinIO as it is, which is
# right whenever MinIO itself is intact, because it already holds every version the restored database names.
#
# rehearsal: builds a separate database and MinIO on an isolated network, restores into them, runs verify-restore.sh and
# writes the evidence to NAS1/rehearsals/<time>/. The running EQMS and the NAS are not written to (the NAS is read-only).
# production: stops the application, keeps the current database (and MinIO, if replaced) in a "before-restore" volume,
# restores, verifies, and starts the application only when the check passed. Evidence in NAS1/restores/<time>/.
#
# Settings come from backup.env next to this script (see backup.env.example).
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash on the DEV laptop: keep container paths as written

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${BACKUP_ENV:-$here/backup.env}"

mode="${1:-}"; shift || true
db_choice="latest"; files_choice=""; target_time=""; keep=0; yes=0
while [ $# -gt 0 ]; do
  case "$1" in
    --db) db_choice="$2"; shift 2 ;;
    --files) files_choice="$2"; shift 2 ;;
    --time) target_time="$2"; shift 2 ;;
    --keep) keep=1; shift ;;
    --yes) yes=1; shift ;;
    *) echo "unknown argument $1" >&2; exit 2 ;;
  esac
done
case "$mode" in rehearsal|production) ;; *) sed -n '2,20p' "$0"; exit 2 ;; esac
[ -n "$files_choice" ] || { [ "$mode" = production ] && files_choice=keep || files_choice=latest; }
[ "$mode" = rehearsal ] && [ "$files_choice" = keep ] && { echo "a rehearsal needs a files snapshot, not keep" >&2; exit 2; }

if [ -n "$target_time" ] && [ "$target_time" != end ]; then
  [[ "$target_time" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}\ [0-9]{2}:[0-9]{2}:[0-9]{2}$ ]]     || { echo "--time must be \"YYYY-MM-DD HH:MM:SS\" (UTC+7)" >&2; exit 2; }
  now_utc7="$(date -u -d '+7 hours' '+%Y-%m-%d %H:%M:%S')"
  [[ "$target_time" < "$now_utc7" ]] || { echo "--time $target_time is not in the past (now $now_utc7 UTC+7)" >&2; exit 2; }
fi
ts="$(date +%Y%m%d-%H%M%S)"
started="$(date -Iseconds)"
nas1="$BACKUP_NAS1_HOST_DIR"
tools="${TOOLS_IMAGE:-eqms-backup-job:local}"
log() { printf '%s %s\n' "$(date -Iseconds)" "$*" | tee -a "$evidence_host/restore.log" >&2; }
tool() { docker run --rm "$@"; }

evidence_rel="$([ "$mode" = rehearsal ] && echo rehearsals || echo restores)/$ts"
evidence_host="$nas1/$evidence_rel"
mkdir -p "$evidence_host"

# ---- choose the database backup -------------------------------------------------------------------------------------
list_db() { ls -1d "$nas1"/db/20??-??-??_?????? 2>/dev/null | xargs -r -n1 basename | sort; }
if [ "$db_choice" = latest ]; then
  if [ -n "$target_time" ] && [ "$target_time" != end ]; then
    # the newest backup that started before the target time ("2026-12-04 10:00:00" vs "2026-12-04_000000")
    tkey="$(echo "$target_time" | sed 's/ /_/; s/://g')"
    db_choice="$(list_db | awk -v t="$tkey" '$0 < t' | tail -1)"
  else
    db_choice="$(list_db | tail -1)"
  fi
fi
[ -n "$db_choice" ] && [ -f "$nas1/db/$db_choice/base.tar.gz" ] || { log "no usable database backup ($db_choice)"; exit 1; }
if [ "$files_choice" = latest ]; then
  files_choice=""
  for d in "$nas1"/files/20??-??-??_??????; do [ -f "$d/.backup-complete" ] && files_choice="$(basename "$d")"; done
fi
if [ "$files_choice" != keep ]; then
  [ -n "$files_choice" ] && [ -f "$nas1/files/$files_choice/.backup-complete" ] && [ -f "$nas1/files/$files_choice/.minio.sys/format.json" ]     || { log "no complete files snapshot ($files_choice)"; exit 1; }
fi
log "mode=$mode database=$db_choice target_time=${target_time:-'(end of the backup)'} files=$files_choice"

# the checksums of the chosen backup must hold before anything is written
tool -v "$nas1:/nas1:ro" "$tools" -c "cd /nas1/db/$db_choice && sha256sum -c --quiet SHA256SUMS" \
  || { log "the backup db/$db_choice fails its SHA256SUMS: stopped"; exit 1; }
log "db/$db_choice checksums OK"

# ---- fill a PostgreSQL volume from the backup ------------------------------------------------------------------------
# $1 volume, $2 wal path seen by the restored server, $3 archive_mode of the restored server (off for a rehearsal)
fill_pg_volume() {
  local vol="$1" walpath="$2" archive="$3"
  local target_conf
  if [ "$target_time" = end ]; then
    target_conf="# no recovery target: every WAL segment on the NAS is replayed (--time end)"
  elif [ -n "$target_time" ]; then
    target_conf="recovery_target_time = '$target_time+07'"$'\n'"recovery_target_action = 'promote'"
  else
    target_conf="recovery_target = 'immediate'"$'\n'"recovery_target_action = 'promote'"
  fi
  tool -v "$nas1:/nas1:ro" -v "$vol:/pgdata" -e DB="$db_choice" -e WALPATH="$walpath" -e ARCHIVE="$archive" -e TARGET="$target_conf" "$tools" -c '
    set -euo pipefail
    find /pgdata -mindepth 1 -delete
    tar -xzf "/nas1/db/$DB/base.tar.gz" -C /pgdata
    pg_verifybackup -q -n /pgdata
    rm -f /pgdata/postmaster.pid
    # A backup taken after an earlier restore still holds that restore'"'"'s settings (PostgreSQL leaves them in
    # postgresql.auto.conf). Two recovery targets stop PostgreSQL from starting, so the old ones are taken out first.
    old_settings="^[[:space:]]*(restore_command|recovery_target[a-z_]*|recovery_end_command|archive_cleanup_command)[[:space:]]*="
    if grep -Eq "$old_settings|^# --- restore of " /pgdata/postgresql.auto.conf; then
      echo "settings of an earlier restore removed from postgresql.auto.conf:" >&2
      grep -E "$old_settings|^# --- restore of " /pgdata/postgresql.auto.conf >&2
      grep -Ev "$old_settings|^# --- restore of " /pgdata/postgresql.auto.conf > /tmp/auto.conf
      cat /tmp/auto.conf > /pgdata/postgresql.auto.conf
    fi
    {
      echo "# --- restore of $(date -Iseconds) from db/$DB (restore.sh) ---"
      echo "restore_command = '"'"'test -f $WALPATH/%f.gz && gzip -dc $WALPATH/%f.gz > %p'"'"'"
      echo "$TARGET"
      [ "$ARCHIVE" = off ] && echo "archive_mode = off"
    } >> /pgdata/postgresql.auto.conf
    touch /pgdata/recovery.signal
    chown -R 70:70 /pgdata && chmod 700 /pgdata'
}

wait_recovered() { # $1 container; waits until the server accepts connections and has left recovery
  local c="$1" i
  for i in $(seq 1 360); do
    if docker exec "$c" sh -c 'pg_isready -q -U "$POSTGRES_USER" 2>/dev/null || pg_isready -q' >/dev/null 2>&1; then
      if [ "$(docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" "$c" psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c 'select pg_is_in_recovery()' 2>/dev/null)" = "f" ]; then
        return 0
      fi
    fi
    if [ "$(docker inspect -f '{{.State.Running}}' "$c")" != "true" ]; then return 1; fi
    sleep 5
  done
  return 1
}

run_verify() { # $1 network, $2 pg host, $3 minio url
  tool --network "$1" -v "$here:/scripts:ro" -v "$evidence_host:/evidence" \
    -e PGHOST="$2" -e PGPORT=5432 -e PGUSER="$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" -e PGDATABASE="$POSTGRES_DB" \
    -e MINIO_USER="$MINIO_ROOT_USER" -e MINIO_PASSWORD="$MINIO_ROOT_PASSWORD" \
    ${ACCEPTED_MISSING_FILE:+-v "$ACCEPTED_MISSING_FILE:/accepted-missing.txt:ro"} \
    "$tools" /scripts/verify-restore.sh --minio-url "$3" --out /evidence ${ACCEPTED_MISSING_FILE:+--accepted-missing /accepted-missing.txt}
}

# PASSED, PASSED_WITH_EXCEPTIONS or FAILED, as verify-restore.sh wrote it (no jq on the host)
verify_result() { sed -n 's/.*"result": *"\([A-Z_]*\)".*/\1/p' "$evidence_host/verify.json" 2>/dev/null | head -1; }

record() { # restore.json for EQMS and the people; written by jq inside the tools container (the host may have no jq)
  tool -v "$evidence_host:/e" -e MODE="$mode" -e DB="db/$db_choice" -e TT="$target_time" -e FILES="$files_choice" -e RESULT="$1" \
    -e STARTED="$started" -e NOTE="$2" "$tools" -c \
    'jq -n --arg mode "$MODE" --arg database "$DB" --arg targetTime "$TT" --arg files "$FILES" --arg result "$RESULT" \
       --arg startedAt "$STARTED" --arg finishedAt "$(date -Iseconds)" --arg note "$NOTE" \
       "{mode:\$mode, database:\$database, targetTime:\$targetTime, files:\$files, result:\$result, startedAt:\$startedAt, finishedAt:\$finishedAt, note:\$note}" > /e/restore.json'
  report_restore "$1" "$2"
}

# The RESTORE report to EQMS: restore.json and the figures of verify.json (when the check ran), through write_report of
# common.sh, so an unsent report waits in NAS1/reports/pending like the nightly ones. EQMS keeps these facts as they came;
# a person then records the restore there and another person decides on it. A report that cannot be sent never changes
# the outcome of the restore. After a production restore the application has just started, so EQMS is waited for (up to
# REPORT_WAIT_SECONDS, default 180).
report_restore() { # $1 result, $2 note
  local rnet wait=0
  rnet="${REPORT_NETWORK:-$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$PG_CONTAINER" 2>/dev/null | cut -d' ' -f1)}"
  [ "$mode" = production ] && [ "$1" != FAILED ] && wait="${REPORT_WAIT_SECONDS:-180}"
  tool ${rnet:+--network "$rnet"} -v "$nas1:/nas1" -v "$here:/scripts:ro" -v "$evidence_host:/e:ro" \
    -e REPORT_URL="${REPORT_URL:-}" -e REPORT_TOKEN="${REPORT_TOKEN:-}" -e BACKUP_HOST_LABEL="${BACKUP_HOST_LABEL:-}" \
    -e RESULT="$1" -e NOTE="$2" -e STARTED="$started" -e LOC="$evidence_rel" -e WAIT="$wait" "$tools" -c '
      source /scripts/common.sh
      details="$(if [ -f /e/verify.json ]; then jq -cs ".[1] + .[0] | del(.result, .note, .startedAt, .finishedAt)" /e/restore.json /e/verify.json;
                 else jq -c "del(.result, .note, .startedAt, .finishedAt)" /e/restore.json; fi)"
      write_report RESTORE "$RESULT" "$STARTED" "$LOC" 0 0 "" "$NOTE" "$details"
      waited=0
      while [ -n "$REPORT_URL" ] && [ "$waited" -lt "$WAIT" ] && compgen -G "$NAS1/reports/pending/*-RESTORE-*.json" >/dev/null; do
        sleep 10; waited=$((waited + 10)); send_pending_reports
      done' || log "the RESTORE report could not be written; restore.json in $evidence_rel holds the facts"
}


# Reports EQMS received after the restore point are not in the restored database: put them back in the queue
# (requeue_lost_reports in common.sh). Never changes the outcome of the restore; the list used is kept as evidence.
requeue_reports() {
  local list="$evidence_host/reports-known-after-restore.txt"
  if pgq 'select source_report_id from backup_reports order by 1' > "$list"      && tool -v "$nas1:/nas1" -v "$here:/scripts:ro" -v "$evidence_host:/e:ro" "$tools" -c           'source /scripts/common.sh; requeue_lost_reports /e/reports-known-after-restore.txt' 2>&1 | tee -a "$evidence_host/restore.log" >&2; then
    return 0
  fi
  log "WARNING: the reports could not be requeued. Move the files of NAS1/reports/sent back to NAS1/reports/pending by hand (EQMS ignores the ones it has)."
}

# =========================================== rehearsal ================================================================
if [ "$mode" = rehearsal ]; then
  net="eqms-rehearsal-$ts"; pgc="eqms-rehearsal-pg-$ts"; mnc="eqms-rehearsal-minio-$ts"
  pgv="eqms_rehearsal_pg_$ts"; mnv="eqms_rehearsal_minio_$ts"
  cleanup() {
    [ "$keep" = 1 ] && { log "kept for inspection: containers $pgc $mnc, volumes $pgv $mnv, network $net"; return; }
    docker rm -f "$pgc" "$mnc" >/dev/null 2>&1 || true
    docker volume rm "$pgv" "$mnv" >/dev/null 2>&1 || true
    docker network rm "$net" >/dev/null 2>&1 || true
  }
  trap cleanup EXIT
  docker network create --internal "$net" >/dev/null
  docker volume create "$pgv" >/dev/null; docker volume create "$mnv" >/dev/null

  log "restoring the database into $pgv"
  fill_pg_volume "$pgv" /restore-wal off
  docker run -d --name "$pgc" --network "$net" --network-alias rehearsal-pg -v "$pgv:/var/lib/postgresql/data" -v "$nas1/wal:/restore-wal:ro" \
    -e POSTGRES_USER="$POSTGRES_USER" -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -e POSTGRES_DB="$POSTGRES_DB" "${PG_IMAGE:-postgres:17-alpine}" >/dev/null
  if ! wait_recovered "$pgc"; then
    docker logs "$pgc" > "$evidence_host/postgres.log" 2>&1 || true
    log "the database did not finish recovery (see postgres.log)"; record FAILED "database recovery failed"; exit 1
  fi
  docker logs "$pgc" > "$evidence_host/postgres.log" 2>&1 || true
  grep -E "recovery stopping|consistent recovery state|redo done|selected new timeline|archive recovery complete" "$evidence_host/postgres.log" | tee -a "$evidence_host/restore.log" >&2 || true

  log "copying files/$files_choice into $mnv"
  tool -v "$nas1:/nas1:ro" -v "$mnv:/data" "$tools" -c "cp -a /nas1/files/$files_choice/. /data/ && rm -f /data/.backup-*"
  docker run -d --name "$mnc" --network "$net" --network-alias rehearsal-minio -v "$mnv:/data" \
    -e MINIO_ROOT_USER="$MINIO_ROOT_USER" -e MINIO_ROOT_PASSWORD="$MINIO_ROOT_PASSWORD" "${MINIO_IMAGE:-minio/minio:RELEASE.2025-04-22T22-12-26Z}" server /data >/dev/null
  for i in $(seq 1 60); do docker exec "$mnc" curl -fsS http://localhost:9000/minio/health/live >/dev/null 2>&1 && break; sleep 2; done

  if run_verify "$net" rehearsal-pg http://rehearsal-minio:9000; then
    r="$(verify_result)"; record "$r" "rehearsal restore verified"; log "REHEARSAL $r, evidence in $evidence_rel"
  else
    record FAILED "verification failed, see verify.log"; log "REHEARSAL FAILED, evidence in $evidence_rel"; exit 1
  fi
  exit 0
fi

# =========================================== production ===============================================================
if [ "$yes" != 1 ]; then
  echo "PRODUCTION RESTORE: the application stops; the database becomes db/$db_choice${target_time:+ up to $target_time}."
  echo "Everything after that point is lost from the running system (it stays in the before-restore volume)."
  read -r -p "Type RESTORE to continue: " answer
  [ "$answer" = RESTORE ] || { echo "stopped"; exit 1; }
fi
net="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$PG_CONTAINER" | cut -d' ' -f1)"
log "stopping the application: $APP_CONTAINERS"
# shellcheck disable=SC2086
docker stop $APP_CONTAINERS >/dev/null

# With the application stopped, bring the WAL on the NAS up to this moment: one empty transaction (a commit record with
# the time of now, so a target time before now can always be reached), a WAL switch, and a wait until the archive holds
# that segment. Without it the last WAL segment would be only in the before-restore volume, and PostgreSQL stops with
# "recovery ended before configured recovery target was reached" for a time inside it.
pgq() { docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" "$PG_CONTAINER" psql -XAtq -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"; }
if [ "$(docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null)" = true ] && [ "$(pgq 'select pg_is_in_recovery()' 2>/dev/null)" = f ]; then
  pgq 'select txid_current()' >/dev/null
  last_seg="$(pgq 'select pg_walfile_name(pg_switch_wal())')"
  archived=0
  for i in $(seq 1 60); do
    done_seg="$(pgq 'select last_archived_wal from pg_stat_archiver')"
    # names of one timeline sort in WAL order; a later timeline sorts after
    if [ -n "$done_seg" ] && [[ ! "${done_seg:0:24}" < "$last_seg" ]]; then archived=1; break; fi
    sleep 2
  done
  if [ "$archived" != 1 ]; then
    log "the WAL archive did not take segment $last_seg within 2 minutes (last archived: ${done_seg:-none}). Nothing was changed; the application is started again. Check the archive (pg_stat_archiver) first."
    # shellcheck disable=SC2086
    docker start $APP_CONTAINERS >/dev/null
    record FAILED "WAL archive not current; nothing changed"; exit 1
  fi
  log "WAL archived up to $last_seg (the moment the application stopped)"
else
  log "WARNING: the database is not running, so its last WAL segment could not be archived. It stays only in the before-restore volume."
fi
docker stop "$PG_CONTAINER" >/dev/null

before="${PG_VOLUME}_before_restore_$ts"
log "keeping the current database in volume $before"
docker volume create "$before" >/dev/null
tool -v "$PG_VOLUME:/from:ro" -v "$before:/to" "$tools" -c "cp -a /from/. /to/"

log "restoring the database into $PG_VOLUME"
fill_pg_volume "$PG_VOLUME" "${PG_WAL_MOUNT:-/backup-nas1/wal}" on
docker start "$PG_CONTAINER" >/dev/null
if ! wait_recovered "$PG_CONTAINER"; then
  docker logs --since 30m "$PG_CONTAINER" > "$evidence_host/postgres.log" 2>&1 || true
  reached="$(grep -o 'last completed transaction was at log time .*' "$evidence_host/postgres.log" | tail -1 || true)"
  grep -q 'recovery ended before configured recovery target was reached' "$evidence_host/postgres.log"     && log "the WAL on the NAS ends before $target_time (${reached:-no transaction found}, UTC). Choose an earlier --time."
  log "the database did not finish recovery. The application stays stopped. Previous database: volume $before"
  record FAILED "database recovery failed; previous database in $before"; exit 1
fi
docker logs --since 30m "$PG_CONTAINER" > "$evidence_host/postgres.log" 2>&1 || true
# before the check: a restore that fails it has changed the database all the same
requeue_reports

if [ "$files_choice" != keep ]; then
  mbefore="${MINIO_VOLUME}_before_restore_$ts"
  log "replacing MinIO with files/$files_choice; current data kept in $mbefore"
  docker stop "$MINIO_CONTAINER" >/dev/null
  docker volume create "$mbefore" >/dev/null
  tool -v "$MINIO_VOLUME:/from:ro" -v "$mbefore:/to" "$tools" -c "cp -a /from/. /to/"
  tool -v "$nas1:/nas1:ro" -v "$MINIO_VOLUME:/data" "$tools" -c "rsync -a --delete --exclude '/.backup-*' /nas1/files/$files_choice/ /data/"
  docker start "$MINIO_CONTAINER" >/dev/null
  sleep 5
fi

minio_host="$(docker inspect -f '{{.Config.Hostname}}' "$MINIO_CONTAINER")"
pg_host="$(docker inspect -f '{{.Config.Hostname}}' "$PG_CONTAINER")"
if run_verify "$net" "${PG_SERVICE_HOST:-$pg_host}" "http://${MINIO_SERVICE_HOST:-$minio_host}:9000"; then
  log "verification passed; starting the application"
  # shellcheck disable=SC2086
  docker start $APP_CONTAINERS >/dev/null
  record "$(verify_result)" "previous database in $before"
  log "PRODUCTION RESTORE DONE. Record it in EQMS (Backup & Restore > Restore Records) for QA sign-off."
else
  record FAILED "verification failed; application left stopped; previous database in $before"
  log "VERIFICATION FAILED: the application stays stopped. Previous database: volume $before. See verify.log"
  exit 1
fi
