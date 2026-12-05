#!/usr/bin/env bash
# Nightly copy of the MinIO data folder (DEC-BACKUP-2026-12-04-01, 00:30, after the database).
# The whole folder is copied, not the objects through the S3 API: the database stores the version id of each file
# (source_storage_version_id and 7 more columns) and only the folder keeps those ids, every older version and the
# Object Lock settings. Each night is a full snapshot; unchanged files are hard links to the night before (rsync
# --link-dest), so a night costs only what changed. rsync writes a changed file as a new file, never in place, so an
# older snapshot is never altered. Nothing is deleted (BR-22).
# A snapshot is written under its final name and counts only when it holds .backup-complete, written last; a folder
# without it is unfinished and is never used. (Renaming a folder of many files fails on some shares, so no rename.)
#
# Then a light check: every file the database refers to must have its object folder (xl.meta) in the snapshot. The full
# check by version id and content needs a running MinIO and is done by restore.sh (rehearsal).
source /scripts/common.sh

started="$(now_iso)"
stamp="$(date +%Y-%m-%d_%H%M%S)"
work="$NAS1/files/$stamp"
src="${MINIO_DATA:-/minio-data}"

fail() {
  local msg="$1"
  log "FAILED: $msg"
  [ -d "$work" ] && printf '%s\n' "$msg" > "$work/.backup-failed" || true
  write_report FILES FAILED "$started" "files/$stamp" 0 0 "" "$msg" '{}'
  exit 1
}
trap 'fail "unexpected error at line $LINENO"' ERR

[ -f "$src/.minio.sys/format.json" ] || fail "$src is not a MinIO data folder"
mkdir -p "$NAS1/files"
prev=""
for d in "$NAS1"/files/20??-??-??_??????; do [ -f "$d/.backup-complete" ] && prev="$d"; done
[ ! -e "$work" ] || fail "files/$stamp already exists"
mkdir "$work"

log "copy $src -> $work${prev:+ (unchanged files linked to $(basename "$prev"))}"
# MinIO's own temporary area is not data; everything else is (bucket metadata and Object Lock settings included)
rsync -a --itemize-changes --exclude '/.minio.sys/tmp/' --exclude '/.minio.sys/multipart/' --exclude '/.backup-*' \
  ${prev:+--link-dest="$prev"} "$src/" "$work/" > "$work/.backup-itemize.txt" || fail "rsync of the MinIO folder failed"

# files new or changed tonight, with their SHA-256 (kept for the NAS copy check)
grep '^>f' "$work/.backup-itemize.txt" | cut -d' ' -f2- > "$work/.backup-changed.txt" || true
(cd "$work" && tr '\n' '\0' < .backup-changed.txt | xargs -0 -r sha256sum) > "$work/.backup-SHA256SUMS-changed"

# light reference check (object folder present)
missing=0; checked=0
missing_list="$work/.backup-missing-references.txt"
: > "$missing_list"
while IFS='|' read -r bucket key version uri; do
  [ -n "$bucket" ] && [ -n "$key" ] || continue
  [ "$uri" = t ] && key="$(printf '%b' "${key//%/\\x}")"
  checked=$((checked + 1))
  if [ ! -f "$work/$bucket/$key/xl.meta" ]; then
    missing=$((missing + 1))
    printf '%s/%s@%s\n' "$bucket" "$key" "$version" >> "$missing_list"
  fi
done < <(psql -XAtw -F '|' -c "$(references_sql)" | cut -d'|' -f1,2,3,5 | sort -u)

count="$(find "$work" -type f ! -name '.backup-*' | wc -l)"
size="$(du -sb "$work" | cut -f1)"
changed="$(wc -l < "$work/.backup-changed.txt")"
sums="$(sha256sum "$work/.backup-SHA256SUMS-changed" | cut -d' ' -f1)"
sync
jq -n --arg finishedAt "$(now_iso)" --argjson files "$count" --argjson changedFiles "$changed" --arg linkedTo "$(basename "${prev:-none}")" \
  '{finishedAt:$finishedAt, files:$files, changedFiles:$changedFiles, linkedTo:$linkedTo}' > "$work/.backup-complete"
sync
trap - ERR

details="$(jq -n --argjson changedFiles "$changed" --argjson referencesChecked "$checked" --argjson referencesMissing "$missing" \
  --arg linkedTo "$(basename "${prev:-none}")" '{changedFiles:$changedFiles, referencesChecked:$referencesChecked, referencesMissing:$referencesMissing, linkedTo:$linkedTo}')"
if [ "$missing" -gt 0 ]; then
  write_report FILES WARNING "$started" "files/$stamp" "$size" "$count" "$sums" "$missing of $checked referenced files have no object folder" "$details"
else
  write_report FILES SUCCESS "$started" "files/$stamp" "$size" "$count" "$sums" "all $checked referenced files present" "$details"
fi
log "done: $work"
