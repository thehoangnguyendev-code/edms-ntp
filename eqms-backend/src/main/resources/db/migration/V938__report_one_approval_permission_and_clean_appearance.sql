-- V938 (REPORT-PHASE2-2026-12-06, owner ticked A1, A2, A3):
-- A1. One approval permission for a report template: reports.definition.approve. reports.definition.approve_gmp is merged into it and removed.
--     The author and the submitter of a version still never approve or return it (the AUTHOR and SUBMITTER relations of V807 are kept). The actions APPROVE_GMP and REJECT_GMP stay in
--     the catalogue and now ask for the same permission, so a template for GMP decisions is reviewed by the same people as any other.
-- A2. reports.retention.manage and the approval permission are given to "Quality managed permissions" (the QA set), where that set exists.
-- A3. The default appearance no longer stamps "TEST" or marks every report "FOR PREVIEW ONLY" (only where the value is still the test value).
-- Forward-only, idempotent.

-- A1: policies and their actors
UPDATE workflow_action_policies SET required_permission_code = 'reports.definition.approve', updated_at = now()
 WHERE required_permission_code = 'reports.definition.approve_gmp';
UPDATE workflow_action_policy_actors a SET actor_code = 'reports.definition.approve'
 WHERE a.actor_type = 'PERMISSION' AND a.actor_code = 'reports.definition.approve_gmp';

-- A1: separation of duties: the pair (manage, approve) already exists as a row, or the GMP row is repointed
DELETE FROM sod_constraints s
 WHERE s.permission_code_b = 'reports.definition.approve_gmp'
   AND EXISTS (SELECT 1 FROM sod_constraints o WHERE o.permission_code_a = s.permission_code_a AND o.permission_code_b = 'reports.definition.approve');
UPDATE sod_constraints SET permission_code_b = 'reports.definition.approve', name = 'Manage vs Approve Report Template',
       description = 'The person who writes or changes a report template must not approve it. A template needs a second person.', updated_at = now()
 WHERE permission_code_b = 'reports.definition.approve_gmp';
UPDATE sod_constraints SET permission_code_a = 'reports.definition.approve' WHERE permission_code_a = 'reports.definition.approve_gmp'
   AND NOT EXISTS (SELECT 1 FROM sod_constraints o WHERE o.permission_code_a = 'reports.definition.approve' AND o.permission_code_b = sod_constraints.permission_code_b);
DELETE FROM sod_constraints WHERE permission_code_a = 'reports.definition.approve_gmp';

-- A1: whoever held the GMP permission now holds the approval permission
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), i.permission_set_id, ap.id
  FROM permission_set_items i
  JOIN permissions g ON g.id = i.permission_id AND g.code = 'reports.definition.approve_gmp'
  JOIN permissions ap ON ap.code = 'reports.definition.approve'
 WHERE NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = i.permission_set_id AND x.permission_id = ap.id);
DELETE FROM permissions WHERE code = 'reports.definition.approve_gmp'; -- the grants of the set go with it (ON DELETE CASCADE)

UPDATE permissions SET description = 'Approve or return a report template version, whether or not it is used for GMP decisions. The approver must not be its author or the person who submitted it.'
 WHERE code = 'reports.definition.approve';

-- A2: the QA set
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), s.id, p.id
  FROM permission_sets s
  JOIN permissions p ON p.code IN ('reports.definition.view', 'reports.definition.approve', 'reports.retention.manage')
 WHERE s.name = 'Quality managed permissions'
   AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);

-- A3: the test stamp and watermark
UPDATE report_properties SET appearance = jsonb_set(appearance, '{stamp}', '""'::jsonb) WHERE appearance ->> 'stamp' = 'TEST';
UPDATE report_properties SET appearance = jsonb_set(appearance, '{watermark}', '""'::jsonb) WHERE appearance ->> 'watermark' = 'FOR PREVIEW ONLY';

-- A1: what the screen of Workflow Authorization says about the two GMP actions (the permission is the same one)
UPDATE workflow_action_policies SET description = 'A holder of the approval permission approves a template for GMP decisions, unless they wrote or submitted the version.', updated_at = now()
 WHERE module_key = 'REPORT' AND workflow_key = 'REPORT_TEMPLATE' AND action_code = 'APPROVE_GMP' AND is_system;
UPDATE workflow_action_policies SET description = 'A holder of the approval permission returns a template for GMP decisions to Draft, unless they wrote or submitted the version.', updated_at = now()
 WHERE module_key = 'REPORT' AND workflow_key = 'REPORT_TEMPLATE' AND action_code = 'REJECT_GMP' AND is_system;
