-- NOTIFICATION-DUPLICATES-2026-12-17 (owner: "đồng ý làm theo đề xuất"): two notices stop going by e-mail, they stay in the application.
--  * document.my_action_done: a confirmation to the person who has just done the action themselves; an e-mail adds nothing.
--  * document.training_completed: the same people also receive document.ready_for_publishing (the one that asks for an action), which keeps both channels.
-- The on/off state of the events is not changed and an administrator can turn the e-mail channel on again. Forward-only and idempotent.
UPDATE notification_policies
SET enabled_channels = 'IN_APP', updated_at = now()
WHERE event_code IN ('document.my_action_done', 'document.training_completed') AND enabled_channels <> 'IN_APP';
