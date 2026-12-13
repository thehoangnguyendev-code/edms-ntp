-- DOCUMENT-VALIDITY-2026-12-14: the signature of the action that changes only the Review Date
INSERT INTO electronic_signature_meanings (id, code, display_name)
SELECT gen_random_uuid(), 'REVIEW_DATE_CHANGED', 'Review Date Changed'
WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = 'REVIEW_DATE_CHANGED');
