-- A notification that is produced on a day (not by an action) can be held back by e-mail until a time of the day that the administrator sets in the Notification
-- Administration: the in-app notice appears when the event happens, the e-mail goes out from that time. Only an e-mail can be held back.
ALTER TABLE notification_event_definitions ADD COLUMN scheduled_by_date BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE notification_policies ADD COLUMN send_from_time VARCHAR(5);

-- the periodic review reminders (SOP.0001 5.3.6) are produced by the day; their e-mail has gone out from 06:55 so far
UPDATE notification_event_definitions SET scheduled_by_date = TRUE WHERE code = 'document.periodic_review_due';
UPDATE notification_policies SET send_from_time = '06:55' WHERE event_code = 'document.periodic_review_due' AND send_from_time IS NULL;
