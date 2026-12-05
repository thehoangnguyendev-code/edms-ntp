-- DEC-BACKUP-2026-12-04-01: the backup alert is composed in English and in Vietnamese (titleVi, messageVi), like the notices of V912. Only wording that came with the system and nobody has edited is replaced.
UPDATE notification_template_translations t SET title = '{{titleVi}}', summary = '{{messageVi}}' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code = 'backup.alert' AND t.channel = 'IN_APP' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
UPDATE notification_template_translations t SET subject = '[EQMS] {{titleVi}}', body = '<p>Kính gửi {{recipientName}},</p><p>{{messageVi}}</p>' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code = 'backup.alert' AND t.channel = 'EMAIL' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
UPDATE notification_event_definitions SET available_variables = available_variables || ',titleVi,messageVi'
 WHERE code = 'backup.alert' AND available_variables NOT LIKE '%titleVi%';
