-- Owner decision 2026-12-11: only the person who prepared a draft matrix or requirement may change and send it. Training Administration (training.admin.manage) can hand a
-- draft to another preparer, with a reason; whoever has prepared a record cannot approve it.
--
-- Rollback (if needed): drop the table and remove the two PREPARER relations from the SUBMIT policies.

CREATE TABLE training_preparer_transfers (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    object_type    VARCHAR(40)  NOT NULL CHECK (object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT')),
    object_id      UUID         NOT NULL,
    from_user_id   UUID         REFERENCES app_users (id),
    to_user_id     UUID         NOT NULL REFERENCES app_users (id),
    reason         TEXT         NOT NULL,
    transferred_by UUID         NOT NULL REFERENCES app_users (id),
    transferred_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_training_preparer_transfers_object ON training_preparer_transfers (object_type, object_id);

-- Workflow Authorization: Submit needs the relation "prepared this record".
INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, active, forbidden)
SELECT gen_random_uuid(), p.id, d.id, TRUE, FALSE
  FROM workflow_action_policies p
  JOIN authorization_relation_definitions d ON d.resource_type = p.object_type AND d.code = 'PREPARER'
 WHERE p.object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT') AND p.action_code = 'SUBMIT'
   AND NOT EXISTS (SELECT 1 FROM workflow_action_policy_relations r WHERE r.policy_id = p.id AND r.relation_definition_id = d.id);

SELECT eqms_register_public_url_table('training_preparer_transfers', 'id');
