-- The notices of Online Records are composed in English and in Vietnamese (titleVi, messageVi); the Vietnamese wording that came with the system shows the Vietnamese text instead of the English one.
-- Only wording nobody has edited is replaced.
UPDATE notification_template_translations t SET title = '{{titleVi}}', summary = '{{messageVi}}' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code IN ('online_record.pending_approval', 'online_record.approved', 'online_record.rejected') AND t.channel = 'IN_APP' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
UPDATE notification_template_translations t SET subject = '[EQMS] {{titleVi}}', body = '<p>Kính gửi {{recipientName}},</p><p>{{messageVi}}</p>' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code IN ('online_record.pending_approval', 'online_record.approved', 'online_record.rejected') AND t.channel = 'EMAIL' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
-- the declared placeholders of the events that carry both languages
UPDATE notification_event_definitions SET available_variables = available_variables || ',titleVi,messageVi'
 WHERE code IN ('online_record.pending_approval', 'online_record.approved', 'online_record.rejected') AND available_variables NOT LIKE '%titleVi%';
