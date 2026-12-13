-- Owner 2026-12-14: Quality Assurance prepares the training requirements, annual and SOP periodic, for the whole plant (SOP.0003 5.3.2).
-- The permission stays training.requirement.prepare; the administrator gives it to the people of Quality Assurance.
UPDATE permissions
   SET description = 'Prepare and submit the annual and SOP periodic training requirements of the whole plant and postpone their lines (Quality Assurance, SOP.0003 5.3.2).'
 WHERE code = 'training.requirement.prepare';

UPDATE permission_sets
   SET description = 'Prepares the training requirements of the whole plant (Quality Assurance, SOP.0003 5.3.2).', updated_at = now()
 WHERE code = 'TRAINING_REQUIREMENT_PREPARE';

-- A coordinator of another department no longer prepares requirements.
DELETE FROM access_profile_permission_sets a
 USING roles r, permission_sets s
 WHERE a.access_profile_id = r.id AND a.permission_set_id = s.id
   AND r.code = 'TRN_DEPT_COORDINATOR' AND s.code = 'TRAINING_REQUIREMENT_PREPARE';

UPDATE workflow_action_policies
   SET description = 'A person who prepares the training requirements of the whole plant (Quality Assurance) sends a draft with at least one line for review.'
 WHERE description = 'A person who prepares requirements, in the department of the requirement, sends a draft with at least one line for review.';
