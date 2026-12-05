#!/usr/bin/env bash
# Checks a restored EQMS (DEC-BACKUP-2026-12-04-01): the database opens and is out of recovery, and every file the database
# refers to is in the restored MinIO at the exact version id the database names, with the SHA-256 the database stored.
# Runs inside the eqms-backup-job container, on the network of the restored database and MinIO.
#   verify-restore.sh --minio-url http://host:9000 --out /evidence [--content all|none] [--accepted-missing FILE]
# --accepted-missing: a file of "bucket/key@version" lines that QA has accepted as known gaps, each with its reason on a
# "# ..." line above it. A missing file on that list is counted apart and gives PASSED_WITH_EXCEPTIONS, never PASSED.
# Environment: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE, MINIO_USER MINIO_PASSWORD.
# Result: PASSED, PASSED_WITH_EXCEPTIONS or FAILED (exit 1 only for FAILED). Writes verify.json and verify.log into --out.
set -euo pipefail

minio_url=""; out=""; content="all"; accepted=""
while [ $# -gt 0 ]; do
  case "$1" in
    --minio-url) minio_url="$2"; shift 2 ;;
    --out) out="$2"; shift 2 ;;
    --content) content="$2"; shift 2 ;;
    --accepted-missing) accepted="$2"; shift 2 ;;
    *) echo "unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$minio_url" ] && [ -n "$out" ] || { echo "usage: verify-restore.sh --minio-url URL --out DIR [--content all|none] [--accepted-missing FILE]" >&2; exit 2; }
[ -z "$accepted" ] || [ -f "$accepted" ] || { echo "accepted-missing file $accepted not found" >&2; exit 2; }
mkdir -p "$out"
logf="$out/verify.log"
: > "$logf"
say() { printf '%s %s\n' "$(date -Iseconds)" "$*" | tee -a "$logf" >&2; }
is_accepted() { [ -n "$accepted" ] && grep -v '^#' "$accepted" | grep -qxF "$1"; }

export MC_CONFIG_DIR="$(mktemp -d)"
mcli alias set rst "$minio_url" "$MINIO_USER" "$MINIO_PASSWORD" > /dev/null

# 1. the database
in_recovery="$(psql -XAtw -c 'select pg_is_in_recovery()')"
[ "$in_recovery" = "f" ] || { say "FAIL the database is still in recovery"; exit 1; }
server_version="$(psql -XAtw -c 'show server_version')"
last_audit="$(psql -XAtw -c "select coalesce(to_char(max(created_at) at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS'), '') from audit_logs")"
counts="$(psql -XAtw -F '|' -c "select 'documents', count(*) from documents union all select 'document_revisions', count(*) from document_revisions
  union all select 'controlled_copies', count(*) from controlled_copies union all select 'audit_logs', count(*) from audit_logs
  union all select 'electronic_signatures', count(*) from electronic_signatures union all select 'app_users', count(*) from app_users")"
say "database: PostgreSQL $server_version, last Audit Trail entry $last_audit (UTC+7)"
while IFS='|' read -r t n; do say "  $t: $n rows"; done <<< "$counts"

# 2. every referenced file at its version, and its content where the database holds a SHA-256
refs_sql="$(cat "$(dirname "$0")/references.sql")"
checked=0; missing=0; accepted_missing=0; differs=0; content_checked=0
: > "$out/missing.txt"; : > "$out/accepted-missing.txt"; : > "$out/differs.txt"
while IFS='|' read -r bucket key version checksum uri; do
  checked=$((checked + 1))
  [ "$uri" = t ] && key="$(printf '%b' "${key//%/\\x}")"
  ref="$bucket/$key@$version"
  vflag=()
  if [ -n "$version" ] && [ "$version" != "null" ]; then vflag=(--version-id "$version"); fi
  if ! mcli stat "${vflag[@]}" "rst/$bucket/$key" > /dev/null 2>&1; then
    if is_accepted "$ref"; then
      accepted_missing=$((accepted_missing + 1)); printf '%s\n' "$ref" >> "$out/accepted-missing.txt"
    else
      missing=$((missing + 1)); printf '%s\n' "$ref" >> "$out/missing.txt"
    fi
    continue
  fi
  if [ "$content" = "all" ] && [[ "$checksum" =~ ^[0-9a-fA-F]{64}$ ]]; then
    content_checked=$((content_checked + 1))
    actual="$(mcli cat "${vflag[@]}" "rst/$bucket/$key" | sha256sum | cut -d' ' -f1)"
    if [ "${actual,,}" != "${checksum,,}" ]; then
      differs=$((differs + 1)); printf '%s expected %s got %s\n' "$ref" "$checksum" "$actual" >> "$out/differs.txt"
    fi
  fi
done < <(psql -XAtw -F '|' -c "$refs_sql")
say "files: $checked references, $missing missing, $accepted_missing missing but accepted, $content_checked contents checked, $differs with other content"

result="PASSED"
[ "$accepted_missing" -eq 0 ] || result="PASSED_WITH_EXCEPTIONS"
{ [ "$missing" -eq 0 ] && [ "$differs" -eq 0 ]; } || result="FAILED"
jq -n --arg result "$result" --arg serverVersion "$server_version" --arg lastAuditEntry "$last_audit" \
  --argjson referenced "$checked" --argjson missing "$missing" --argjson acceptedMissing "$accepted_missing" \
  --argjson contentChecked "$content_checked" --argjson differs "$differs" --arg rowCounts "$counts" \
  '{result:$result, serverVersion:$serverVersion, lastAuditEntry:$lastAuditEntry, referenced:$referenced, missing:$missing,
    acceptedMissing:$acceptedMissing, contentChecked:$contentChecked, differs:$differs,
    rowCounts:($rowCounts | split("\n") | map(split("|") | {(.[0]):(.[1]|tonumber)}) | add)}' > "$out/verify.json"
say "result: $result"
[ "$result" != "FAILED" ]
