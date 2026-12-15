-- TRAINING-OWNER-CHOICES-2026-12-15 (owner decisions on KE_HOACH_TRAINING_QUYET_DINH_2026_12_15).
--
-- Q1: one person is not given both the writing and the approval of the question bank. Two pairs stay as the owner decided before and are not touched:
--     requirement prepare / approve has no rule (2026-12-13), record / approve of a result stays a warning (2026-12-09).
--     The rule is not locked: an administrator may switch it off (e-signed and audited).
INSERT INTO sod_constraints (name, description, permission_code_a, permission_code_b, severity, regulation_ref, active, system)
SELECT 'Manage vs Approve Training Question Bank',
       'The person who writes the questions of a training assessment must not be the person who approves them.',
       'training.assessment.manage', 'training.assessment.approve', 'BLOCK',
       'SOP.0003 5.3.6 · EU-GMP Chapter 2 (Personnel) · EU-GMP Annex 11 §12.1', TRUE, TRUE
 WHERE NOT EXISTS (SELECT 1 FROM sod_constraints c
                    WHERE 'training.assessment.manage' IN (c.permission_code_a, c.permission_code_b)
                      AND 'training.assessment.approve' IN (c.permission_code_a, c.permission_code_b));

-- Q5: how many times a person may be trained again after failing before the head of the department and QA are told. Nothing is blocked.
ALTER TABLE training_settings ADD COLUMN retraining_limit INTEGER NOT NULL DEFAULT 2
    CONSTRAINT training_settings_retraining_limit_check CHECK (retraining_limit BETWEEN 0 AND 10);
