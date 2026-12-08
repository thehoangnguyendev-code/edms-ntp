-- V939 (REPORT-PHASE2-2026-12-06, owner ticked A3, second part): the stored "Standard" appearance (inactive, seeded by V785 from the company appearance) also carried the test texts
-- "TEST" and "FOR PREVIEW ONLY". They are cleared here, and only where they are still exactly those texts, so an appearance a person edited is never touched.
-- The ACTIVE appearance "QA Review Report (full)" is DEV test data written by a person and is kept as it is (A4).
UPDATE report_appearances SET appearance = jsonb_set(appearance, '{stamp}', '""'::jsonb) WHERE status = 'INACTIVE' AND appearance ->> 'stamp' = 'TEST';
UPDATE report_appearances SET appearance = jsonb_set(appearance, '{watermark}', '""'::jsonb) WHERE status = 'INACTIVE' AND appearance ->> 'watermark' = 'FOR PREVIEW ONLY';
