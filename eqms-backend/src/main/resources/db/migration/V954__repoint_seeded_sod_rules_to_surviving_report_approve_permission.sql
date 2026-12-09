-- Independent review of commit 1cc78da0, finding 1. V946 seeded two inactive SoD rules over reports.definition.approve_gmp, but V938 had already merged that
-- permission into reports.definition.approve and deleted it, so those rules could never fire. V946 is already applied on DEV, so it is repaired here, not edited.
-- The rules stay inactive; QA still decides when to switch them on.
UPDATE sod_constraints
SET permission_code_b = 'reports.definition.approve', updated_at = now()
WHERE permission_code_b = 'reports.definition.approve_gmp'
  AND permission_code_a IN ('security.permission_sets.update', 'security.access_profiles.assign')
  AND NOT EXISTS (SELECT 1 FROM sod_constraints x
                  WHERE x.permission_code_a = sod_constraints.permission_code_a AND x.permission_code_b = 'reports.definition.approve');
