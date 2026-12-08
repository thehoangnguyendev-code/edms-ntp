-- The person who updates the records of a document is replaced on the record, with a reason and a signature (no new revision of the document).
INSERT INTO electronic_signature_meanings (id, code, display_name, action_name)
VALUES (gen_random_uuid(), 'ONLINE_RECORD_UPDATER_REPLACED', 'Replaced an updater', 'Online Record Updater Replaced')
ON CONFLICT (code) DO NOTHING;
