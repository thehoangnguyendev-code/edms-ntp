-- DOCUMENT-VALIDITY-2026-12-14 (phase 2, owner decision): the periodic review reminder goes to Document Control, the Author, the Co-Authors and the Department Head (the system has no
-- document Owner), and the e-mail says on which date the review is due and whether it is overdue. Only what still is as supplied is changed: an administrator's own recipients or wording stay.
UPDATE notification_policies
SET recipient_rules = '[{"type":"WORKFLOW_COORDINATOR"},{"type":"AUTHOR"},{"type":"CO_AUTHOR"},{"type":"DEPARTMENT_HEAD"}]'
WHERE event_code = 'document.periodic_review_due'
  AND recipient_rules::jsonb = '[{"type":"OWNER"},{"type":"AFFECTED_USERS"}]'::jsonb;

UPDATE notification_template_versions v
SET body = '<p>{{documentNumber}} — {{documentTitle}} {{reviewStatus}} {{reviewDate}}.</p>',
    variables_used = CASE WHEN v.variables_used LIKE '%reviewDate%' THEN v.variables_used ELSE coalesce(v.variables_used, '') || ',reviewDate,reviewStatus' END
FROM notification_policies p
WHERE v.policy_id = p.id AND p.event_code = 'document.periodic_review_due' AND v.channel = 'EMAIL'
  AND v.body = '<p>{{documentNumber}} — {{documentTitle}} is due for periodic review.</p>';

UPDATE notification_template_translations t
SET body = '<p>{{documentNumber}} — {{documentTitle}} {{reviewStatus}} {{reviewDate}}.</p>'
FROM notification_policies p
WHERE t.policy_id = p.id AND p.event_code = 'document.periodic_review_due' AND t.channel = 'EMAIL' AND t.language = 'vi'
  AND t.body = '<p>{{documentNumber}} — {{documentTitle}} đến hạn rà soát định kỳ.</p>';
