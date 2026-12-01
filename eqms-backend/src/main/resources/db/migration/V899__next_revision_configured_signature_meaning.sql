-- The DCO signs the configuration of the next revision (the Save of "Edit Revision for Upgrade"); only after that signature is the Author told to upload the revision.
INSERT INTO electronic_signature_meanings (id, code, display_name)
VALUES (gen_random_uuid(), 'NEXT_REVISION_CONFIGURED', 'Next Revision Configured')
ON CONFLICT (code) DO NOTHING;
