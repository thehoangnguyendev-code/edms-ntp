-- DEC-SEC-2026-12-03-06: the request of a forgotten password goes to the people who reset passwords EXCEPT the person who asks (nobody resets their
-- own password). The module names them, so the policy sends to the recipients it is given (a system created by V917's build had the permission rule).
UPDATE notification_policies
   SET recipient_rules = '[{"type":"RECIPIENT"}]'::jsonb, updated_at = now()
 WHERE event_code = 'security.password_reset_requested'
   AND recipient_rules::text LIKE '%PERMISSION%';
