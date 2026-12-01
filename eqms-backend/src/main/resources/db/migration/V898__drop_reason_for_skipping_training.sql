-- The reason for skipping training is gone: whether a document needs training is decided by the departments of its Distribution List (SOP.0003 5.3.1), nobody types a reason.
-- The report field that showed it is removed with the column (a report cannot select a column that no longer exists).
DELETE FROM report_definition_fields WHERE field_code = 'skipTrainingReason';
ALTER TABLE documents DROP COLUMN IF EXISTS reason_for_skipping_training;
ALTER TABLE document_revisions DROP COLUMN IF EXISTS reason_for_skipping_training;
