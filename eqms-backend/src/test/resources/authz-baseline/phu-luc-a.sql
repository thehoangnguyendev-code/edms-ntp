select line from (
select p.object_type || ' | ' || p.action_code || ' | ' || p.from_status
       || coalesce(' | document type ' || p.document_type_id::text, '')
       || ' | ' || coalesce(p.required_permission_code, '-') || ' | ' || p.relation_match_rule
       || ' | ' || coalesce((select string_agg(case when r.forbidden then '!' else '' end || d.code, ', ' order by r.forbidden, d.code collate "C")
                             from workflow_action_policy_relations r join authorization_relation_definitions d on d.id = r.relation_definition_id
                             where r.policy_id = p.id and r.active), '-') as line
from workflow_action_policies p
where p.active
) x order by line collate "C"
