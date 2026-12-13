-- Owner decision 2026-12-14 (DOCUMENT-VALIDITY-2026-12-14): the periodic review of a document is due by its Valid Until, and each Valid Until is processed for expiry once.

-- 1. Expiry processing is kept per Valid Until, so that an extended or upgraded document is processed again.
ALTER TABLE document_expiry_processing ADD COLUMN IF NOT EXISTS valid_until DATE;

-- A row made before belongs to the date that had passed when it was made; a document extended since then keeps its new date open.
UPDATE document_expiry_processing p
   SET valid_until = CASE WHEN d.valid_until IS NOT NULL AND d.valid_until <= (p.processed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                          THEN d.valid_until ELSE (p.processed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date END
  FROM documents d
 WHERE d.id = p.document_id AND p.valid_until IS NULL;

ALTER TABLE document_expiry_processing ALTER COLUMN valid_until SET NOT NULL;
ALTER TABLE document_expiry_processing DROP CONSTRAINT IF EXISTS document_expiry_processing_pkey;
ALTER TABLE document_expiry_processing ADD PRIMARY KEY (document_id, valid_until);

-- 2. Active documents without a Review Date get their Valid Until. A date somebody already gave stays.
UPDATE documents
   SET review_date = valid_until, updated_at = now()
 WHERE status_code = 'ACTIVE' AND is_template = FALSE AND review_date IS NULL AND valid_until IS NOT NULL;
