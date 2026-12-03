-- DEC-SEC-2026-12-03-03 (owner, 2026-12-03): a new account already gets the mandatory e-mail with its sign-in details (security.account_created /
-- security.account_created_temporary_password). The older notice "An account was created for you" is kept in the bell only, so the person does not get two
-- e-mails (and that e-mail said a new password is asked at the first sign-in even when Security does not require it). An administrator can turn its e-mail on again.
UPDATE notification_policies
   SET enabled_channels = 'IN_APP', updated_at = now()
 WHERE event_code = 'user.account_created'
   AND enabled_channels LIKE '%EMAIL%';
