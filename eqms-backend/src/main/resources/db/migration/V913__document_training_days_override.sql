-- DEC-TRAINING-2026-12-02-01 (M2): the Document Control Officer may choose the number of days of the training of a document (SOP.0001 5.3.1 step 5). Null means "the default of
-- Training Properties" (training_settings.document_training_days_default). A document that has no revision yet carries the value until its revision takes it.
ALTER TABLE documents          ADD COLUMN IF NOT EXISTS training_days_override INTEGER CHECK (training_days_override BETWEEN 1 AND 365);
ALTER TABLE document_revisions ADD COLUMN IF NOT EXISTS training_days_override INTEGER CHECK (training_days_override BETWEEN 1 AND 365);
