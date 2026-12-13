# Change record: Training Assessment is obsoleted, never deleted (2026-12-11)

## Change
A Training Assessment can no longer be deleted. The step "Delete Draft" is replaced by "Obsolete", and an effective assessment can be retired without a replacement.

## Owner decisions (2026-12-11, all option A of the plan `docs/plans/KE_HOACH_LOI_THOI_BAI_KIEM_TRA_2026_12_11.md`)
| # | Decision |
|---|---|
| 1 | A draft that is not wanted becomes `OBSOLETED`; its number and content are kept. |
| 2 | An effective assessment may be obsoleted by `training.assessment.approve`, with a reason and an e-signature. **Pending QA confirmation (`PENDING_DECISION`).** |
| 3 | A pending one must be returned to draft first. |
| 4 | Use by training activities does not block: each keeps its own copy; the person is told the number before signing. |

## Behaviour
| State | Who | Needs |
|---|---|---|
| Draft | who may manage it | reason |
| Effective, no draft or pending revision of the number | approver | reason, signature |
| Pending Approval, Obsoleted | nobody | |

- `POST /training/assessments/{id}/obsolete`; `/delete` no longer exists.
- V985: columns `obsoleted_by/at`, `obsolete_reason`, `obsolete_signature_id`; trigger refuses DELETE of any assessment and UPDATE of an obsoleted one; signature meaning `TRAINING_ASSESSMENT_OBSOLETED`; Workflow Authorization `DELETE|DRAFT` renamed `OBSOLETE|DRAFT`, `OBSOLETE|EFFECTIVE` added.
- The next draft number skips the number of an obsoleted draft (1.0.1 obsoleted, then 1.0.2).
- A revision replaced by approval now records who, when and "Replaced by revision X". Revisions replaced before V985 have these fields empty.
- Drafts deleted before this change cannot be restored; their Audit Trail entries remain.

## Evidence
- `TrainingAssessmentObsoleteTest` (permission, signature, refusals, numbering, database triggers, old address gone), `TrainingOtherLifecyclesMatrixTest`, `AuthorizationAppendixBaselineTest` (appendix A baseline updated: DELETE row replaced by two OBSOLETE rows).
- `TrainingAssessmentDetailView.test.tsx`: draft obsolete with reason; effective one in use warned, then signed.
- GitNexus upstream impact of the edited service methods: CRITICAL by the transitive graph, one direct caller each.

## Not covered
- No browser run with a signed-in account.
- No concurrency test with two threads: both steps lock the same row (`for update`) and re-check the state.
