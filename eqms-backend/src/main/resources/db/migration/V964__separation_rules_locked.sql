-- Plan decision D2: the rules that stop the person who wrote or prepared a record from approving it are locked. A locked rule shows in the list, but
-- it cannot be switched off on the Separation Rules screen (nor through the API); the other rules stay free to switch with a reason and a signature.
ALTER TABLE separation_rule_catalog ADD COLUMN IF NOT EXISTS locked boolean NOT NULL DEFAULT false;

UPDATE separation_rule_catalog SET locked = true
WHERE (object_type = 'REPORT_TEMPLATE' AND action_code IN ('APPROVE', 'APPROVE_GMP') AND relation_code IN ('AUTHOR', 'SUBMITTER'))
   OR (object_type = 'TRAINING_MATRIX_VERSION' AND action_code = 'APPROVE' AND relation_code = 'PREPARER')
   OR (object_type = 'TRAINING_REQUIREMENT' AND action_code = 'APPROVE' AND relation_code = 'PREPARER')
   OR (object_type = 'TRAINING_ASSESSMENT' AND action_code = 'APPROVE' AND relation_code IN ('CREATOR', 'SUBMITTER'))
   OR (object_type = 'TRAINING_ACTIVITY' AND action_code = 'CONTENT_APPROVE' AND relation_code = 'CONTENT_CREATOR');
