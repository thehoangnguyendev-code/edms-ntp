-- DEC-DOC-2026-12-06-07: an online record is made from an Effective document when it is needed, not chosen while the document is drafted.
-- The people who update, and "additions only", belong to the record; the document type says whether its documents may be used to make records.
ALTER TABLE document_types ADD COLUMN IF NOT EXISTS allows_online_records boolean NOT NULL DEFAULT false;
UPDATE document_types t SET allows_online_records = TRUE
 WHERE EXISTS (SELECT 1 FROM documents d JOIN online_records r ON r.document_id = d.id WHERE d.document_type_id = t.id)
    OR EXISTS (SELECT 1 FROM documents d JOIN online_record_settings s ON s.document_id = d.id WHERE d.document_type_id = t.id AND s.mode <> 'NONE');

ALTER TABLE online_records ADD COLUMN IF NOT EXISTS append_only boolean NOT NULL DEFAULT false;
UPDATE online_records r SET append_only = s.append_only FROM online_record_settings s WHERE s.document_id = r.document_id;

CREATE TABLE IF NOT EXISTS online_record_updaters (
    record_id uuid NOT NULL REFERENCES online_records(id),
    user_id   uuid NOT NULL REFERENCES app_users(id),
    PRIMARY KEY (record_id, user_id)
);
-- the records that exist keep the people their document named
INSERT INTO online_record_updaters (record_id, user_id)
SELECT r.id, m.user_id FROM online_records r JOIN online_record_maintainers m ON m.document_id = r.document_id
ON CONFLICT DO NOTHING;
