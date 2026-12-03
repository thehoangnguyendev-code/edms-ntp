-- DEC-SEC-2026-12-03-06 (owner, 2026-12-03): a person does not reset their own password. "Forgot password" sends a request to the people who reset
-- passwords; the reset link and its page are removed. Links already e-mailed can no longer be used, and the e-mail of the link is switched off in the
-- notification registry (kept as a record of what was sent before).
UPDATE password_reset_tokens SET used_at = now() WHERE used_at IS NULL;
UPDATE notification_event_definitions SET active = false WHERE code = 'security.password_reset_link';
UPDATE notification_policies SET status = 'DISABLED', updated_at = now() WHERE event_code = 'security.password_reset_link';
