# Change record: a person is never chosen by name when two accounts share it (2026-12-07)

**Decision:** DEC-REPORT-2026-12-07-02, Q4-A. **Status:** built; not committed; not QA approved.

## Problem
Two accounts with the same full name made the distribution of a Controlled Copy fail: the screen sends the recipient's name and the distribute step looked the person up by name again. The recorded recipient account itself was correct.

## Change
- `ControlledCopyService.distribute` and `distributeBatch` use the recipient account recorded on the copy when the name sent is blank or is that recipient's name.
- `UserAccountRepository.findByFullNameIgnoreCase`: when more than one account has the name, it is refused with "More than one user is named ... Choose the person from the user list, not by name." This covers every remaining lookup by name (disposal witness, `DocumentService`, `RevisionService`).
- The screens already send account ids for author, reviewers, approvers and witness, so no screen changed.

## Impact (GitNexus)
`findByFullNameIgnoreCase`: HIGH (33). `findUserByFullName`: CRITICAL (13). With one account or none the result is as before; only the ambiguous case changes. `distribute`/`distributeBatch`: LOW.

## Evidence
- `UserNameLookupTest` (3): one account returned; none empty; two refused.
- Full backend suite: 3472 tests, 0 failures, 0 errors, 64 skipped.

## Rollback
Revert the source. No data or schema change.
