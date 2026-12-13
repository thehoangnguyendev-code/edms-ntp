-- Owner decision 2026-12-11: a training matrix and a training requirement are Draft, Pending Review, Effective (a matrix also Obsoleted). There is one approval step:
-- the person who prepared the record sends it to the person who approves it. The separate review and the statuses Pending Approval and Approved are retired.
-- Signatures, the approval assignments that were done and the Audit Trail stay as they were written.
--
-- Rollback (if needed): restore the database from the backup taken before the upgrade.

ALTER TABLE training_matrix_versions DISABLE TRIGGER trg_training_matrix_version_guard;
ALTER TABLE training_requirements DISABLE TRIGGER trg_training_requirement_guard;
ALTER TABLE training_matrix_versions DROP CONSTRAINT training_matrix_versions_status_check;
ALTER TABLE training_requirements DROP CONSTRAINT training_requirements_status_check;
DROP INDEX ux_training_matrix_open_draft;

-- 1. A record still waiting for its reviewer goes back to its preparer, who sends it to the approver.
UPDATE training_matrix_versions SET status = 'DRAFT', reject_reason = 'The review step was retired on 2026-12-11: send the version to the approver again', version = version + 1, updated_at = now()
 WHERE status = 'PENDING_REVIEW';
UPDATE training_requirements SET status = 'DRAFT', reject_reason = 'The review step was retired on 2026-12-11: send the requirement to the approver again', version = version + 1, updated_at = now()
 WHERE status = 'PENDING_REVIEW';
UPDATE training_approval_assignments SET status = 'CANCELLED', completed_at = now(), reason = 'The review step was retired on 2026-12-11'
 WHERE step_code IN ('MATRIX_REVIEW', 'REQUIREMENT_REVIEW') AND status = 'PENDING';

-- 2. The statuses
UPDATE training_matrix_versions SET status = 'PENDING_REVIEW' WHERE status = 'PENDING_APPROVAL';
UPDATE training_requirements SET status = 'PENDING_REVIEW' WHERE status = 'PENDING_APPROVAL';
UPDATE training_requirements SET status = 'EFFECTIVE' WHERE status = 'APPROVED';

ALTER TABLE training_matrix_versions ADD CONSTRAINT training_matrix_versions_status_check CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'EFFECTIVE', 'OBSOLETED'));
ALTER TABLE training_requirements ADD CONSTRAINT training_requirements_status_check CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'EFFECTIVE'));
CREATE UNIQUE INDEX ux_training_matrix_open_draft ON training_matrix_versions (matrix_id) WHERE status IN ('DRAFT', 'PENDING_REVIEW');

CREATE OR REPLACE FUNCTION training_requirement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'A requirement that was submitted cannot be deleted' USING ERRCODE = '0LPTR'; END IF;
        RETURN OLD;
    END IF;
    IF OLD.status = 'EFFECTIVE' THEN RAISE EXCEPTION 'An effective training requirement cannot be changed' USING ERRCODE = '0LPTR'; END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION training_requirement_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s VARCHAR(16);
BEGIN
    SELECT status INTO s FROM training_requirements WHERE id = COALESCE(OLD.requirement_id, NEW.requirement_id);
    IF TG_OP = 'DELETE' THEN
        IF s <> 'DRAFT' THEN RAISE EXCEPTION 'The lines of a submitted requirement cannot be deleted' USING ERRCODE = '0LPTR'; END IF;
        RETURN OLD;
    END IF;
    IF s <> 'DRAFT' THEN
        IF s <> 'EFFECTIVE' THEN RAISE EXCEPTION 'The lines of a submitted requirement cannot be changed' USING ERRCODE = '0LPTR'; END IF;
        IF NEW.requirement_id <> OLD.requirement_id OR NEW.line_no <> OLD.line_no OR NEW.topic_text IS DISTINCT FROM OLD.topic_text OR NEW.document_id IS DISTINCT FROM OLD.document_id THEN
            RAISE EXCEPTION 'The plan of an effective requirement cannot be changed' USING ERRCODE = '0LPTR';
        END IF;
        IF NEW.planned_month <> OLD.planned_month AND NEW.postponed_from IS NULL THEN
            RAISE EXCEPTION 'A month of an effective requirement can only be postponed, with the old month kept' USING ERRCODE = '0LPTR';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

