-- NOTIFICATION-CHANNELS-2026-12-13 (owner request): every notification that can be sent in-app and by e-mail is sent on both. Replaces the channel choice of V776 and
-- the e-mail-only choices made after it. The account e-mails that carry a secret are not touched (they support e-mail only). The on/off state of an event is not
-- changed, and an administrator can turn a channel off again. Forward-only and idempotent.
UPDATE notification_policies p
SET enabled_channels = 'IN_APP,EMAIL', updated_at = now()
FROM notification_event_definitions e
WHERE e.code = p.event_code AND e.supported_channels LIKE '%IN_APP%' AND e.supported_channels LIKE '%EMAIL%' AND p.enabled_channels <> 'IN_APP,EMAIL';
