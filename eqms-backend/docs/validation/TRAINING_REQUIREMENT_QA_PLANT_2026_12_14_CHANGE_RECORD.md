# TRAINING_REQUIREMENT_QA_PLANT_2026_12_14 — change record

This records what was built and checked. It is not a GMP compliance sign-off.

## Change
Decision TRAINING-REQUIREMENT-QA-PLANT-2026-12-14. SOP.0003 5.3.2, APD.0118.

## Invariant
Only a holder of `training.requirement.prepare` creates, edits, submits or postpones a plant requirement, whatever their department. Others read it when it is effective, or when they are its named reviewer or approver. The QA signature of a line needs a completed training and an e-signature.

## Built
Migration V1006; requirement service, resource adapter, printed copy scope, reminders; New Training Requirement dialog; Lines tab columns; QA signing time shown in UTC+7.

## Evidence
- Backend: `training.**, *Authorization*, *Authz*, *Permission*, *Policy*, *Notification*, *Report*, *Search*` — 1825 tests, 0 failures, 41 skipped (Testcontainers).
- New tests: TrainingRequirementPlantWideTest (uniqueness and due date, periodic year, department independence, annual reminder).
- Frontend: training-activities and i18n, 370 tests passed; type check clean.
- Browser, isolated copy (eqms_flow_clone, V1006 applied): dialog for both kinds, plant requirement created and listed as "Whole plant", Lines tab, QA signature of a line. The completed training used for the signature was set by hand in the copy.

## Not done
- No unit test for the reminder after a periodic review to all holders.
- DEV database not migrated; V1006 removes the permission set from TRN_DEPT_COORDINATOR, so QA users need it assigned.
- Periodic requirement not linked to Document Control periodic reviews.
