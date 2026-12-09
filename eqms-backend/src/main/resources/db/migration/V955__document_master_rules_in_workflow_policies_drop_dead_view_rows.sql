-- Step 5C (C2, steps 1 and 2) of the authorization plan.
--
-- 1. The Document Master actions (Cancel, Obsolete, Reopen) were kept in two places: lifecycle_state_policies, which the
--    authorization engine read through DocumentResourceAdapter, and workflow_action_policies, which the matrix showed. The engine now reads
--    workflow_action_policies. The rows the engine read until now win: their permission, priority and active flag replace those of the
--    matching workflow row, or become a workflow row when none exists. Only plain rows can move (a status, the actor scope ANY, a permission);
--    any other row stops the migration, so that no rule is dropped without a decision.
-- 2. The VIEW rows of a Revision are read by no check at all (only PREVIEW is). They are removed, so the screen no longer shows rules that grant nothing.

DO $$
DECLARE
    r RECORD;
    moved INTEGER;
BEGIN
    IF EXISTS (SELECT 1 FROM lifecycle_state_policies
               WHERE object_type = 'DOCUMENT'
                 AND (status_code IS NULL OR actor_scope <> 'ANY' OR required_permission_code IS NULL)) THEN
        RAISE EXCEPTION 'A Document Master state rule is not a plain rule (no status, an actor scope other than ANY, or no permission): decide it before it moves';
    END IF;

    FOR r IN SELECT * FROM lifecycle_state_policies WHERE object_type = 'DOCUMENT' LOOP
        UPDATE workflow_action_policies w
           SET required_permission_code = r.required_permission_code,
               priority = r.priority,
               active = r.active,
               version = w.version + 1,
               updated_at = now()
         WHERE w.module_key = 'DOCUMENT_CONTROL' AND w.workflow_key = 'DOCUMENT' AND w.object_type = 'DOCUMENT'
           AND w.action_code = r.capability_code AND w.from_status = r.status_code
           AND w.document_type_id IS NOT DISTINCT FROM r.document_type_id;
        GET DIAGNOSTICS moved = ROW_COUNT;
        IF moved = 0 THEN
            INSERT INTO workflow_action_policies
                (module_key, workflow_key, object_type, action_code, from_status, document_type_id,
                 required_permission_code, priority, active, is_system, description)
            VALUES
                ('DOCUMENT_CONTROL', 'DOCUMENT', 'DOCUMENT', r.capability_code, r.status_code, r.document_type_id,
                 r.required_permission_code, r.priority, r.active, r.is_system, r.description);
        END IF;
    END LOOP;

    DELETE FROM lifecycle_state_policies WHERE object_type = 'DOCUMENT';
END $$;

DELETE FROM lifecycle_state_policies
 WHERE object_type = 'DOCUMENT_REVISION' AND capability_code = 'VIEW';
