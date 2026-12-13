-- DOCUMENT-VALIDITY-2026-12-14 (phase 3, SOP.0003 5.3.2): a line of a periodic requirement keeps the periodic review of the document it was made from.
ALTER TABLE training_requirement_lines ADD COLUMN IF NOT EXISTS periodic_review_id UUID REFERENCES document_periodic_reviews(id);
CREATE INDEX IF NOT EXISTS ix_training_requirement_lines_periodic_review ON training_requirement_lines (periodic_review_id) WHERE periodic_review_id IS NOT NULL;
