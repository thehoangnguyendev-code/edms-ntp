-- Overall session limit counted from the sign-in (Security > Sessions & Accounts), 12 hours to start with (Decision Log SESSION-MAX-LIFETIME-2026-12-08).
-- Written out so that the first change of it records 12 as the old value in the Audit Trail.
UPDATE system_configurations
SET security_config = jsonb_set(security_config, '{sessionMaxLifetimeHours}', '12'::jsonb)
WHERE config_key = 'default'
  AND jsonb_typeof(security_config) = 'object'
  AND NOT (security_config ? 'sessionMaxLifetimeHours');
