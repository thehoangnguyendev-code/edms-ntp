-- Step 5C (C2, step 4). lifecycle_state_policies is retired: its Document Master rules moved to workflow_action_policies in V955, its VIEW rows were
-- removed there, and its PREVIEW rows became Revision policies in V956. The table must be empty by now; if it is not, a rule has not been moved and
-- the migration stops, so that no rule is lost.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM lifecycle_state_policies) THEN
        RAISE EXCEPTION 'lifecycle_state_policies still holds rules: move them before the table is dropped';
    END IF;
END $$;

DROP TABLE lifecycle_state_policies;
