-- The policy of "a topic moved to the next month" (made on 2026-11-30 before the event was on the e-mail list) had only the in-app channel. It was never edited by anybody, so it is removed
-- and made again at the start with the defaults of the event (in-app and e-mail) and the Vietnamese wording supplied with the system.
DELETE FROM notification_policies WHERE event_code = 'training.requirement_line_moved_auto';
