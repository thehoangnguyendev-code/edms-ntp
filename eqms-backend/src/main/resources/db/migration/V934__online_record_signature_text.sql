-- DEC-DOC-2026-12-06-06 (follow-up): the file holds only what a reader sees; the text written for each signature is kept with the version, so that the signature can be found again
-- (sent back, next update, comparison of versions).
ALTER TABLE online_record_version_signatures ADD COLUMN IF NOT EXISTS block text;
