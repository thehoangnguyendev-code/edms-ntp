-- Step 5C (C2, step 3). Who may open the review snapshot of a Revision that is in review is now an ordinary Revision policy (action
-- PREVIEW_REVIEW_SNAPSHOT), decided by the authorization engine, instead of the PREVIEW rows of lifecycle_state_policies.
--
-- Meaning kept as it was: the revision's Author, or anyone the flow of the revision names (a row of revision_workflow_participants, pending or not),
-- who also holds the permission of the old row. A new relation FLOW_PARTICIPANT stands for "named in the flow"; ASSIGNED_REVIEWER / ASSIGNED_APPROVER
-- would be narrower (only the person whose step is pending) and would lock out a reviewer who has already finished.
-- Only plain rows move (a status, no document type, the scope AUTHOR or PARTICIPANT, a permission); any other row stops the migration.

DO $$
DECLARE
    r RECORD;
    policy_id UUID;
    flow_def UUID;
    author_def UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM lifecycle_state_policies
               WHERE object_type = 'DOCUMENT_REVISION' AND capability_code = 'PREVIEW'
                 AND (status_code IS NULL OR document_type_id IS NOT NULL OR actor_scope NOT IN ('AUTHOR', 'PARTICIPANT')
                      OR required_permission_code IS NULL)) THEN
        RAISE EXCEPTION 'A Revision PREVIEW state rule is not a plain rule: decide it before it moves';
    END IF;

    INSERT INTO authorization_relation_definitions (id, code, display_name, resource_type, resolver_code, resolver_config, description, active, version, created_at, updated_at)
    SELECT gen_random_uuid(), 'FLOW_PARTICIPANT', 'Flow participant', 'REVISION', 'WORKFLOW_PARTICIPANT', '{}'::jsonb,
           'Actor is named in the flow of the revision (an author, reviewer, approver or training participant), whether or not their step is still pending.',
           true, 0, now(), now()
    WHERE NOT EXISTS (SELECT 1 FROM authorization_relation_definitions WHERE code = 'FLOW_PARTICIPANT' AND resource_type = 'REVISION');
    SELECT id INTO flow_def FROM authorization_relation_definitions WHERE code = 'FLOW_PARTICIPANT' AND resource_type = 'REVISION';
    SELECT id INTO author_def FROM authorization_relation_definitions WHERE code = 'AUTHOR' AND resource_type = 'REVISION';
    IF author_def IS NULL THEN RAISE EXCEPTION 'The AUTHOR relation of REVISION is missing'; END IF;

    FOR r IN SELECT status_code, required_permission_code, priority, bool_or(active) AS active, bool_or(is_system) AS is_system,
                    bool_or(actor_scope = 'AUTHOR') AS has_author, bool_or(actor_scope = 'PARTICIPANT') AS has_participant
             FROM lifecycle_state_policies
             WHERE object_type = 'DOCUMENT_REVISION' AND capability_code = 'PREVIEW'
             GROUP BY status_code, required_permission_code, priority LOOP
        INSERT INTO workflow_action_policies
            (module_key, workflow_key, object_type, action_code, from_status, required_permission_code, priority, active, is_system, description, relation_match_rule)
        VALUES
            ('DOCUMENT_CONTROL', 'DOCUMENT_REVISION', 'REVISION', 'PREVIEW_REVIEW_SNAPSHOT', r.status_code, r.required_permission_code, r.priority, r.active, r.is_system,
             'The author and the people named in the flow may open the review snapshot while the revision is in review.', 'ANY')
        RETURNING id INTO policy_id;
        IF r.has_author THEN
            INSERT INTO workflow_action_policy_relations (policy_id, relation_definition_id, priority) VALUES (policy_id, author_def, 100);
        END IF;
        IF r.has_participant THEN
            INSERT INTO workflow_action_policy_relations (policy_id, relation_definition_id, priority) VALUES (policy_id, flow_def, 200);
        END IF;
    END LOOP;

    DELETE FROM lifecycle_state_policies WHERE object_type = 'DOCUMENT_REVISION' AND capability_code = 'PREVIEW';
END $$;
