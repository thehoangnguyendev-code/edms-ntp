-- Second time (V906 ran before the event was put on the e-mail list in the code): the policy that has only the in-app channel is removed so that it is made again with in-app and e-mail.
DELETE FROM notification_policies WHERE event_code = 'training.requirement_line_moved_auto' AND enabled_channels = 'IN_APP';
