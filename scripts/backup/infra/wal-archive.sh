#!/bin/sh
# archive_command of PostgreSQL (DEC-BACKUP-2026-12-04-01, BR-21): copies one finished WAL segment, compressed, to the NAS.
#   archive_command = '/backup-scripts/wal-archive.sh %p %f /backup-nas1/wal'
# Runs inside the postgres container (BusyBox sh). Exit 0 only when the segment is safely on the NAS; any other exit makes
# PostgreSQL keep the segment and try again, so nothing is lost while the NAS is away (pg_wal grows meanwhile: EQMS alerts
# when no WAL has arrived for 30 minutes).
# Never overwrites: a segment already archived with the same content is accepted, a different one is refused (PostgreSQL
# documentation, "Setting Up WAL Archiving").
set -eu

src="$1"
name="$2"
dest="${3:-/backup-nas1/wal}"

if [ ! -d "$dest" ]; then
  echo "wal-archive: $dest is not available" >&2
  exit 1
fi

target="$dest/$name.gz"
if [ -f "$target" ]; then
  if gzip -dc "$target" | cmp -s - "$src"; then
    exit 0
  fi
  echo "wal-archive: $target already exists with other content; refusing to overwrite" >&2
  exit 1
fi

tmp="$dest/.$name.gz.$$.tmp"
trap 'rm -f "$tmp"' EXIT
gzip -c "$src" > "$tmp"
# the copy must read back to exactly the segment before it takes the real name
gzip -dc "$tmp" | cmp -s - "$src"
sync
mv "$tmp" "$target"
trap - EXIT
exit 0