ALTER TABLE training_matrix_versions ENABLE TRIGGER trg_training_matrix_version_guard;
ALTER TABLE training_requirements ENABLE TRIGGER trg_training_requirement_guard;

-- 3. Workflow Authorization: no review action; Approve and Reject act on Pending Review and keep only the person who prepared the record apart.
CREATE TEMP TABLE retired_policy ON COMMIT DROP AS
SELECT id FROM workflow_action_policies
 WHERE object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT')
   AND (action_code = 'REVIEW' OR (action_code = 'REJECT' AND from_status = 'PENDING_REVIEW'));
DELETE FROM workflow_action_policy_relations WHERE policy_id IN (SELECT id FROM retired_policy);
DELETE FROM workflow_action_policy_actors WHERE policy_id IN (SELECT id FROM retired_policy);
DELETE FROM workflow_action_policies WHERE id IN (SELECT id FROM retired_policy);

DELETE FROM workflow_action_policy_relations r
 USING workflow_action_policies p, authorization_relation_definitions d
 WHERE r.policy_id = p.id AND d.id = r.relation_definition_id AND p.object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT')
   AND d.code IN ('REVIEWED_BY', 'REVIEW_ASSIGNEE');

UPDATE workflow_action_policies SET from_status = 'PENDING_REVIEW'
 WHERE object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT') AND action_code IN ('APPROVE', 'REJECT') AND from_status = 'PENDING_APPROVAL';

-- The text of each policy says what it does now.
UPDATE workflow_action_policies SET description = 'A person who prepares requirements, in the department of the requirement, sends a draft with at least one line to the approver.'
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code = 'SUBMIT' AND from_status = 'DRAFT';
UPDATE workflow_action_policies SET description = 'The person designated to approve, who did not prepare the requirement, approves it and it becomes effective.'
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code = 'APPROVE' AND from_status = 'PENDING_REVIEW';
UPDATE workflow_action_policies SET description = 'The person designated to approve sends the requirement back to Draft with a reason.'
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code = 'REJECT' AND from_status = 'PENDING_REVIEW';
UPDATE workflow_action_policies SET description = 'A person who manages matrices, in the department of the matrix, sends a complete draft version for approval.'
 WHERE object_type = 'TRAINING_MATRIX_VERSION' AND action_code = 'SUBMIT' AND from_status = 'DRAFT';
UPDATE workflow_action_policies SET description = 'The person designated to approve, who did not prepare the version, approves it and it becomes the effective version.'
 WHERE object_type = 'TRAINING_MATRIX_VERSION' AND action_code = 'APPROVE' AND from_status = 'PENDING_REVIEW';
UPDATE workflow_action_policies SET description = 'The person designated to approve sends the version back to Draft with a reason.'
 WHERE object_type = 'TRAINING_MATRIX_VERSION' AND action_code = 'REJECT' AND from_status = 'PENDING_REVIEW';

-- 4. The permission of the requirement review has nothing left to do.
DELETE FROM training_approval_modes WHERE step_code IN ('MATRIX_REVIEW', 'REQUIREMENT_REVIEW');
DELETE FROM training_default_approvers WHERE step_code IN ('MATRIX_REVIEW', 'REQUIREMENT_REVIEW');
DELETE FROM sod_constraints WHERE 'training.requirement.review' IN (permission_code_a, permission_code_b);
DELETE FROM permission_sets WHERE code = 'TRAINING_REQUIREMENT_REVIEW';
DELETE FROM permissions WHERE code = 'training.requirement.review';

-- The Segregation of Duties screen lists the rules by the status they apply in: the review rules go, the approval rules (the lock of "the preparer does not approve" stays) move to Pending Review.
DELETE FROM separation_rule_catalog WHERE object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT') AND (from_status = 'PENDING_REVIEW' OR relation_code IN ('REVIEW_ASSIGNEE', 'REVIEWED_BY'));
UPDATE separation_rule_catalog SET from_status = 'PENDING_REVIEW' WHERE object_type IN ('TRAINING_MATRIX_VERSION', 'TRAINING_REQUIREMENT') AND from_status = 'PENDING_APPROVAL';
