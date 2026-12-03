-- DEC-SEC-2026-12-03-05: a setup of multi-factor authentication has a limited number of wrong codes, and the e-mail setup code a limited time
-- (both set in Security > Sessions & Accounts). The time the setup started and the wrong codes entered since are kept on the factor.
ALTER TABLE mfa_factors ADD COLUMN IF NOT EXISTS setup_started_at TIMESTAMPTZ;
ALTER TABLE mfa_factors ADD COLUMN IF NOT EXISTS setup_attempts INTEGER NOT NULL DEFAULT 0;
