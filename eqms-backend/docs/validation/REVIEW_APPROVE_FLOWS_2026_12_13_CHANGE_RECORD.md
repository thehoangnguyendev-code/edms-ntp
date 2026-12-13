# Change record: review and approval flows (2026-12-13)

Status: built and tried on an isolated copy of the DEV database. Not committed. Not applied to DEV. Not released.

## Change and reason
Owner request 2026-12-13; decisions in DECISION_LOG `REVIEW-APPROVE-FLOWS-2026-12-13`.

## Invariants
| Invariant | Enforced by | Negative evidence |
|---|---|---|
| Requirement: only the named reviewer / approver decides, in order | TrainingRequirementService, lifecycle policies | requirement service and access tests |
| Matrix: no change across departments; senior matrix needs its own permission | TrainingMatrixService | TrainingMatrixAccessTest; browser run with a person of another department |
| Report template: only the owner changes it | ReportTemplateService | ReportTemplateOwnerIntegrationTest; direct API calls by another author refused (403 REPORT_NOT_OWNER) |
| Ownership moves only with permission, reason and an eligible person, and is audited | ReportTemplateService.transferOwner | ReportTemplateOwnerIntegrationTest |

## Data migrations
V1001 (requirement), V1003 (senior management tick), V1004 (template owner, rejection fields; owner taken from the creator of the lowest revision). V1002 belongs to the assistant change, not to this one.

## Evidence
- Backend, final run of the related classes (Report, AuditTrail, Permission, Authorization, Policy, Training, MFA, UserManagement, SoD): 199 classes, 1524 tests, 0 failures, 0 errors, 34 skipped. The whole backend suite was not run.
- Frontend: type check clean; security-authorization, report, components, routes: 163 files, 861 tests pass; training-activities, settings, documents: 181 files, 1078 tests pass.
- Browser runs on the copy (ports 5100 / 3112) for each flow: create, submit, reject with signature, resubmit, approve, upgrade, discard, ownership transfer, Vietnamese screens.
- GitNexus detect-changes covers the whole uncommitted working tree (other work included), so its "critical" level does not measure this change alone.

## Also changed
- Shared Select component: a space can be typed in its search box (it was taken as a choice).
- TrainingMatrixLandingView removed: the menu opens the list instead of jumping to the matrix of the own department.

## Open
- Server side, a Permission Set that nobody holds yet may still contain both sides of a blocking rule when written through the API; it is refused when the rights would reach a person.

# Part 2: template end of life, matrix wording, two fixes (2026-12-13)

Decisions: DECISION_LOG `TEMPLATE-END-OF-LIFE-2026-12-13`. Same status as above: not committed, not applied to DEV.

## Invariants
| Invariant | Enforced by | Negative evidence |
|---|---|---|
| Cancel only a never-effective Draft, by its owner, with permission and signature | ReportTemplateService.cancel, workflow policy CANCEL | ReportTemplateEndOfLifeIntegrationTest |
| Obsolete only an effective template with no open revision, with permission and signature | ReportTemplateService.obsolete, workflow policy OBSOLETE | ReportTemplateEndOfLifeIntegrationTest |
| A retired template cannot be changed, submitted or handed over | requireNotRetired (also under the row lock of the save paths), capabilities | ReportTemplateEndOfLifeIntegrationTest |
| A Pending Approval template is not saved | requireNotPending, edit capability | ReportTemplateEndOfLifeIntegrationTest; browser run with a stale editor tab |

## Data migration
V1005: retired fields on report_definitions, two signature meanings, two permissions, two Permission Sets, two workflow policies, new name of the matrix review permission.

## Evidence
- Backend, final run of the related classes (Training, Report, Notification, Permission, Audit, Workflow, Signature, Authorization): 1714 tests, 0 failures, 0 errors, 42 skipped.
- Frontend: type check clean; report, training-activities, i18n, api: 107 files, 578 tests pass.
- The obsoletion event queued four e-mails on the copy; delivery failed because the copy has no mail server, as it does for existing report events.
- The authorization appendix baselines (phu-luc-a.txt, phu-luc-b.txt) were regenerated. They also pick up rows of Part 1 (requirement review and approval, template ownership), because the Part 1 test run did not include AuthorizationAppendixBaselineTest.
- Browser runs on the copy: cancel, obsolete, stale save refused, owner notification, Report Type filter as approver, Vietnamese details page, matrix submit and Complete Review with the meaning "Training Matrix Reviewed" (signature and Audit Trail row checked in the database).
- Not checked in the browser: the e-mails of the two new events; running a report from an obsoleted template.
- GitNexus impact marks the report template service and the matrix service CRITICAL with ambiguous class matches; a text search shows about ten files calling ReportTemplateService. The whole backend suite was not run.

# Part 3: command rows, requirement list and notification recipients (2026-12-13)

Decisions: DECISION_LOG `SCREEN-ACTIONS-AND-LISTS-2026-12-13`. Same status as above: not committed, not applied to DEV.

- New read endpoint GET /training/requirements/list-people: names of reviewers and approvers and the person's waiting counts, inside the same department visibility as the list.
- The list takes reviewerId and approverId; visibility is unchanged.
- V1005 also gives Obsolete to AP_RPT_AUTHOR. V1005 had not been applied to DEV (DEV stood at 1000).
- New recipient rule type SCHEDULE_OWNER (a named, context rule).
- Browser run on the copy: requirement created, saved, reviewer and approver chosen, submitted, reviewed, approved, with the header holding Back only at each step; three tabs; matrix submit and review screen; template details, edit and approve screens; user profile alignment; recipients of the obsoletion notification.
- Backend, related classes: 1732 tests, 0 failures, 0 errors, 42 skipped. The permission baseline (appendix B) and the list of recipient rule types were updated for the two intended changes. The whole suite was not run.
- Frontend: type check clean. report, training-activities, security-authorization, i18n, api, components: 1234 tests; the two that expected buttons beside Back were updated and the report group rerun (166 pass).
- Not checked in the browser: the new screens in Vietnamese; delivery of e-mails (the copy has no mail server).
