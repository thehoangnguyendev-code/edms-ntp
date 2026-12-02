-- DC-DUTY-REMINDERS-2026-12-02: the notice of the periodic training requirement is composed in English and in Vietnamese (titleVi, messageVi); the Vietnamese wording that came with the system
-- shows the Vietnamese text instead of the English one. Only wording nobody has edited is replaced (the new notices of Document Control get theirs from notification-translations-vi.json at start-up).
UPDATE notification_template_translations t SET title = '{{titleVi}}', summary = '{{messageVi}}' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code = 'training.periodic_requirement_due' AND t.channel = 'IN_APP' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
UPDATE notification_template_translations t SET subject = '[EQMS] {{titleVi}}', body = '<p>Kính gửi {{recipientName}},</p><p>{{messageVi}}</p>' FROM notification_policies p
 WHERE p.id = t.policy_id AND p.event_code = 'training.periodic_requirement_due' AND t.channel = 'EMAIL' AND t.language = 'vi' AND t.change_summary = 'Supplied with the system';
-- the declared placeholders of the events that carry both languages
UPDATE notification_event_definitions SET available_variables = available_variables || ',titleVi,messageVi'
 WHERE code IN ('training.periodic_requirement_due') AND available_variables NOT LIKE '%titleVi%';
