-- Periodic Review Cycle (Months) of a Document Type, filled into a new document of that type, and the log of the review reminders so that each milestone is sent once for each review date.
ALTER TABLE document_types ADD COLUMN IF NOT EXISTS periodic_review_cycle_months INTEGER;
ALTER TABLE document_types DROP CONSTRAINT IF EXISTS ck_document_types_review_cycle;
ALTER TABLE document_types ADD CONSTRAINT ck_document_types_review_cycle CHECK (periodic_review_cycle_months IS NULL OR (periodic_review_cycle_months BETWEEN 1 AND 600));

-- The cycles of the Document Control SOP (owner, 2026-11-29): SMF and Quality Manual 2 years, VMP and CCS 1 year, SOP 3 years, operation procedures 2 years, Protocols and URS 10 years.
-- Types without a fixed cycle (specifications and analytical worksheets are reviewed with the PQR or when the Pharmacopoeia changes) stay empty. Applied only where the type has no value yet.
UPDATE document_types SET periodic_review_cycle_months = v.months
  FROM (VALUES ('SMF', 24), ('QMA', 24), ('QM', 24), ('VMP', 12), ('CCS', 12), ('SOP', 36), ('COP', 24), ('PRO', 120), ('URS', 120)) AS v(code, months)
 WHERE document_types.short_code = v.code AND document_types.periodic_review_cycle_months IS NULL;

CREATE TABLE IF NOT EXISTS document_review_reminder_log (
    document_id UUID NOT NULL REFERENCES documents(id),
    review_date DATE NOT NULL,
    milestone VARCHAR(20) NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, review_date, milestone)
);
