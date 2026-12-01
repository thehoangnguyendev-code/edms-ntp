-- SOP.0001 5.3.6: the Document Control Officer records the periodic review of an effective document: no change (the review date moves on by the review cycle) or a change is needed (a revision is opened).
-- Each record is kept, signed, with the dates before and after.
CREATE TABLE IF NOT EXISTS document_periodic_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id),
    reviewed_on DATE NOT NULL,
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('NO_CHANGE', 'NEEDS_CHANGE')),
    comment VARCHAR(2000),
    previous_review_date DATE,
    new_review_date DATE,
    recorded_by UUID NOT NULL REFERENCES app_users(id),
    signature_id UUID,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_document_periodic_reviews_document ON document_periodic_reviews (document_id, recorded_at DESC);

INSERT INTO electronic_signature_meanings (id, code, display_name)
SELECT gen_random_uuid(), 'PERIODIC_REVIEW_RECORDED', 'Periodic Review Recorded'
WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = 'PERIODIC_REVIEW_RECORDED');
