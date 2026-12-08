#!/usr/bin/env bash
# Shared helpers of the server-side backup (DEC-BACKUP-2026-12-04-01). Sourced by the job scripts that run inside the
# eqms-backup-job container. Nothing here deletes a backup (BR-22).
#
# Paths inside the job container:
#   /nas1, /nas2      the two NAS shares (bind mounts)
#   /minio-data       the MinIO data folder, read-only
#   /scripts          these scripts, read-only
# Environment (backup.env): PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE, REPORT_URL REPORT_TOKEN (empty = no report sent),
# BACKUP_HOST_LABEL (the name of the server shown in EQMS).

set -euo pipefail

NAS1="${NAS1:-/nas1}"
NAS2="${NAS2:-/nas2}"
HOST_LABEL="${BACKUP_HOST_LABEL:-$(hostname)}"

log() { printf '%s %s\n' "$(date -Iseconds)" "$*" >&2; }

now_iso() { date -Iseconds; }

# bytes free and total of the file system that holds $1
fs_free_bytes() { df -PB1 "$1" | awk 'NR==2 {print $4}'; }
fs_total_bytes() { df -PB1 "$1" | awk 'NR==2 {print $2}'; }

# Writes a report (JSON) next to the backup and into $NAS1/reports, then sends it to EQMS. A report that cannot be sent is
# kept in $NAS1/reports/pending and sent again by the next run, so a short outage of EQMS loses no report.
# Arguments: kind status started_at location size_bytes file_count checksum message details_json
write_report() {
  local kind="$1" status="$2" started="$3" location="$4" size="${5:-0}" count="${6:-0}" checksum="${7:-}" message="${8:-}" details="${9:-{\}}"
  local finished; finished="$(now_iso)"
  local free total
  free="$(fs_free_bytes "$NAS1" 2>/dev/null || echo 0)"
  total="$(fs_total_bytes "$NAS1" 2>/dev/null || echo 0)"
  mkdir -p "$NAS1/reports/pending"
  local id; id="$(date +%Y%m%d-%H%M%S)-$kind-$(cat /proc/sys/kernel/random/uuid | cut -c1-8)"
  local file="$NAS1/reports/pending/$id.json"
  jq -n --arg reportId "$id" --arg kind "$kind" --arg status "$status" --arg startedAt "$started" --arg finishedAt "$finished" \
        --arg location "$location" --argjson sizeBytes "${size:-0}" --argjson fileCount "${count:-0}" --arg checksum "$checksum" \
        --arg message "$message" --argjson nasFreeBytes "${free:-0}" --argjson nasTotalBytes "${total:-0}" --arg host "$HOST_LABEL" \
        --argjson details "$details" \
        '{reportId:$reportId, kind:$kind, status:$status, startedAt:$startedAt, finishedAt:$finishedAt, location:$location,
          sizeBytes:$sizeBytes, fileCount:$fileCount, checksum:$checksum, message:$message, nasFreeBytes:$nasFreeBytes,
          nasTotalBytes:$nasTotalBytes, host:$host, details:$details}' > "$file.tmp"
  mv "$file.tmp" "$file"
  log "report $kind $status: $message"
  send_pending_reports
}

# Sends every pending report; an accepted one (201 new, 200 already received) moves to $NAS1/reports/sent. A report EQMS
# refuses for its content (400, 409, 422) can never be accepted, so it moves to $NAS1/reports/rejected with the answer
# beside it, instead of blocking the queue for ever. Anything else (EQMS down, 401 wrong key, 403 address not allowed)
# keeps it pending: it is sent again once the setting is right. Never fails the job.
send_pending_reports() {
  [ -n "${REPORT_URL:-}" ] || { log "REPORT_URL is empty: reports are kept in $NAS1/reports/pending"; return 0; }
  mkdir -p "$NAS1/reports/sent" "$NAS1/reports/rejected"
  local f code answer
  for f in "$NAS1"/reports/pending/*.json; do
    [ -e "$f" ] || continue
    answer="$f.answer"
    code="$(curl -sS -m 30 -o "$answer" -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
              -H "X-Backup-Report-Token: ${REPORT_TOKEN:-}" --data-binary @"$f" "$REPORT_URL" 2>/dev/null || echo 000)"
    case "$code" in
      200|201)
        mv "$f" "$NAS1/reports/sent/"; rm -f "$answer" ;;
      400|409|422)
        mv "$f" "$NAS1/reports/rejected/"; mv "$answer" "$NAS1/reports/rejected/$(basename "$f").answer"
        log "report $(basename "$f") REFUSED by EQMS ($code): moved to reports/rejected" ;;
      *)
        rm -f "$answer"; log "report $(basename "$f") not sent yet (HTTP $code); it stays pending" ;;
    esac
  done
  return 0
}

# After a production restore the database no longer holds the reports EQMS received after the restore point, while their
# files are already in reports/sent and would never be sent again. Every sent report the restored database does not know
# goes back to reports/pending. Comparing ids (not times) covers --time, --time end, a nightly backup and late senders.
# EQMS answers "duplicate" to a report it already has, so sending one twice is harmless.
# Argument: a file with one source_report_id per line, as the restored database holds them (empty = it holds none).
requeue_lost_reports() {
  local known="$1" f id n=0
  [ -f "$known" ] || { log "no list of known reports ($known): nothing requeued"; return 1; }
  mkdir -p "$NAS1/reports/pending"
  declare -A have=()
  while IFS= read -r id || [ -n "$id" ]; do
    id="${id%$''}"
    [ -n "$id" ] && have["$id"]=1
  done < "$known"
  for f in "$NAS1"/reports/sent/*.json; do
    [ -e "$f" ] || continue
    id="$(basename "$f" .json)"
    [ -n "${have[$id]:-}" ] && continue
    mv "$f" "$NAS1/reports/pending/"; n=$((n + 1))
    log "report $id is not in the restored database: back to reports/pending"
  done
  log "$n report(s) requeued after the restore"
}

# Every file the database refers to in the object store: bucket|key|version|sha256 (references.sql, shared with
# verify-restore.sh so both check the same list).
references_sql() { cat /scripts/references.sql; }
