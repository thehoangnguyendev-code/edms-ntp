# Access and numbering UI, 2026-12-15

The user requested ten frontend corrections and excluded Main Layout. This record covers the implementation and test evidence for those corrections.

## Invariants

The server remains responsible for identity, authorization, object scope, signature verification, lifecycle transitions and audit. Route changes discard the previous grant or policy form. The current filter determines which results may be displayed. Number format updates retain the original validation, reason and version checks. No change to counters, existing numbers, files, jobs or parent and child records.

## Evidence

User Profile displays only the account addressed by the route. Supplementary records require a successful matching profile. Only the latest matching capability response may enable actions. No change to server permissions or account operations.

| Issue | Implementation | Test |
|---|---|---|
| 1 | useUserProfile and UserProfileView | useUserProfile.test.tsx covers a failed second account and recovery on a third. UserProfileView.test.tsx verifies Back without account controls after failure. |
| 2 | UserProfileView | UserProfileView.test.tsx checks a late edit grant from the previous account and a mismatched response for the current request. |
| 3, 5 | TimeLimitedUserEditView and TimeLimitedUserDetailView | GrantNavigation.test.tsx resolves the earlier grant last in both views |
| 4 | TransitionPolicyDetailView | TransitionPolicyDetailView.test.tsx resolves the old policy after the new one |
| 6, 7 | AccessExplorerView | AccessExplorerView.test.tsx covers late results and a failed permission lookup |
| 8 | WorkflowTransitionsView | TransitionPolicyDetailView.test.tsx rejects a filter request after a successful policy list |
| 9, 10 | ObjectNumberingView | ObjectNumberingView.test.tsx rejects preview and verifies the server's saved example when preview is pending |

Component tests use mocked services. No live grant, policy, signature or number format is modified.

Vitest passed 222 tests across 45 files in Security & Authorization, Object Numbering, Electronic Signature and personal profile settings. This includes eight earlier regression cases and four additional User Profile cases. TypeScript no-emit and scoped Git whitespace checks passed.
