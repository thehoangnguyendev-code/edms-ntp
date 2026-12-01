-- The send-from time is not limited to the events that a scheduler produces by the day: the e-mail of every notification that can be held (all but the account e-mails that are always
-- sent at once) can be given one. The flag that listed the events by date is not needed any more.
ALTER TABLE notification_event_definitions DROP COLUMN scheduled_by_date;
