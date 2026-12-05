#!/usr/bin/env bash
# Phase B: the report queue of common.sh (send_pending_reports), run inside the backup-job image against the isolated backend.
# NAS1 is a scratch folder (/q), never the real NAS. Arguments: step = wrongkey | rightkey | notallowed. Env: REPORT_URL, GOOD_TOKEN.
set -uo pipefail
export NAS1=/q
source /scripts/common.sh
step="$1"
count() { ls "$NAS1/reports/$1" 2>/dev/null | grep -c '\.json$' || true; }
now="$(date -Iseconds)"
mk() { # id status
  mkdir -p "$NAS1/reports/pending"
  jq -n --arg id "$1" --arg st "$2" --arg t "$now" \
    '{reportId:$id, kind:"DB", status:$st, startedAt:$t, finishedAt:$t, location:"db/queue-test", sizeBytes:1, fileCount:1,
      checksum:"", message:"queue test", nasFreeBytes:1, nasTotalBytes:2, host:"queue-test", details:{}}' > "$NAS1/reports/pending/$1.json"
}
case "$step" in
  wrongkey)
    rm -rf "$NAS1/reports"
    mk "$(date +%Y%m%d-%H%M%S)-DB-good0001" SUCCESS
    mk "$(date +%Y%m%d-%H%M%S)-DB-bad00001" DONE
    REPORT_TOKEN="wrong-key" send_pending_reports
    echo "Q1 wrong key: pending=$(count pending) sent=$(count sent) rejected=$(count rejected) (expected 2/0/0)"
    ;;
  notallowed)
    REPORT_TOKEN="$GOOD_TOKEN" send_pending_reports
    echo "Q2 sender not allowed: pending=$(count pending) sent=$(count sent) rejected=$(count rejected) (expected 2/0/0)"
    ;;
  rightkey)
    REPORT_TOKEN="$GOOD_TOKEN" send_pending_reports
    echo "Q3 right key: pending=$(count pending) sent=$(count sent) rejected=$(count rejected) (expected 0/1/1)"
    echo "Q3 answer kept beside the rejected report: $(cat "$NAS1"/reports/rejected/*.answer 2>/dev/null)"
    REPORT_TOKEN="$GOOD_TOKEN" send_pending_reports
    echo "Q4 nothing left to send: pending=$(count pending) sent=$(count sent) rejected=$(count rejected) (expected 0/1/1)"
    ;;
esac
