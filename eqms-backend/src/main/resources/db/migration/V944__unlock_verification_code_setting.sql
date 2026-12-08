-- Whether unlocking an idle-locked session also asks for the verification code (Decision Log SESSION-UNLOCK-MFA-OPTION-2026-12-08). On, as before.
-- Written out so that the first change of it records the old value in the Audit Trail.
UPDATE system_configurations
SET security_config = jsonb_set(security_config, '{requireMfaOnUnlock}', 'true'::jsonb)
WHERE config_key = 'default'
  AND jsonb_typeof(security_config) = 'object'
  AND NOT (security_config ? 'requireMfaOnUnlock');
