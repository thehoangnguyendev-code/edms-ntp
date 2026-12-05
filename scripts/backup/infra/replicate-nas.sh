#!/usr/bin/env bash
# Copy NAS1 -> NAS2 (DEC-BACKUP-2026-12-04-01). Hourly, so the WAL on NAS2 is never more than an hour behind.
# rsync -H keeps the hard links between the nightly file snapshots (NAS2 then costs what NAS1 costs). Nothing is deleted on
# NAS2, ever (BR-22), and no file already on NAS2 is overwritten: a file that differs is reported, not replaced.
# Every database backup, file snapshot and WAL segment new on NAS2 is checked against its checksum before it is listed in
# NAS2/.verified.
source /scripts/common.sh

started="$(now_iso)"
[ -d "$NAS2" ] || { write_report REPLICATE FAILED "$started" "nas2" 0 0 "" "NAS2 is not mounted" '{}'; exit 1; }

verified="$NAS2/.verified"
touch "$verified"
log "rsync NAS1 -> NAS2"
out="$(mktemp)"
# --ignore-existing: an existing file on NAS2 is never rewritten; work folders (.partial) and unsent reports are skipped
if ! rsync -aH --ignore-existing --itemize-changes --exclude '*.partial/' --exclude '*.partial.*' --exclude '/reports/pending/' \
     "$NAS1/" "$NAS2/" > "$out"; then
  write_report REPLICATE FAILED "$started" "nas2" 0 0 "" "rsync to NAS2 failed" '{}'
  exit 1
fi
copied="$(grep -c '^>f' "$out" || true)"

# Every item on NAS1 not yet confirmed must have a good copy on NAS2. Walking NAS1 (not only what rsync copied this time)
# also finds an item missing on NAS2 and an older bad copy that --ignore-existing would otherwise leave unnoticed.
bad=0; checked=0; wal_new=0
damaged_list="$(mktemp)"
mark_bad() { bad=$((bad + 1)); echo "$1" >> "$damaged_list"; log "NAS2 copy missing or damaged: $1"; }
for d in "$NAS1"/db/20??-??-??_??????; do
  [ -f "$d/SHA256SUMS" ] || continue
  name="db/$(basename "$d")"
  grep -qxF "$name" "$verified" && continue
  checked=$((checked + 1))
  if [ -f "$NAS2/$name/SHA256SUMS" ] && cmp -s "$d/SHA256SUMS" "$NAS2/$name/SHA256SUMS" && (cd "$NAS2/$name" && sha256sum -c --quiet SHA256SUMS); then
    echo "$name" >> "$verified"
  else mark_bad "$name"; fi
done
for d in "$NAS1"/files/20??-??-??_??????; do
  [ -f "$d/.backup-complete" ] || continue
  name="files/$(basename "$d")"
  grep -qxF "$name" "$verified" && continue
  checked=$((checked + 1))
  if [ -f "$NAS2/$name/.backup-complete" ] && cmp -s "$d/.backup-SHA256SUMS-changed" "$NAS2/$name/.backup-SHA256SUMS-changed"      && (cd "$NAS2/$name" && sha256sum -c --quiet .backup-SHA256SUMS-changed)      && [ "$(find "$d" -type f | wc -l)" = "$(find "$NAS2/$name" -type f | wc -l)" ]; then
    echo "$name" >> "$verified"
  else mark_bad "$name"; fi
done
for f in "$NAS1"/wal/*.gz; do
  [ -e "$f" ] || continue
  name="wal/$(basename "$f")"
  grep -qxF "$name" "$verified" && continue
  checked=$((checked + 1)); wal_new=$((wal_new + 1))
  if [ -f "$NAS2/$name" ] && cmp -s "$f" "$NAS2/$name" && gzip -t "$NAS2/$name"; then echo "$name" >> "$verified"; else mark_bad "$name"; fi
done
rm -f "$out"

latest_wal="$(ls -1 "$NAS2"/wal 2>/dev/null | grep -v '^\.' | sort | tail -1 || true)"
details="$(jq -n --argjson copiedFiles "$copied" --argjson checked "$checked" --argjson damaged "$bad" --argjson walCopied "$wal_new" \
  --arg latestWal "$latest_wal" --argjson nas2FreeBytes "$(fs_free_bytes "$NAS2")" --argjson nas2TotalBytes "$(fs_total_bytes "$NAS2")" \
  '{copiedFiles:$copiedFiles, checked:$checked, damaged:$damaged, walCopied:$walCopied, latestWal:$latestWal, nas2FreeBytes:$nas2FreeBytes, nas2TotalBytes:$nas2TotalBytes}')"
details="$(echo "$details" | jq --rawfile damagedItems "$damaged_list" '. + {damagedItems: ($damagedItems | split("\n") | map(select(length > 0)))}')"
rm -f "$damaged_list"
if [ "$bad" -gt 0 ]; then
  write_report REPLICATE FAILED "$started" "nas2" 0 "$copied" "" "$bad of $checked copies on NAS2 failed their checksum" "$details"
  exit 1
fi
write_report REPLICATE SUCCESS "$started" "nas2" 0 "$copied" "" "$copied files copied, $checked checked" "$details"
